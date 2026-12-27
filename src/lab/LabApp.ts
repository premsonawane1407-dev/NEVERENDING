import { AssetLoader } from '../assets/Loader';
import { windowUniforms } from '../world/WindowGlass';
import { DEFAULT_GRADE, type GradeParams } from '../camera/LensPass';
import { NO_LENS, lensParamsFor, type LensParams } from '../camera/Presets';
import { LabRenderer, type LumaStats, type RenderMode } from '../core/Renderer';
import { applyGraphicsPreset, defaultSettings, loadSettings, saveSettings, type GraphicsPreset, type Settings } from '../core/Settings';
import { CYCLE_LOOPS, CYCLE_MODES, cycleBlend, cycleLabel, cyclePreset, cycleStart, type CycleMode } from '../atmosphere/DayCycle';
import { ENV_PRESETS, ENV_PRESET_NAMES, type EnvPresetName } from '../atmosphere/Presets';
import { setCharacterLookEnvironment } from '../characters/CharacterLook';
import { CharacterStage } from '../characters/CharacterStage';
import type { Sighting } from '../characters/encounter/Sighting';
import { createSighting, sightingRequested } from '../characters/encounter/SightingHost';
import { WorldFlash } from '../gun/MuzzleFlash';
import { createHunt, huntRequested, type HuntController } from '../hunt/HuntHost';
import { disposeGroup } from '../city/RoadMesh';
import { menuFlags } from '../menu/entry';
import { heroSpawnOverride } from '../menu/heroHook';
import type { MenuDirector } from '../menu/MenuDirector';
import type { Gallery, StudioMode } from '../gallery/Gallery';
import type { AsHer } from '../hunt/PlayAsHer';
import type { SafeHouse } from '../hunt/SafeHouse';
import { Lab, POSES } from '../world/Lab';
import type { FogPresetName } from '../world/materials';
import { LabCamera } from './LabCamera';
import { attachGameplay } from '../gameplay/GameplayHost';
import { PlayMode } from './PlayMode';

/** localStorage key of the chosen time of day (its own key: the settings schema belongs to the menu work). */
export const TIME_KEY = 'neverending.timeOfDay';
const CYCLE_KEY = 'neverending.timeCycle';
const asCycle = (v: string | null): CycleMode | null => (v && (CYCLE_MODES as readonly string[]).includes(v) ? (v as CycleMode) : null);
function readCycle(ls: Storage): CycleMode | null { try { return asCycle(ls.getItem(CYCLE_KEY)); } catch { return null; } }
function readTimeOfDay(ls: Storage): EnvPresetName | null { try { const v = ls.getItem(TIME_KEY); return v && (ENV_PRESET_NAMES as readonly string[]).includes(v) ? (v as EnvPresetName) : null; } catch { return null; } }

export interface FxToggles { distortion: boolean; chromaticAberration: boolean; vignette: boolean; grain: boolean; dust: boolean; autoExposure: boolean }

