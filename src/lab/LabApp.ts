import { AssetLoader } from '../assets/Loader';
import { DEFAULT_GRADE, type GradeParams } from '../camera/LensPass';
import { NO_LENS, lensParamsFor, type LensParams } from '../camera/Presets';
import { LabRenderer, type LumaStats, type RenderMode } from '../core/Renderer';
import { applyGraphicsPreset, defaultSettings, loadSettings, saveSettings, type GraphicsPreset, type Settings } from '../core/Settings';
import { CharacterStage } from '../characters/CharacterStage';
import { Lab, POSES } from '../world/Lab';
import type { FogPresetName } from '../world/materials';
import { LabCamera } from './LabCamera';
import { PlayMode } from './PlayMode';

export interface FxToggles { distortion: boolean; chromaticAberration: boolean; vignette: boolean; grain: boolean; dust: boolean; autoExposure: boolean }

/** The Camera Lab application: owns settings, the scene, the render loop and the `window.__lab` API used by tests/harness. */
export class LabApp {
  settings: Settings = defaultSettings();
  fx: FxToggles = { distortion: true, chromaticAberration: true, vignette: true, grain: true, dust: true, autoExposure: true };
  grade: GradeParams = { ...DEFAULT_GRADE };
  mode: RenderMode = 'lab';
  renderer!: LabRenderer; loader!: AssetLoader; lab!: Lab; cam!: LabCamera; play!: PlayMode; stage!: CharacterStage;
  paused = false; time = 0; private last = 0;
  /** 0..1 sprint-driven boost of the lens effects (play mode only; off with reduce-motion). Capped so Documentary never exceeds its 100 % values. */
  sprintBoost = 0;
  path: { speed: number; on: boolean } = { speed: 3.2, on: false };
  onFrame: Array<(dt: number) => void> = [];
  buildMs = 0;
  hud: HTMLElement | null = document.getElementById('hud');
  recEl: HTMLElement | null = document.getElementById('rec');
  private hudAt = 0;

