import {
  ACESFilmicToneMapping, DepthTexture, HalfFloatType, LinearFilter, LinearSRGBColorSpace, NoToneMapping, PCFShadowMap, Quaternion, RGBAFormat, Vector2,
  WebGLRenderTarget, WebGLRenderer, type Light, type Object3D, type PerspectiveCamera, type Scene,
} from 'three';
import { AutoExposure } from '../camera/AutoExposure';
import type { AtmosphereSystem } from '../atmosphere/AtmosphereSystem';
import { VolumetricPass } from '../atmosphere/Volumetrics';
import { DEFAULT_GRADE, LensPass, type GradeParams } from '../camera/LensPass';
import { FOCUS_LAYER, FocusPass } from '../camera/FocusPass';
import { PostChain } from '../camera/PostChain';
import { NO_LENS, type LensParams } from '../camera/Presets';
import { PerfMonitor } from './Debug';
import type { Antialiasing } from './Settings';

export type RenderMode = 'raw' | 'lab';

export interface LumaStats { width: number; height: number; meanLuma: number; p5: number; p50: number; p95: number; crushedPct: number; clippedPct: number; meanSat: number }

/**
 * Owns the WebGL2 renderer and the frame pipeline:
 *   raw : scene -> canvas with Three's own ACES tone mapping (no post at all)
 *   lab : scene -> half-float HDR target (MSAA optional, overscanned) -> [GPU auto-exposure] -> ONE lens/tone-map/grade pass -> canvas
 */