/** The Camera Lab application: owns settings, the scene, the render loop and the `window.__lab` API used by tests/harness. */
export class LabApp {
  settings: Settings = defaultSettings();
  fx: FxToggles = { distortion: true, chromaticAberration: true, vignette: true, grain: true, dust: true, autoExposure: true };
  grade: GradeParams = { ...DEFAULT_GRADE };
  mode: RenderMode = 'lab';
  renderer!: LabRenderer; loader!: AssetLoader; lab!: Lab; cam!: LabCamera; play!: PlayMode; stage!: CharacterStage; sighting: Sighting | null = null; hunt: HuntController | null = null;
  /** set while you are playing as her (src/hunt/PlayAsHer.ts); the hunt stands aside */
  asHer: AsHer | null = null;
  /** the story (src/story/StoryHost): her house, the evidence, the journal; null outside the city */
  story: import('../story/StoryHost').StoryController | null = null;
  /** picking up small things and throwing them (gameplay/Throwing.ts) */ throwing: import('../gameplay/Throwing').Throwing | null = null;
  /** furniture dragged against a door (gameplay/Barricade.ts) */ barricade: import('../gameplay/Barricade').Barricade | null = null;
  /** gaps in board fences squeezed through (gameplay/Squeeze.ts) */ squeeze: import('../gameplay/Squeeze').Squeeze | null = null;
  /** tall board fences climbed over (gameplay/FenceClimb.ts) */ fenceClimb: import('../gameplay/FenceClimb').FenceClimb | null = null;
  /** broken glass on floors (gameplay/BrokenGlass.ts) */ glass: import('../gameplay/BrokenGlass').BrokenGlass | null = null;
  /** drawers that open (gameplay/Drawers.ts) */ drawers: import('../gameplay/Drawers').Drawers | null = null;
  /** ground-floor windows opened and climbed through (gameplay/Windows.ts) */ windows: import('../gameplay/Windows').Windows | null = null; private huntReady: Promise<void> = Promise.resolve(); private becoming = false;
  /** CONTINUE hands the hunt the saved run's start and lit house through this (src/hunt/HuntHost takes it, once, when play begins); null for a new game. */
  resumeRun: { home: { x: number; z: number; yaw: number }; goal: SafeHouse | null } | null = null;
  /** The cinematic opening + main menu (src/menu), when the game was opened with ?menu. It borrows the player's camera through PlayMode's intro layer. */
  menu: MenuDirector | null = null;
  /** The studio (src/gallery), made the first time it is opened; while open it is drawn in place of the street. */
  gallery: Gallery | null = null;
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
    { const mf = menuFlags(location.search); if (mf.menu) this.lab.spawnOverride = heroSpawnOverride(mf.hero); }   // the city is built at the menu's start place, once
    await this.lab.build(this.settings);
    const flashlight = await this.loader.model('flashlight');
    // the hands ("First Person hands rigged", CC BY); without the file the torch is shown on its own
    const hand = await this.loader.model('hands_fp').catch(() => { console.info('[view-model] hands model not found - playing with the torch only.'); return null; });
    this.play = new PlayMode(this, canvas, { flashlight, hand });
    // the revolver (src/gun): loaded only when it can be had (?gun hands it over at the start; the story when it is taken in place D, or kept from an earlier visit)
    if (this.play.gun.state.owned) await this.armGun();
    attachGameplay(this);                                                                                     // doors, walk-in houses, the use key (src/gameplay)
    // time of day: the saved choice (not with ?fresh / ?env=, which tools and look-dev use); the lens and the characters follow the preset
    this.lab.onEnvironment = (p, tick) => {
      setCharacterLookEnvironment(p.charAmbient); this.play.view.setEnvironmentLevel(p.charAmbient); this.renderer.maxEv = p.maxEv;
      if (tick) { if (this.mode !== 'raw') this.renderer.lens = this.effectiveLens(); } else this.applyAll();             // the cycle's per-frame ticks only refresh the lens; a real change also saves the settings
    };
    { const saved = q.has('fresh') || q.has('env') ? null : readTimeOfDay(window.localStorage); if (saved && saved !== this.lab.envName) this.lab.applyEnvironment(saved); else this.lab.onEnvironment(ENV_PRESETS[this.lab.envName], false); }
    { const cq = q.get('cycle'), saved = q.has('fresh') || q.has('env') ? null : readCycle(window.localStorage), m = cq !== null ? asCycle(cq) : saved; if (m && m !== 'off') this.setCycle(m); }
    this.warmUp();
    this.stage = new CharacterStage(this.loader, this.lab.scene); this.onFrame.push((dt) => this.stage.update(this.lab.camera, dt));
    const want = new URLSearchParams(location.search).get('char'); if (want) void this.showCharacter(want);   // ?char=huntress_hunter : look-dev, 9 m ahead of the spawn
    const hm = huntRequested(); if (hm) this.huntReady = createHunt(this, hm).then((h) => { this.hunt = h; });                       // ?hunt[=now] : the chainsaw hunt (src/hunt); it takes the place of the sighting
    const sm = hm ? null : sightingRequested(); if (sm) void createSighting(this, sm).then((s) => { this.sighting = s; });   // ?sighting[=hunter|chainsaw|crying] : the Stage 1 demo (src/characters/encounter)
    window.addEventListener('keydown', (e) => { const k = ({ Digit1: 'huntress_calm', Digit2: 'huntress_hunter', Digit3: 'huntress_chainsaw', Digit4: 'huntress_crying' } as Record<string, string>)[e.code]; if (k && this.stage.activeName) void this.showCharacter(k); });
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
  /** the field of view the lens preset asks for (the third-person view narrows from it) */
  get lensFov(): number { return this.mode === 'raw' ? NO_LENS.fovDeg : this.renderer.lens.fovDeg; }
  private syncFov(): void {
    const fov = this.lensFov;
    if (Math.abs(this.lab.camera.fov - fov) > 1e-3) { this.lab.camera.fov = fov; this.lab.camera.updateProjectionMatrix(); }
  }