  async init(canvas: HTMLCanvasElement): Promise<void> {
    const t0 = performance.now();
    const q = new URLSearchParams(location.search);
    this.settings = loadSettings(q.has('fresh') ? null : window.localStorage);
    { const v = q.get('vol'); if (v === 'off' || v === 'low' || v === 'medium' || v === 'high') this.settings.graphics.atmosphere = v; }
    if (q.get('preset') === 'low' || q.get('preset') === 'medium' || q.get('preset') === 'high') this.settings.graphics = applyGraphicsPreset(this.settings.graphics, q.get('preset') as 'low' | 'medium' | 'high');
    this.renderer = new LabRenderer(canvas);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.loader = new AssetLoader(this.renderer.gl);
    this.lab = new Lab(this.renderer, this.loader);
    this.cam = new LabCamera(this.lab.camera, canvas);
    await this.lab.build(this.settings);
    const flashlight = await this.loader.model('flashlight');
    // the hands ("First Person hands rigged", CC BY); without the file the torch is shown on its own
    const hand = await this.loader.model('hands_fp').catch(() => { console.info('[view-model] hands model not found - playing with the torch only.'); return null; });
    this.play = new PlayMode(this, canvas, { flashlight, hand });
    this.stage = new CharacterStage(this.loader, this.lab.scene); this.onFrame.push((dt) => this.stage.update(this.lab.camera, dt));
    const want = new URLSearchParams(location.search).get('char'); if (want) void this.showCharacter(want);   // ?char=huntress_hunter : look-dev, 9 m ahead of the spawn
    window.addEventListener('keydown', (e) => { const k = ({ Digit1: 'huntress_calm', Digit2: 'huntress_hunter', Digit3: 'huntress_chainsaw' } as Record<string, string>)[e.code]; if (k && this.stage.activeName) void this.showCharacter(k); });
    this.cam.setPose(POSES[0]!);
    this.applyAll();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && !this.play.active) this.lab.flashlight.setOn(!this.lab.flashlight.on); });   // play mode handles F itself (else it would toggle twice)
    this.buildMs = performance.now() - t0;
    this.last = performance.now();
    requestAnimationFrame((n) => this.frame(n));
  }

  /** Quantised sprint-driven lens boost (play mode). Recomputes the lens only when the quantised level changes. */
  setSprintBoost(sprintFactor: number): void {
    const q = Math.round(sprintFactor * 20) / 20; if (q === this.sprintBoost) return;
    this.sprintBoost = q; if (this.mode !== 'raw') { this.renderer.lens = this.effectiveLens(); this.syncFov(); }
  }

  /** The game camera's field of view follows the lens preset (a bodycam is a wide lens). */
  private syncFov(): void {
    const fov = this.mode === 'raw' ? NO_LENS.fovDeg : this.renderer.lens.fovDeg;
    if (Math.abs(this.lab.camera.fov - fov) > 1e-3) { this.lab.camera.fov = fov; this.lab.camera.updateProjectionMatrix(); }
  }

  resize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.lab.camera.aspect = window.innerWidth / window.innerHeight; this.lab.camera.updateProjectionMatrix();
  }

  /** Effective lens parameters: preset × intensity × post-processing intensity, then per-effect toggles. */
  effectiveLens(): LensParams {
    const cs = this.settings.camera; const boosted = this.sprintBoost > 0 && !cs.motion.reduceMotion ? { ...cs, intensity: Math.min(100, cs.intensity + 25 * this.sprintBoost) } : cs;
    const l = { ...lensParamsFor(boosted, this.settings.graphics) };
    if (!this.fx.distortion) { l.distortion = 0; l.overscan = 1; }
    if (!this.fx.chromaticAberration) l.caPixels = 0;
    if (!this.fx.vignette) l.vignette = 0;
    if (!this.fx.grain) l.grain = 0;
    if (!this.fx.dust) l.dust = 0;
    l.autoExposure = this.fx.autoExposure ? 1 : 0;
    if (cs.motion.reduceMotion) l.motionBlur = 0;
    return l;
  }

  applyAll(): void {
    const r = this.renderer;
    r.mode = this.mode;
    r.antialiasing = this.settings.graphics.antialiasing;
    if (Math.abs(r.renderScale - this.settings.graphics.renderScale) > 1e-6) r.applyRenderScale(this.settings.graphics.renderScale);
    r.lens = this.mode === 'raw' ? { ...NO_LENS } : this.effectiveLens();
    r.grade = this.grade; this.syncFov();
    this.lab.applyGraphics(this.settings.graphics);
    this.lab.reducedFlashing = this.settings.accessibility.reducedFlashing;
    if (this.recEl) this.recEl.style.display = this.settings.camera.timestampOverlay && this.mode === 'lab' ? 'flex' : 'none';
    this.lab.camera.aspect = window.innerWidth / window.innerHeight; this.lab.camera.updateProjectionMatrix();
    saveSettings(window.localStorage, this.settings);
  }

  setGraphicsPreset(p: Exclude<GraphicsPreset, 'custom'>): void { this.settings.graphics = applyGraphicsPreset(this.settings.graphics, p); this.applyAll(); }
  touchCustom(): void { this.settings.graphics.preset = 'custom'; }

  private updatePath(dt: number): void {
    if (!this.path.on) return;
    this.time += 0; const span = 175; const d = (this.pathDist += this.path.speed * dt) % span;
    this.lab.camera.position.set(Math.sin(d * 0.11) * 0.9, 1.45 + Math.sin(d * 3.1) * 0.015, 18 - d);
    this.cam.yaw = Math.sin(d * 0.07) * 0.12; this.cam.pitch = Math.sin(d * 0.05) * 0.02;
  }
  private pathDist = 0;

  frame(now: number): void {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.paused) {
      this.time += dt;
      this.renderer.perf.beginFrame(now);
      if (this.play.active) this.play.update(dt); else { this.cam.scripted = this.path.on; this.updatePath(dt); this.cam.update(dt); }
      this.lab.update(dt, this.time);
      for (const f of this.onFrame) f(dt);
      this.renderer.render(this.lab.scene, this.lab.camera, dt, this.lab.frozenTime ?? this.time, false, this.play.active ? this.play.view : undefined);
      this.renderer.perf.endFrame();
      this.updateHud(now);
    }
    requestAnimationFrame((n) => this.frame(n));
  }

  private updateHud(now: number): void {
    if (!this.hud || now - this.hudAt < 400) return; this.hudAt = now;
    const p = this.renderer.perf.hud; const i = this.renderer.gl.info.render;
    this.hud.textContent = `${p.fps.toFixed(0)} fps · CPU ${p.cpu.toFixed(1)} ms · GPU ${this.renderer.perf.gpuTimerAvailable ? p.gpu.toFixed(1) + ' ms' : 'n/a'} · ${i.calls} calls · ${(i.triangles / 1000).toFixed(0)}k tris${this.lab.standIn.group.visible ? ' · creature ' + this.lab.standIn.label : ''}`;
    if (this.recEl && this.recEl.style.display !== 'none') { const t = Math.floor(this.time); const f = Math.floor((this.time % 1) * 24); const tc = (n: number): string => String(n).padStart(2, '0'); const el = this.recEl.querySelector('.tc'); if (el) el.textContent = `${tc(Math.floor(t / 3600))}:${tc(Math.floor(t / 60) % 60)}:${tc(t % 60)}:${tc(f)}`; }
  }

  /** Look-dev: show a baked character (assets/characters/<name>.glb) `ahead` metres in front of the spawn point, facing it. */
  async showCharacter(name: string, ahead = 9): Promise<void> {
    const sp = this.lab.spawn; const m = await this.stage.show(name); void m; if (!sp) return; const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw), x = sp.x + fx * ahead, z = sp.z + fz * ahead;
    this.stage.place(x, this.lab.groundY(x, z), z, this.lab.camera.position.clone().set(sp.x, 0, sp.z));
  }

  // ---------------- deterministic stills + stats (used by the harness)
  /** Render exactly one frame at a frozen time with snapped exposure (deterministic), leaving the loop paused. */
  still(t = 12): void {
    this.paused = true; this.lab.frozenTime = t; this.time = t;
    this.cam.scripted = true; this.path.on = false;
    this.lab.update(0.016, t); this.stage.advanceTo(this.lab.camera, Math.min(t, 4)); if (this.play.active) this.play.update(0); else this.cam.apply();
    this.renderer.render(this.lab.scene, this.lab.camera, 0.016, t, true, this.play.active ? this.play.view : undefined);
  }
  resume(): void { this.paused = false; this.lab.frozenTime = null; this.cam.scripted = false; this.last = performance.now(); }
  stats(): LumaStats { this.still(this.lab.frozenTime ?? 12); return this.renderer.readStats(); }

  setFog(p: FogPresetName): void { this.lab.setFog(p); }
  setPose(i: number): void { this.cam.setPose(POSES[i % POSES.length]!); }
}