export class LabRenderer {
  readonly gl: WebGLRenderer;
  readonly perf: PerfMonitor;
  mode: RenderMode = 'lab';
  lens: LensParams = { ...NO_LENS };
  grade: GradeParams = { ...DEFAULT_GRADE };
  /** The most the auto exposure may brighten the picture (EV). The night presets lower it so a dark street stays dark (atmosphere/Presets). */
  maxEv = 3;
  fixedExposure = 1;
  /** a muzzle flash's after-effects (src/gun/MuzzleFlash.ts writes it): EV off the exposure, the afterimage 0..1 and its place on the screen (0..1) */
  readonly flash = { dip: 0, after: 0, x: 0.5, y: 0.5 };
  /** 0..1 fraction of native pixel ratio actually rendered. */
  renderScale = 1;
  antialiasing: Antialiasing = 'msaa4';
  /** World atmosphere (lights, zones, quality). When set and not `off`, the scene target carries a depth texture and the localised ray-march runs between the world and the first-person overlay. */
  atmosphere: AtmosphereSystem | null = null;
  private readonly vol = new VolumetricPass();
  /**
   * A thing held up to look at (gameplay/Examine.ts, set by story/StoryHost): `root` and how far it is raised, `k` 0..1. While `k` is above zero the world, the hands
   * and the haze are blurred by `k` and the thing is drawn sharp in front of everything (camera/FocusPass). `still`: it is fully raised and the rest of the game is
   * paused (LabApp.frame), so the blurred world is drawn once and kept: each frame then draws only the thing and two full-screen copies.
   */
  readonly focus: { root: Object3D | null; k: number; still: boolean } = { root: null, k: 0, still: false };
  private readonly focusFx = new FocusPass();
  /** Debug: scale the scattering and/or show it alone (set from the console / tools). */
  /** gain/only are debug dials; toe/ceil shape how scattered light is composited (see LensPass): toe hides a faint uniform veil, ceil bounds what a beam can add. */
  volDebug = { gain: 1, only: false, toe: 0.022, ceil: 0.26 };
  private sceneRT: WebGLRenderTarget | null = null;
  private readonly lensPass = new LensPass();
  private readonly autoExposure = new AutoExposure();
  private readonly chain = new PostChain();
  private readonly prevQ = new Quaternion(); private readonly curQ = new Quaternion(); private readonly dQ = new Quaternion(); private havePrevQ = false;
  /** Screen-space (source-uv) camera velocity over one shutter, for the motion-blur taps. */
  private readonly motion = new Vector2();
  private cssW = 1; private cssH = 1;
  private outW = 1; private outH = 1;
  private readonly res = new Vector2(1, 1);
  readonly supportsHalfFloat: boolean;
  /** Draw calls / triangles of the scene pass alone (post passes excluded), and of the whole frame. */
  lastScene = { calls: 0, triangles: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: true });
    this.gl.info.autoReset = false;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.outputColorSpace = 'srgb';
    this.supportsHalfFloat = this.gl.extensions.has('EXT_color_buffer_float') || this.gl.extensions.has('EXT_color_buffer_half_float');
    this.perf = new PerfMonitor(this.gl);
    this.perf.sceneCounts = () => this.lastScene;
  }

  get outputSize(): Vector2 { return this.res; }

  setSize(cssW: number, cssH: number, dprCap = 2): void {
    this.cssW = cssW; this.cssH = cssH;
    const pr = Math.min(window.devicePixelRatio || 1, dprCap) * this.renderScale;
    this.outW = Math.max(2, Math.round(cssW * pr)); this.outH = Math.max(2, Math.round(cssH * pr));
    this.gl.setPixelRatio(1);
    this.gl.setSize(this.outW, this.outH, false);
    this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    this.res.set(this.outW, this.outH);
  }
  applyRenderScale(scale: number): void { this.renderScale = scale; this.setSize(this.cssW, this.cssH); }

  private ensureTarget(w: number, h: number, withDepthTexture: boolean): WebGLRenderTarget {
    const samples = this.antialiasing === 'msaa4' ? Math.min(4, this.gl.capabilities.maxSamples) : 0;
    const t = this.sceneRT;
    if (t && t.width === w && t.height === h && t.samples === samples && !!t.depthTexture === withDepthTexture) return t;
    t?.depthTexture?.dispose(); t?.dispose();
    this.sceneRT = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, depthBuffer: true, stencilBuffer: false, samples, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, ...(withDepthTexture ? { depthTexture: new DepthTexture(w, h) } : {}) });
    return this.sceneRT;
  }

  /**
   * Build the shaders of `scene`'s materials the way the scene pass will ask for them (same render target and tone mapping, the lights of `lightsFrom`), without drawing anything. For things that
   * appear after the warm-up (src/details): a few ms against about a second for a full dry-run render. Nothing happens before the first frame has made the target.
   */
  precompile(scene: Scene, camera: PerspectiveCamera, lightsFrom: Scene): void {
    const t = this.sceneRT; if (!t) return;
    this.gl.toneMapping = NoToneMapping; this.gl.setRenderTarget(t);
    try { this.gl.compile(scene, camera, lightsFrom); } finally { this.gl.setRenderTarget(null); }
  }

  /**
   * As `precompile`, but the driver builds the programs in the background where it can (KHR_parallel_shader_compile, through three's `compileAsync`), so the frame does
   * not wait on them; resolves once they are ready. For things that come into view during play: a furnished house, the saw's smoke. `scene` may be any group.
   */
  precompileAsync(scene: Object3D, camera: PerspectiveCamera, lightsFrom: Scene): Promise<void> {
    const t = this.sceneRT; if (!t) return Promise.resolve();
    this.gl.toneMapping = NoToneMapping; this.gl.setRenderTarget(t);
    let p: Promise<unknown>;
    try { p = this.gl.compileAsync(scene, camera, lightsFrom); } finally { this.gl.setRenderTarget(null); }
    return p.then(() => undefined);
  }

  /** Render one frame. `jump` snaps auto-exposure (deterministic stills). */
  render(scene: Scene, camera: PerspectiveCamera, dt: number, time: number, jump = false, overlay?: { scene: Scene; camera: PerspectiveCamera }): void {
    const gl = this.gl;
    gl.info.reset();
    if (this.mode === 'raw') {
      gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 0.9;
      gl.setRenderTarget(null); gl.render(scene, camera); this.drawOverlay(overlay, 1);
      this.lastScene = { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
      return;
    }
    gl.toneMapping = NoToneMapping;
    const os = this.lens.overscan;
    const rtW = Math.ceil(this.outW * os), rtH = Math.ceil(this.outH * os);
    const atm = this.atmosphere; const wantDepth = !!atm && atm.quality !== 'off';
    const target = this.ensureTarget(rtW, rtH, wantDepth);
    if (atm) atm.viewHeightPx = rtH;
    const baseFov = camera.fov;
    if (os !== 1) { camera.fov = (2 * Math.atan(os * Math.tan((baseFov * Math.PI) / 360)) * 180) / Math.PI; camera.updateProjectionMatrix(); }
    const held = this.focus.k > 0.002 && this.focus.root ? this.focus.root : null, heldShown = held?.visible ?? false;
    // the game is paused behind a thing held up to look at: the blurred world kept from the frame it was fully raised is drawn instead of the world
    const kept = !!held && heldShown && this.focus.still && this.focus.k >= 0.999 && this.focusFx.hasStill(target);
    const volOn = wantDepth && !!target.depthTexture && atm!.volumetricsActive;
    if (kept) { this.focusFx.drawStill(gl, target); this.drawHeld(scene, camera, target, held!); }
    else {
      if (held) held.visible = false;                                    // the world is drawn without it (it is drawn on its own, sharp, after the blur)
      gl.setRenderTarget(target); target.resolveDepthBuffer = true; gl.render(scene, camera);
      if (held) held.visible = heldShown;
      if (volOn) this.vol.render(gl, camera, target.depthTexture!, atm!, rtW, rtH);
      if (wantDepth) target.resolveDepthBuffer = false;                  // the overlay clears and redraws depth: keep the WORLD depth for the lens pass
      this.drawOverlay(overlay, os);
      if (held && heldShown) { this.focusFx.blurInto(gl, target, this.focus.k); this.drawHeld(scene, camera, target, held); } else this.focusFx.forgetStill();
    }
    target.resolveDepthBuffer = true;
    if (os !== 1) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
    this.lastScene = { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
    if (this.lens.autoExposure > 0) this.autoExposure.update(gl, target.texture, os, dt, this.grade.keyValue, camera, jump, this.maxEv);
    const useChain = LensPass.needsChain(this.lens);
    if (useChain) this.chain.run(gl, target.texture, this.autoExposure.texture, rtW, rtH, { threshold: this.lens.bloomThreshold, knee: 0.35 }, camera);
    this.updateMotion(camera, dt, jump);
    this.lensPass.set(this.lens, this.grade, this.res, time, this.motion);
    this.lensPass.setVolDebug(this.volDebug.gain, this.volDebug.only, this.volDebug.toe, this.volDebug.ceil);
    const haze = !volOn ? null : kept ? this.focusFx.keptHaze : held && heldShown ? this.focusFx.haze(gl, this.vol.texture!, this.vol.size.x, this.vol.size.y, this.focus.k) : this.vol.texture;
    this.lensPass.setAtmosphere(volOn ? haze : null, volOn ? target.depthTexture : null, this.vol.size, camera.near, camera.far);
    this.lensPass.setFocus(held && heldShown ? this.focusFx.objectTexture : null);
    (this.lensPass.material.uniforms['uFixedExposure'] as { value: number }).value = this.fixedExposure;
    this.lensPass.setFlash(this.flash.dip, this.flash.after, this.flash.x, this.flash.y);
    gl.setRenderTarget(null);
    this.lensPass.render(gl, target.texture, this.autoExposure.texture, useChain ? this.chain.textures : null, camera);
  }

  /** The held thing alone, on its own layer (with every light of the scene), into a picture of its own, then over the blurred one: in front of the walls and the hands. */
  private drawHeld(scene: Scene, camera: PerspectiveCamera, target: WebGLRenderTarget, root: Object3D): void {
    const gl = this.gl;
    root.traverse((o) => o.layers.enable(FOCUS_LAYER));
    scene.traverse((o) => { if ((o as Light).isLight) o.layers.enable(FOCUS_LAYER); });   // the same lights as the scene pass, so the same shaders and the same light on it
    const mask = camera.layers.mask, bg = scene.background, au = gl.shadowMap.autoUpdate, nu = gl.shadowMap.needsUpdate;
    camera.layers.set(FOCUS_LAYER); scene.background = null; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = false;
    try { this.focusFx.objectTarget(gl, target); gl.autoClear = false; gl.render(scene, camera); }
    finally { gl.autoClear = true; camera.layers.mask = mask; scene.background = bg; gl.shadowMap.autoUpdate = au; gl.shadowMap.needsUpdate = nu; }
    this.focusFx.objectOver(gl, target);
  }

  /** Camera rotation since the last frame -> blur streak (physically: angular velocity x shutter time). Zero for stills and when disabled. */
  private updateMotion(camera: PerspectiveCamera, dt: number, jump: boolean): void {
    camera.getWorldQuaternion(this.curQ);
    const k = this.lens.motionBlur;
    if (!this.havePrevQ || jump || k <= 0 || dt <= 0) { this.motion.set(0, 0); this.prevQ.copy(this.curQ); this.havePrevQ = true; return; }
    this.dQ.copy(this.prevQ).invert().multiply(this.curQ); this.prevQ.copy(this.curQ);
    if (this.dQ.w < 0) { this.dQ.x = -this.dQ.x; this.dQ.y = -this.dQ.y; this.dQ.z = -this.dQ.z; this.dQ.w = -this.dQ.w; }
    const s = Math.hypot(this.dQ.x, this.dQ.y, this.dQ.z); const ang = 2 * Math.atan2(s, this.dQ.w);
    if (s < 1e-7) { this.motion.set(0, 0); return; }
    const d = Math.min(0.05, Math.max(1 / 240, dt));
    const shutter = (1 / 120) * k;                         // seconds of exposure
    const rate = (ang / d) * shutter;                       // radians swept during the exposure
    const tanV = Math.tan((camera.fov * Math.PI) / 360), tanH = tanV * camera.aspect;
    const yaw = (this.dQ.y / s) * rate, pitch = (this.dQ.x / s) * rate;
    const os = this.lens.overscan;
    this.motion.set(Math.min(0.06, Math.tan(Math.abs(yaw)) / (2 * tanH) / os) * Math.sign(yaw), Math.min(0.06, Math.tan(Math.abs(pitch)) / (2 * tanV) / os) * Math.sign(pitch));
  }

  /** First-person overlay (hand + torch): own FOV/near plane, depth cleared so it never clips into the world; same overscan as the world so lens distortion stays consistent. */
  private drawOverlay(o: { scene: Scene; camera: PerspectiveCamera } | undefined, os: number): void {
    if (!o) return; const gl = this.gl; const c = o.camera; const baseFov = c.fov;
    if (os !== 1) { c.fov = (2 * Math.atan(os * Math.tan((baseFov * Math.PI) / 360)) * 180) / Math.PI; c.updateProjectionMatrix(); }
    gl.autoClear = false; gl.clearDepth(); gl.render(o.scene, c); gl.autoClear = true;
    if (os !== 1) { c.fov = baseFov; c.updateProjectionMatrix(); }
  }

  /** Luma/saturation statistics of what is currently on the canvas. Call right after render() in the same task. */
  readStats(): LumaStats {
    const g = this.gl.getContext() as WebGL2RenderingContext;
    const w = this.outW, h = this.outH;
    const buf = new Uint8Array(w * h * 4);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, buf);
    return lumaStatsFromRGBA(buf, w, h);
  }

  dispose(): void { this.focusFx.dispose(); this.vol.dispose(); this.sceneRT?.dispose(); this.autoExposure.dispose(); this.chain.dispose(); this.gl.dispose(); }
}

/** Shared statistic definition (also used for the reference images): Rec.709 weights on sRGB-coded values, HSV saturation. */
export function lumaStatsFromRGBA(buf: Uint8Array | Uint8ClampedArray, width: number, height: number, stride = 1): LumaStats {
  const hist = new Uint32Array(256);
  let n = 0, sum = 0, sat = 0, crushed = 0, clipped = 0;
  for (let i = 0; i < width * height; i += stride) {
    const o = i * 4;
    const r = buf[o] as number, g = buf[o + 1] as number, b = buf[o + 2] as number;
    const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sum += y; sat += mx > 0 ? (mx - mn) / mx : 0; n++;
    hist[Math.min(255, Math.round(y * 255))]!++;
    if (y < 0.08) crushed++; if (y > 0.95) clipped++;
  }
  const q = (f: number): number => { let c = 0; const t = f * n; for (let i = 0; i < 256; i++) { c += hist[i] as number; if (c >= t) return i / 255; } return 1; };
  return { width, height, meanLuma: sum / n, p5: q(0.05), p50: q(0.5), p95: q(0.95), crushedPct: (100 * crushed) / n, clippedPct: (100 * clipped) / n, meanSat: sat / n };
}
