/**
 * Looking at a thing in the hands (gameplay/Examine.ts): everything but the thing goes soft, and the thing is drawn in front of everything.
 *
 * Resident Evil 2 and 4 (2019, 2023) and The Last of Us Part I blur the whole world behind an item being inspected and keep the item sharp and
 * in front, so nothing else competes for the eye; Resident Evil 7 holds it in the player's own view. That is a depth-of-field focus on one object,
 * done here the cheap way, which is how such inspection views are usually made: the world (and the hands, the torch beam and the haze) is blurred
 * as a picture, and the object is drawn again on its own, sharp, over the top. Nothing is ever drawn twice except the object.
 *
 *   1. the scene pass draws the world without the object (Renderer hides it), then the hands;
 *   2. `blurInto`: that picture, at half size, two separable Gaussian passes each way (about 10 px of blur at 1080p), laid back over the
 *      full-size picture by `k` (0..1, the lift's own ease, so it fades in and out with the object);
 *   3. the object alone (its own layer, every light of the scene enabled on that layer too) into a picture of its own with a clear background;
 *      its alpha is its coverage, and it is laid over with premultiplied alpha. It never meets the world's depth, so it can never clip into a wall
 *      or the hands;
 *   4. the haze (atmosphere) is blurred the same way and mixed by `k`, and the lens pass keeps it off the object (`tFocus` alpha).
 * Cost while looking: 8 half-size blur passes, 2 full-size composites and the object's own draw calls; nothing at all otherwise.
 */
