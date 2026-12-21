import { HalfFloatType, LinearFilter, Mesh, RGBAFormat, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Texture, type WebGLRenderer } from 'three';
import { VERT, fullscreenTriangle } from './LensPass';

/**
 * Blur pyramid feeding the lens pass (bloom/halation glow, peripheral softness, sharpening and the "macroblock" starve effect):
 *   S1 = 1/2, S2 = 1/4 : plain blurs of the scene (peripheral softness uses these)
 *   B3..B6 = 1/8..1/64 : the same pyramid continued from an exposure-aware, soft-knee threshold of S2 (glow only; energy above the threshold)
 * Every step is the 13-tap "Call of Duty" downsample (stable under motion, no flicker from single bright pixels).
 * Cost: 6 small passes, 21 % of the scene pixels in total.
 */
const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tSrc, tExposure;
uniform vec2 uTexel;           // 1 / source size
uniform float uPrefilter, uThreshold, uKnee, uMaxVal;
layout(location = 0) out vec4 outColor;
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 fetch(vec2 uv){
  vec3 c = min(texture(tSrc, uv).rgb, vec3(uMaxVal));
  if (uPrefilter > 0.5) {
    float e = texture(tExposure, vec2(0.5)).r; float l = luma(c) * e;
    float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
    float k = max(soft, l - uThreshold) / max(l, 1e-4);
    c *= k;
  }
  return c;
}
void main(){
  vec2 t = uTexel;
  vec3 a = fetch(vUv + t * vec2(-2.0,  2.0)), b = fetch(vUv + t * vec2(0.0,  2.0)), c = fetch(vUv + t * vec2(2.0,  2.0));
  vec3 d = fetch(vUv + t * vec2(-2.0,  0.0)), e = fetch(vUv),                       f = fetch(vUv + t * vec2(2.0,  0.0));
  vec3 g = fetch(vUv + t * vec2(-2.0, -2.0)), h = fetch(vUv + t * vec2(0.0, -2.0)), i = fetch(vUv + t * vec2(2.0, -2.0));
  vec3 j = fetch(vUv + t * vec2(-1.0,  1.0)), k = fetch(vUv + t * vec2(1.0,  1.0));
  vec3 l = fetch(vUv + t * vec2(-1.0, -1.0)), m = fetch(vUv + t * vec2(1.0, -1.0));
  outColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}`;

const rt = (w: number, h: number): WebGLRenderTarget => new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });

export interface PostChainParams { threshold: number; knee: number }

export class PostChain {
  private readonly mat: ShaderMaterial;
  private readonly mesh: Mesh;
  private targets: WebGLRenderTarget[] = [];
  private w = 0; private h = 0;
  constructor() {
    this.mat = new ShaderMaterial({ glslVersion: '300 es', vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, uniforms: {
      tSrc: { value: null as Texture | null }, tExposure: { value: null as Texture | null }, uTexel: { value: new Vector2(1, 1) }, uPrefilter: { value: 0 }, uThreshold: { value: 0.9 }, uKnee: { value: 0.35 }, uMaxVal: { value: 48 } } });
    this.mesh = new Mesh(fullscreenTriangle(), this.mat); this.mesh.frustumCulled = false;
  }
  /** [S1, S2, B3, B4, B5, B6] */
  get textures(): Texture[] { return this.targets.map((t) => t.texture); }

  private ensure(w: number, h: number): void {
    if (this.w === w && this.h === h && this.targets.length) return;
    this.targets.forEach((t) => t.dispose()); this.w = w; this.h = h;
    this.targets = [2, 4, 8, 16, 32, 64].map((d) => rt(Math.ceil(w / d), Math.ceil(h / d)));
  }

  run(renderer: WebGLRenderer, scene: Texture, exposure: Texture, w: number, h: number, p: PostChainParams, camera: Camera): void {
    this.ensure(w, h);
    const prev = renderer.getRenderTarget(); const u = this.mat.uniforms as Record<string, { value: unknown }>;
    u['tExposure']!.value = exposure; u['uThreshold']!.value = p.threshold; u['uKnee']!.value = p.knee;
    let src: Texture = scene; let sw = w, sh = h;
    this.targets.forEach((t, i) => {
      u['tSrc']!.value = src; (u['uTexel']!.value as Vector2).set(1 / sw, 1 / sh);
      u['uPrefilter']!.value = i === 2 ? 1 : 0;                         // threshold once, entering B3 (from S2)
      renderer.setRenderTarget(t); renderer.render(this.mesh, camera);
      src = t.texture; sw = t.width; sh = t.height;
    });
    renderer.setRenderTarget(prev);
  }

  dispose(): void { this.targets.forEach((t) => t.dispose()); this.mat.dispose(); }
}