  resize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.lab.camera.aspect = window.innerWidth / window.innerHeight; this.lab.camera.updateProjectionMatrix();
  }

  /** Effective lens parameters: preset × intensity × post-processing intensity, then per-effect toggles. */
  private gunModel: Promise<boolean> | null = null;
  /** Load the revolver's model once and put it in the hands (first person) and on the figure (third): before the gun is first drawn. */
  armGun(): Promise<boolean> {
    return (this.gunModel ??= this.loader.model('revolver').then((gun) => { this.play.view.attachGun(gun); this.play.body.gunModel = gun; this.play.flash = new WorldFlash(this.lab.scene); return true; }).catch(() => { this.gunModel = null; return false; }));
  }
  effectiveLens(): LensParams {
    const cs = this.settings.camera; const boosted = this.sprintBoost > 0 && !cs.motion.reduceMotion ? { ...cs, intensity: Math.min(100, cs.intensity + 25 * this.sprintBoost) } : cs;
    const l = { ...lensParamsFor(boosted, this.settings.graphics) };
    if (!this.fx.distortion) { l.distortion = 0; l.overscan = 1; }
    if (!this.fx.chromaticAberration) l.caPixels = 0;
    if (!this.fx.vignette) l.vignette = 0;
    if (!this.fx.grain) l.grain = 0;
    if (!this.fx.dust) l.dust = 0;
    l.autoExposure = this.fx.autoExposure ? 1 : 0; l.exposureEv += this.lab.envExposureEv; l.satMul *= this.lab.envSaturation; l.contrastMul *= this.lab.envContrast;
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
    this.lab.reducedFlashing = this.settings.accessibility.reducedFlashing; windowUniforms.uWinCalm.value = this.lab.reducedFlashing ? 1 : 0;   // lit windows: a television's light holds steady
    if (this.recEl) this.recEl.style.display = this.settings.camera.timestampOverlay && this.mode === 'lab' ? 'flex' : 'none';
    this.lab.camera.aspect = window.innerWidth / window.innerHeight; this.lab.camera.updateProjectionMatrix();
    saveSettings(window.localStorage, this.settings);
  }

  /** Time of day (dusk, night, blackout...): the sky, fog, key light, lamps, windows and the exposure; remembered for the next visit. */
  setTimeOfDay(name: EnvPresetName): void { this.cycle.mode = 'off'; this.lab.applyEnvironment(name); try { window.localStorage.setItem(TIME_KEY, name); window.localStorage.setItem(CYCLE_KEY, 'off'); } catch { /* private mode: not remembered */ } }

  /** The day / night cycle (dusk <-> night as play time passes; atmosphere/DayCycle): `off` freezes the nearer of the two. It starts from the time of day the player is in. Remembered. */
  cycle: { mode: CycleMode; t: number; k: number } = { mode: 'off', t: 0, k: -1 };
  setCycle(mode: CycleMode): void {
    const was = this.cycle.mode, k = this.cycle.k >= 0 ? this.cycle.k : this.lab.envName === 'dusk' || this.lab.envName === 'day' ? 0 : 1;
    if (mode === 'off') { if (was !== 'off') this.lab.applyEnvironment(k < 0.5 ? 'dusk' : 'night'); this.cycle.mode = 'off'; this.cycle.k = -1; }
    else {
      const loop = CYCLE_LOOPS[mode]; this.cycle.mode = mode; this.cycle.t = k >= 0.5 ? cycleStart('night', loop) : cycleStart('dusk', loop); this.cycle.k = -1; this.tickCycle(0, true);
    }
    try { window.localStorage.setItem(CYCLE_KEY, mode); } catch { /* private mode */ }
  }
  /** Menu text: what the cycle is doing now. */
  cycleLabel(): string { return this.cycle.mode === 'off' ? '' : cycleLabel(this.cycle.t, CYCLE_LOOPS[this.cycle.mode]); }
  private tickCycle(dt: number, force = false): void {
    const c = this.cycle; if (c.mode === 'off') return;
    c.t += dt; const k = cycleBlend(c.t, CYCLE_LOOPS[c.mode]);
    if (!force && Math.abs(k - c.k) < 0.002) return;                              // an unchanged hold: nothing to do
    c.k = k; this.lab.envName = k < 0.5 ? 'dusk' : 'night'; this.lab.applyPreset(cyclePreset(k), !force);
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
      this.menu?.update(dt);
      // a thing held up and looked at (gameplay/Examine.ts): the rest of the game holds still (the street, her, the hunt, the weather), as an inspection screen does;
      // only the hands' own frame runs, which turns the thing. Nothing of the world is updated or drawn again until it is lowered (camera/FocusPass keeps the picture).
      const still = this.renderer.focus.still && !!this.renderer.focus.root;
      if (this.play.active) { this.play.update(dt); if (!this.play.paused && !still) this.tickCycle(dt); } else { this.cam.scripted = this.path.on; this.updatePath(dt); this.cam.update(dt); }
      if (!still) {
        this.lab.update(dt, this.time);
        this.asHer?.update(dt);
        for (const f of this.onFrame) f(dt);
      }
      if (this.gallery?.open) this.gallery.frame(dt);
      else this.renderer.render(this.lab.scene, this.lab.camera, dt, this.lab.frozenTime ?? this.time, false, this.play.overlay);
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

  /** You take her, and a survivor runs for the lit house. Needs the street in play; false if she is not to be had (no hunt, or no city). */
  async playAsHer(): Promise<boolean> {
    if (this.asHer || this.becoming) return false; this.becoming = true;
    try { await this.huntReady; const { playAsHer } = await import('../hunt/PlayAsHer'); this.asHer = await playAsHer(this); return !!this.asHer; }
    finally { this.becoming = false; }
  }

  /** Open the antagonist studio; `onClose` runs when the visitor leaves it, `onPlay` if they choose to play as her. */
  async openGallery(onClose?: () => void, onPlay?: () => void, mode?: StudioMode): Promise<void> {
    const { Gallery } = await import('../gallery/Gallery');
    (this.gallery ??= new Gallery(this)).show(onClose, onPlay, mode);
  }

  /** Look-dev: show a baked character (assets/characters/<name>.glb) `ahead` metres in front of the spawn point, facing it. */
  async showCharacter(name: string, ahead = 9): Promise<void> {
    const sp = this.lab.spawn; const m = await this.stage.show(name); void m; if (!sp) return; const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw), x = sp.x + fx * ahead, z = sp.z + fz * ahead;
    this.stage.place(x, this.lab.groundY(x, z), z, this.lab.camera.position.clone().set(sp.x, 0, sp.z));
  }

  /**
   * Draw one of everything the city can show (and the hand + torch overlay) with the flashlight on and off, before the first frame the player sees: shaders compile and
   * textures / geometry upload now instead of as a 50-700 ms stall when a walk first meets a material (see city/WarmUp.ts). Leaves the camera and the torch as they were.
   */
  private warmUp(): void {
    if (new URLSearchParams(location.search).has('nowarm')) return;   // for A/B measurements
    const city = this.lab.city, g = city?.warmGroup(); if (!city || !g) return; const t0 = performance.now(), cam = this.lab.camera, p = cam.position.clone(), q = cam.quaternion.clone(), torch = this.lab.flashlight.on;
    const sp = this.lab.spawn; if (!sp) return; const y = this.lab.groundY(sp.x, sp.z); g.position.set(sp.x, y, sp.z); cam.position.set(sp.x, y + 1.6, sp.z); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld(true); this.lab.scene.add(g);
    try { for (const on of [true, false]) { this.lab.flashlight.setOn(on); this.renderer.render(this.lab.scene, cam, 0.016, 12, true, this.play.view); this.renderer.render(this.lab.scene, cam, 0.016, 12, true, this.play.view); } }
    finally { this.lab.scene.remove(g); disposeGroup(g); this.lab.flashlight.setOn(torch); cam.position.copy(p); cam.quaternion.copy(q); cam.updateMatrixWorld(true); }
    console.info(`[warm-up] shaders, textures and geometry primed in ${(performance.now() - t0).toFixed(0)} ms`);
  }

  // ---------------- deterministic stills + stats (used by the harness)
  /** Render exactly one frame at a frozen time with snapped exposure (deterministic), leaving the loop paused. */
  still(t = 12): void {
    this.paused = true; this.lab.frozenTime = t; this.time = t;
    this.cam.scripted = true; this.path.on = false;
    this.lab.update(0.016, t); this.stage.advanceTo(this.lab.camera, Math.min(t, 4)); if (this.play.active) this.play.update(0); else this.cam.apply();
    this.renderer.render(this.lab.scene, this.lab.camera, 0.016, t, true, this.play.overlay);
  }
  resume(): void { this.paused = false; this.lab.frozenTime = null; this.cam.scripted = false; this.last = performance.now(); }
  stats(): LumaStats { this.still(this.lab.frozenTime ?? 12); return this.renderer.readStats(); }

  setFog(p: FogPresetName): void { this.lab.setFog(p); }
  setPose(i: number): void { this.cam.setPose(POSES[i % POSES.length]!); }
}