import {
  CustomBlending, HalfFloatType, LinearFilter, LinearSRGBColorSpace, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial, SrcAlphaFactor, Vector2, WebGLRenderTarget,
  ZeroFactor, type Texture, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** The layer the object is drawn on in its own pass (nothing else in the game uses layers). */
export const FOCUS_LAYER = 30;

const VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// 9-tap Gaussian in 5 fetches (taps between texels, bilinear does the rest)
const BLUR = /* glsl */ `uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv) * 0.2270270270;
  c += (texture2D(tSrc, vUv + uStep * 1.3846153846) + texture2D(tSrc, vUv - uStep * 1.3846153846)) * 0.3162162162;
  c += (texture2D(tSrc, vUv + uStep * 3.2307692308) + texture2D(tSrc, vUv - uStep * 3.2307692308)) * 0.0702702703;
  gl_FragColor = c;
}`;
const OVER = /* glsl */ `uniform sampler2D tSrc; uniform float uK; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, uK); }`;
const PREMUL = /* glsl */ `uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tSrc, vUv); }`;
const MIX = /* glsl */ `uniform sampler2D tA, tB; uniform float uK; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(tA, vUv), texture2D(tB, vUv), uK); }`;

const rt = (w: number, h: number, samples = 0): WebGLRenderTarget => new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, depthBuffer: samples >= 0, stencilBuffer: false, samples: Math.max(0, samples), minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
const flat = (fs: string, uniforms: Record<string, { value: unknown }>): ShaderMaterial => new ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class FocusPass {
  private a: WebGLRenderTarget | null = null; private b: WebGLRenderTarget | null = null;
  private va: WebGLRenderTarget | null = null; private vb: WebGLRenderTarget | null = null; private vm: WebGLRenderTarget | null = null;
  private obj: WebGLRenderTarget | null = null;
  private readonly blur = flat(BLUR, { tSrc: { value: null }, uStep: { value: new Vector2() } });
  private readonly over = flat(OVER, { tSrc: { value: null }, uK: { value: 0 } });
  private readonly premul = flat(PREMUL, { tSrc: { value: null } });
  private readonly mixer = flat(MIX, { tA: { value: null }, tB: { value: null }, uK: { value: 0 } });
  private readonly quad = new FullScreenQuad();
  constructor() {
    // the blurred picture over the sharp one by k; the target's alpha is left as it was
    Object.assign(this.over, { transparent: true, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
    // the object's picture is premultiplied (its clear background is 0, its edges are its coverage)
    Object.assign(this.premul, { transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
  }

  private size(t: WebGLRenderTarget | null, w: number, h: number, samples = -1): WebGLRenderTarget {
    if (t && t.width === w && t.height === h && t.samples === Math.max(0, samples)) return t;
    t?.dispose(); return rt(w, h, samples);
  }
  private draw(gl: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null): void { gl.setRenderTarget(to); this.quad.material = m; this.quad.render(gl); }
  /** two blurs each way of `src` into `this.b` (w x h); returns the result */
  private gauss(gl: WebGLRenderer, src: Texture, w: number, h: number, A: WebGLRenderTarget, B: WebGLRenderTarget, spread: number): Texture {
    const u = this.blur.uniforms as { tSrc: { value: Texture | null }; uStep: { value: Vector2 } };
    let from = src;
    for (const s of [1, 2]) {
      u.tSrc.value = from; u.uStep.value.set((spread * s) / w, 0); this.draw(gl, this.blur, A);
      u.tSrc.value = A.texture; u.uStep.value.set(0, (spread * s) / h); this.draw(gl, this.blur, B); from = B.texture;
    }
    return B.texture;
  }

  /** Step 2: the picture in `target` softened by `k` (0..1). Leaves the render target unset. */
  blurInto(gl: WebGLRenderer, target: WebGLRenderTarget, k: number): void {
    const w = Math.max(1, target.width >> 1), h = Math.max(1, target.height >> 1);
    this.a = this.size(this.a, w, h); this.b = this.size(this.b, w, h);
    const soft = this.gauss(gl, target.texture, w, h, this.a, this.b, 1.25);
    const u = this.over.uniforms as { tSrc: { value: Texture | null }; uK: { value: number } }; u.tSrc.value = soft; u.uK.value = k;
    gl.autoClear = false; this.draw(gl, this.over, target); gl.autoClear = true; gl.setRenderTarget(null);
    this.kept = k >= 0.999 ? { w: target.width, h: target.height } : null; if (!this.kept) this.hazeKept = false;
  }

  /**
   * The game is paused while the thing is fully raised (LabApp.frame), so the world behind it does not change: the blurred picture of the last full frame (k = 1)
   * is kept and laid down again each frame, and the world, the haze and the hands are not drawn at all. Pausing the world behind an inspected item is what
   * Resident Evil 2 and 4 do (their inspection screen stops the game).
   */
  private kept: { w: number; h: number } | null = null;
  hasStill(target: WebGLRenderTarget): boolean { return !!this.kept && !!this.b && this.kept.w === target.width && this.kept.h === target.height; }
  drawStill(gl: WebGLRenderer, target: WebGLRenderTarget): void {
    const u = this.over.uniforms as { tSrc: { value: Texture | null }; uK: { value: number } }; u.tSrc.value = this.b!.texture; u.uK.value = 1;
    gl.autoClear = false; this.draw(gl, this.over, target); gl.autoClear = true; gl.setRenderTarget(null);
  }
  forgetStill(): void { this.kept = null; this.hazeKept = false; }
  private hazeKept = false;
  /** the haze as it was when the picture was kept (null if there was none) */ get keptHaze(): Texture | null { return this.hazeKept && this.vm ? this.vm.texture : null; }

  /** Step 3: the render target the object is drawn into (cleared to nothing), the size and multisampling of the scene's. */
  objectTarget(gl: WebGLRenderer, like: WebGLRenderTarget): WebGLRenderTarget {
    this.obj = this.size(this.obj, like.width, like.height, like.samples);
    gl.setRenderTarget(this.obj); gl.setClearColor(0x000000, 0); gl.clear(true, true, false); gl.setClearColor(0x000000, 1);
    return this.obj;
  }
  /** The object's own picture (alpha = where it is), for the lens pass to keep the haze off it. */
  get objectTexture(): Texture | null { return this.obj?.texture ?? null; }
  /** Step 3, after the object has been drawn: lay it over `target`. */
  objectOver(gl: WebGLRenderer, target: WebGLRenderTarget): void {
    if (!this.obj) return; (this.premul.uniforms as { tSrc: { value: Texture | null } }).tSrc.value = this.obj.texture;
    gl.autoClear = false; this.draw(gl, this.premul, target); gl.autoClear = true; gl.setRenderTarget(null);
  }

  /** Step 4: the haze picture, blurred and mixed by `k`. Its alpha (the depth it was marched to) is mixed with it. */
  haze(gl: WebGLRenderer, vol: Texture, w: number, h: number, k: number): Texture {
    this.va = this.size(this.va, w, h); this.vb = this.size(this.vb, w, h); this.vm = this.size(this.vm, w, h);
    const soft = this.gauss(gl, vol, w, h, this.va, this.vb, 1);
    const u = this.mixer.uniforms as { tA: { value: Texture | null }; tB: { value: Texture | null }; uK: { value: number } }; u.tA.value = vol; u.tB.value = soft; u.uK.value = k;
    this.draw(gl, this.mixer, this.vm); gl.setRenderTarget(null); this.hazeKept = k >= 0.999;
    return this.vm.texture;
  }

  dispose(): void { for (const t of [this.a, this.b, this.va, this.vb, this.vm, this.obj]) t?.dispose(); for (const m of [this.blur, this.over, this.premul, this.mixer]) m.dispose(); this.quad.dispose(); }
}
