/**
 * The one piece of glue between the menu and the game. Per frame it advances the opening (or the NEW GAME hand-over), asks the pure models (IntroShots,
 * NewGameSequence) what is true at that moment, and applies it:
 *   - the camera, through PlayMode's `intro` layer (PlayMode stays the only writer of the camera),
 *   - the exposure, through the grade the renderer already reads,
 *   - the street lamps, through their own `state`,
 *   - the screen (MenuUI) and the sound (AudioEngine, Ambience, LampVoices).
 * It adds no render loop and no camera: `LabApp.frame()` calls `update(dt)` before the play layer, and everything it touches is restored or handed over.
 *
 * Guards (the owner's brief): NEW GAME can only be chosen from MENU_IDLE and only once (the state machine refuses the second request); nothing moves while it
 * runs (PlayMode ignores the keyboard and mouse while `intro.on`); the camera has one writer; the flashlight is switched on exactly once; the ambience is
 * created once and never restarted.
 */
import { Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { DistantNoises } from '../audio/Distant';
import { HeroDetails } from '../details/HeroDetails';
import { Ambience, LampVoices, type AmbienceLevels } from '../audio/Ambience';
import { mulberry32 } from '../audio/rng';
import { UiSounds } from '../audio/UiSounds';
import { MenuMusic } from '../audio/Music';
import type { SoundName } from '../audio/synth';
import { TIME_KEY, type LabApp } from '../lab/LabApp';
import { patchMaterial } from '../world/materials';
import type { Lamp } from '../world/Props';
import { MENU_ENV, type MenuFlags } from './entry';
import { GameFlow, type FlowState } from './flow';
import { heroSpawn, trackAt, type HeroData, type TrackPoint } from './HeroPlace';
import { resolvedHero } from './heroHook';
import { BED_AT_REST, buildIntroScript, type IntroEvent } from './IntroScript';
import { GLIDE_DISTANCE, MENU_EYE_LIFT, lampIgniteAt, lampLit, letterAlpha, makePlan, outageLit, sampleIntro, type IntroFrame, type IntroPlan } from './IntroShots';
import { MenuUI, type MenuFrame, type MenuHooks, type MenuItemId } from './MenuUI';
import { NEW_GAME, clothBetween, sampleNewGame, type NewGameFrame } from './NewGameSequence';
import { fireEvent, type ScriptParts } from './scheduleScript';
import { angleDelta, smooth } from './timeline';
import { citySeed } from '../city/CityScene';
import { SAVE_EVERY, canSave, clearRun, describeRun, loadRun, markBackToMenu, saveRun, type SavedRun } from '../core/SaveGame';

/** How much of the body's breathing shows in the menu picture (1 = what the player has in the game): "extremely subtle". */
const BREATH_MAX = 0.6;
/** Sounds are scheduled this far ahead of the picture (s), so they land on the beat instead of one frame late. */
const LOOKAHEAD = 0.1;
/** A skipped opening goes through black for this long (s) on the way out and in. */
const DIP_OUT = 0.4, DIP_IN = 0.6;
/** CONTINUE: the picture comes back up from black over this long (s), once the player stands where the run left them. */
const CONTINUE_IN = 1.2;
/** Nobody skips by accident in the first second. */
const SKIP_AFTER = 1.0;
/** Lamps within this distance (m) of where the opening starts light up with it. Further ones are in the fog and not streamed. */
const LAMP_RADIUS = 170;
/** Only the nearest lamps get the full head-model (HRTF) panner; the rest a cheap one. */
const HRTF_LAMPS = 6;

interface ManagedLamp { lamp: Lamp; orig: Lamp['state']; d: number }

export class MenuDirector {
  readonly flow = new GameFlow();
  readonly plan: IntroPlan;
  readonly hero: HeroData | null;
  /** The opening's sound as data; built once the street has settled (it needs the lamps). */
  script: IntroEvent[] = [];
  /** The opening's clock (s). It keeps counting in the menu: the breathing and the sway are functions of it. */
  t = 0;
  /** NEW GAME's clock (s) once it has been chosen. */
  ng = 0;
  frame!: IntroFrame; ngFrame: NewGameFrame | null = null;
  /** Everything the director did that the tests care about: the opening's clock, NEW GAME's clock, what. */
  readonly log: Array<{ t: number; ng: number; what: string }> = [];
  private note(what: string): void { this.log.push({ t: this.t, ng: this.ng, what }); }

  private readonly lamps: ManagedLamp[] = []; private readonly managed = new Set<Lamp>(); readonly late = new Map<Lamp, Lamp['state']>(); private holding = true;
  /** For each managed lamp (far to near): its rank among the lamps ahead of the camera that the outage takes (0 = farthest), or -1. */
  readonly outageRank: number[] = [];
  private hd: HeroDetails | null = null; private distant: DistantNoises | null = null;
  private engine: AudioEngine | null = null; private sounds: UiSounds | null = null; private menuMusic: MenuMusic | null = null; private bed: Ambience | null = null; private voices: LampVoices | null = null; private parts: ScriptParts | null = null;
  private scriptI = 0; private audioDown = false;
  private readonly baseBias: number; private readonly heroGround: number; private readonly glide: number;
  private readonly tp: TrackPoint = { x: 0, z: 0, yaw: 0 };
  private readonly mf: MenuFrame; private readonly letterA: Float32Array;
  private readonly fwd = new Vector3(); private readonly up = new Vector3();
  private osCalm = false; private caps: Mesh[] = [];
  private skipPhase: 'out' | 'in' | null = null; private skipK = 0;
  private torchOn = false; private lockAsked = false; private handedOver = false; private finished = false;
  /** The saved run CONTINUE offers (null: none, or `?fresh`), and CONTINUE while it is under way (the black, then the picture coming back). */
  saved: SavedRun | null = null; private cont: { run: SavedRun; frames: number; placed: boolean } | null = null; private contK = 0;
  /** Saving (core/SaveGame): off with `?fresh`, which the tools use so that they always find the menu as a first visit finds it. */
  private readonly saving: boolean; private sinceSave = 0; private pausedWas = false; private wonWas = false;
  private readonly seed: number; private readonly onHide: (e?: Event) => void;
  private readonly onSkipKey: (e: KeyboardEvent) => void; private readonly onSkipPointer: () => void;

  constructor(private readonly app: LabApp, private readonly ui: MenuUI, private readonly flags: MenuFlags) {
    const st = app.settings; this.hero = resolvedHero().hero;
    // the darker setting: night, unless a time of day was asked for in the address (`?env=`) or chosen by the player in the pause menu (saved)
    { const q = new URLSearchParams(location.search); let saved: string | null = null; try { saved = window.localStorage.getItem(TIME_KEY); } catch { /* private mode */ } if (!q.has('env') && !saved && app.lab.envName !== MENU_ENV) app.lab.applyEnvironment(MENU_ENV); }
    const osCalm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // no hero place (refused by the live city) means no road to glide along: the calm opening, which never moves the camera
    this.plan = makePlan({ reduceMotion: st.camera.motion.reduceMotion || osCalm || !this.hero, reducedFlashing: st.accessibility.reducedFlashing }, ui.letters);
    this.glide = this.hero ? GLIDE_DISTANCE : 0; this.heroGround = this.hero ? app.lab.groundY(this.hero.x, this.hero.z) : 0;
    this.baseBias = app.grade.exposureBias; this.letterA = new Float32Array(ui.letters);
    this.mf = { cover: 1, bars: 0, vig: 0, letters: this.letterA, eyebrow: 0, tagline: 0, menu: 0, foot: 0, skip: 0 };
    app.lab.onLampsLoaded = (ls) => this.holdNew(ls);
    ui.bind(st); ui.hooks = this.makeHooks(); this.osCalm = osCalm; ui.setCalm(this.plan.reduceMotion || st.camera.motion.reduceMotion);
    app.play.enterIntro(); this.apply();
    this.onSkipKey = (e) => { if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight' && e.code !== 'ControlLeft' && e.code !== 'AltLeft' && !e.metaKey) this.requestSkip(); };
    this.onSkipPointer = () => this.requestSkip();
    window.addEventListener('keydown', this.onSkipKey); window.addEventListener('pointerdown', this.onSkipPointer);
    this.flow.on((to, from) => this.note(`${from} -> ${to}`));
    // the saved run: CONTINUE is offered if there is one for this city; the pause card offers the way back here
    this.seed = app.lab.city ? citySeed() : 0; this.saving = !new URLSearchParams(location.search).has('fresh');
    this.saved = this.saving ? loadRun(this.storage, this.seed) : null; ui.setContinue(this.saved ? describeRun(this.saved, Date.now()) : null);
    app.play.menu.setMainMenu(true); app.play.menu.onMainMenu = () => this.backToMainMenu();
    this.onHide = (e?: Event) => { if (e?.type === 'pagehide' || document.visibilityState === 'hidden') this.saveNow(); };   // closing the tab, switching away, the computer sleeping
    window.addEventListener('pagehide', this.onHide); document.addEventListener('visibilitychange', this.onHide);
    // the black gate stays up ("loading") until the street has finished appearing; prepare() then offers the click, or begins at once with ?gate=0
  }

  prepared = false; private waited = 0; private idleFor = 0;
  /** The city is built in slices as the frame loop runs. The opening must start from a finished street, or the lamps nearest the camera would arrive after it began and could not ignite with the others. */
  private streetSettled(dt: number): boolean {
    const c = this.app.lab.city; if (!c) return true; this.waited += dt; this.idleFor = c.stats.queued === 0 ? this.idleFor + dt : 0;
    return this.idleFor >= 0.7 || this.waited >= 40;
  }
  private prepare(): void {
    if (this.prepared) return; this.prepared = true;
    this.collectLamps(); this.makeCaps(); this.makeDetails(); this.script = buildIntroScript(this.plan, this.lamps.length, this.outageRank); this.setLampsFor(0); this.apply();
    if (this.flags.gate) this.ui.gateReady(); else this.begin();
  }

  /**
   * The street's two small hidden details (src/details): the curtain in the lit upstairs window ahead and the damaged photograph in the mailbox beside the road. They are found in the live city
   * and attached to its own meshes, so they are made once the street has settled, while the screen is still covered; the wind that moves them is the wind the ambience gusts with.
   */
  private makeDetails(): void {
    const h = this.hero; if (!h || this.hd || new URLSearchParams(location.search).has('nodetails')) return;   // ?nodetails: for A/B measurements, like ?nowarm
    const t0 = performance.now(), app = this.app, s = heroSpawn(h), st = app.settings;
    this.hd = new HeroDetails(app.lab.scene, { x: s.x, z: s.z, yaw: s.yaw, groundY: this.heroGround }, app.lab.camera);
    this.hd.calm = st.camera.motion.reduceMotion ? 0.45 : 1; this.hd.wind.onGust = (p) => this.bed?.gust(1.5 + ((p - 0.6) / 0.4) * 0.7); if (this.bed) this.bed.externalGusts = true; this.hd.update(0); const t1 = performance.now();
    // The paper is lit by the real lights, and a lit material is one shader with the torch off and another with it on (the city's own were both built by LabApp.warmUp; these are new). Build both
    // now, under the cover, so the first light of NEW GAME (3.5 s) does not stop to compile them: a small private scene that holds only the details' meshes, compiled against the real scene's lights.
    const F = app.lab.flashlight, torch = F.on, mini = new Scene(); for (const m of this.hd.meshes()) mini.add(new Mesh(m.geometry, m.material));
    try { for (const on of [true, false]) { F.setOn(on); app.renderer.precompile(mini, app.lab.camera, app.lab.scene); } } finally { F.setOn(torch); mini.clear(); }
    console.info(`[details] found in ${(t1 - t0).toFixed(0)} ms, shaders primed in ${(performance.now() - t1).toFixed(0)} ms`);
  }
  /** The street's hidden details (tests and stills). */
  get details(): HeroDetails | null { return this.hd; }
  /** The one sound engine of the session, once the sound has started (null before): other systems that need sound should use this one instead of building a second AudioContext. */
  get audioEngine(): AudioEngine | null { return this.engine; }
  /** The far-off noises played so far (tests). */
  get distantEvents(): DistantNoises['events'] { return this.distant?.events ?? []; }
  /** Keep the far-off noises quiet for a while (a street scare has the stage). */
  quietDistant(seconds: number): void { this.distant?.quiet(seconds); }

  // ------------------------------------------------------------------------------------------------ starting
  /** "Click to begin" (or straight away with ?gate=0). Starts the sound inside the click, then the opening. Safe to call twice. */
  begin(): void {
    if (!this.flow.go(this.flags.intro ? 'INTRO' : 'MENU_IDLE')) return;
    this.t = 0; this.scriptI = 0;
    this.startAudio();       // inside the click's task: the browser only starts sound from a gesture
    if (this.flow.state === 'MENU_IDLE') { this.t = this.plan.duration; this.scriptI = this.script.length; this.setLampsFor(this.t); this.releaseLamps(); this.ui.setInteractive(true); this.menuSoundsAtRest(); }
    void this.ui.gateOut(this.flags.gate ? 1300 : 10); document.body.style.cursor = this.flow.state === 'INTRO' ? 'none' : '';
    this.apply();
  }

  private startAudio(): void {
    try {
      const engine = (this.engine = new AudioEngine(this.app.settings.audio)); void engine.resume();
      this.sounds = new UiSounds(engine); this.menuMusic = new MenuMusic(engine); this.bed = new Ambience(engine, mulberry32(1234)); this.bed.externalGusts = !!this.hd; this.bed.start(); this.bed.set({ presence: 0, wind: 0, hum: 0, rumble: 0 }, 0.001);
      this.distant = new DistantNoises(engine, mulberry32(31)); this.voices = new LampVoices(engine, mulberry32(777)); this.lamps.forEach((m, i) => this.voices!.add(m.lamp.head.x, m.lamp.head.y, m.lamp.head.z, i >= this.lamps.length - HRTF_LAMPS));
      this.parts = { ambience: this.bed, lamps: this.voices, rng: mulberry32(4242) };
      // The browser may refuse to start sound until it has had a click or a key (always so with ?gate=0): the next one starts it, and the sound then catches up with the picture.
      const ctx = engine.ctx, again = (): void => { void engine.resume(); };
      const stop = (): void => { window.removeEventListener('pointerdown', again); window.removeEventListener('keydown', again); ctx.removeEventListener('statechange', started); this.stopKick = null; };
      const started = (): void => { if (ctx.state !== 'running') return; stop(); this.lateStart(); };
      window.addEventListener('pointerdown', again); window.addEventListener('keydown', again); ctx.addEventListener('statechange', started); this.stopKick = stop;
    } catch (e) { console.warn('[menu] sound is unavailable:', e); this.engine = null; this.sounds = null; this.menuMusic = null; this.bed = null; this.voices = null; this.distant = null; this.parts = null; }
  }
  private stopKick: (() => void) | null = null;
  /** The sound became available after the opening had begun: put the bed and the lamps where the script says they are by now (events that came due while it was silent were dropped). */
  private lateStart(): void {
    if (!this.bed || !this.voices || (this.t < 0.5 && this.flow.state === 'INTRO')) return;    // the ordinary start: the script is about to say it all anyway
    const levels: AmbienceLevels = { presence: 0, wind: 0, hum: 0, rumble: 0 }; for (const e of this.script) { if (e.t > this.t) break; if (e.kind === 'bed') Object.assign(levels, e.levels); }
    this.bed.set(levels, 1.5); this.lamps.forEach((m, i) => this.voices!.setLit(i, m.lamp.state !== 'dead', undefined, true));
    if (this.flow.state === 'MENU_IDLE') this.menuMusic?.start();
  }
  /** The bed of the menu as it stands once the opening is over, for a menu that opens without the opening (?intro=0). */
  private menuSoundsAtRest(): void { this.bed?.set(BED_AT_REST, 1.5); this.voices && this.lamps.forEach((_, i) => this.voices!.setLit(i, true, undefined, true)); this.menuMusic?.start(); }

  // ------------------------------------------------------------------------------------------------ lamps
  /** Every street lamp around the start of the opening (any direction: a lit lamp behind the camera would still light the road): they are dark at the start and ignite far to near. Originally dead lamps stay dead. */
  private collectLamps(): void {
    const h = this.hero; if (!h) return; trackAt(h, this.glide, this.tp); const sx = this.tp.x, sz = this.tp.z, list: ManagedLamp[] = [];
    for (const l of this.app.lab.lamps) {
      const orig = this.late.get(l) ?? l.state;    // a lamp held dark while the street was loading keeps its true state in `late`
      if (orig === 'dead') continue; const d = Math.hypot(l.head.x - sx, l.head.z - sz);
      if (d > LAMP_RADIUS) continue;    // (further lamps stay in `late`: held dark by the opening, released when it has lit its own)
      this.late.delete(l); list.push({ lamp: l, orig, d });
    }
    list.sort((a, b) => b.d - a.d); this.lamps.push(...list); for (const m of list) this.managed.add(m.lamp);
    // the dark walks down the street: the three nearest lamps ahead, near the road's axis, go out far to near
    const hx = -Math.sin(h.yaw), hz = -Math.cos(h.yaw); this.outageRank.length = 0; this.outageRank.push(...list.map(() => -1));
    const ahead: number[] = []; list.forEach((m, k) => { const along = (m.lamp.head.x - sx) * hx + (m.lamp.head.z - sz) * hz; if (along >= 8 && along / m.d >= 0.8) ahead.push(k); });
    ahead.slice(-3).forEach((k, r) => { this.outageRank[k] = r; });
  }
  /**
   * A street lamp's glowing lens is part of one merged mesh with its neighbours' and cannot be dimmed on its own, so a dead lamp would still show a lit lens. While a lamp is dead
   * a near-black plate of the same size, on the same plane (drawn on top by polygon offset), stands in for it.
   */
  private makeCaps(): void {
    const geo = new PlaneGeometry(0.94, 0.34).rotateX(Math.PI / 2);   // a little larger than the lens (0.86 x 0.26), still inside the housing, so the turn of the arm cannot leave a sliver showing
    const mat = new MeshBasicMaterial({ color: new Color(0.012, 0.012, 0.014), side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); patchMaterial(mat, { fog: 'normal' });
    // the luminaire's arm is square to the road, so the plate is turned to the road's heading at the lamp (the nearest point of the start place's track)
    const h = this.hero, p: TrackPoint = { x: 0, z: 0, yaw: 0 };
    for (const m of this.lamps) {
      let yaw = 0, best = Infinity;
      if (h) for (let back = 0; back <= 300; back += 3) { trackAt(h, back, p); const d = (p.x - m.lamp.head.x) ** 2 + (p.z - m.lamp.head.z) ** 2; if (d < best) { best = d; yaw = p.yaw; } }
      const c = new Mesh(geo, mat); c.position.set(m.lamp.head.x, m.lamp.head.y + 0.01, m.lamp.head.z); c.rotation.y = yaw; c.visible = false; this.app.lab.scene.add(c); this.caps.push(c);
    }
  }
  /** Late arrivals: lamps that stream in after the opening began (the city loads ahead as the camera glides) stay dark until the managed lamps have all lit, then take their own state. */
  private get lateAt(): number { return this.plan.lamps.end + this.plan.lamps.burst; }
  private holdNew(ls: readonly Lamp[]): void {
    if (!this.holding) return;
    for (const l of ls) if (!this.managed.has(l) && !this.late.has(l) && l.state !== 'dead') { this.late.set(l, l.state); l.state = 'dead'; }
  }
  /** Pure in t, so a seek and a played frame agree. (New arrivals are caught at load by `holdNew`; this also covers any that slipped past.) */
  private holdLateLamps(t: number): void {
    for (const l of this.app.lab.lamps) if (!this.managed.has(l) && !this.late.has(l) && l.state !== 'dead') this.late.set(l, l.state);
    const on = t >= this.lateAt; for (const [l, orig] of this.late) l.state = on ? orig : 'dead';
    if (this.late.size > 80) { const here = new Set(this.app.lab.lamps); for (const l of [...this.late.keys()]) if (!here.has(l)) this.late.delete(l); }
  }
  /** Put every managed lamp in the state the opening says it has at time t: dark until its moment, a flicker, lit; later the outage may take it out and bring it back. */
  private setLampsFor(t: number): void {
    const n = this.lamps.length, burst = this.plan.lamps.burst;
    for (let k = 0; k < n; k++) {
      const m = this.lamps[k]!;
      m.lamp.state = t >= lampIgniteAt(this.plan, k, n) + burst + 0.05 ? (outageLit(this.plan, this.outageRank[k] ?? -1, t) ? m.orig : 'dead') : lampLit(this.plan, k, n, t) ? 'on' : 'dead';
      const cap = this.caps[k]; if (cap) cap.visible = m.lamp.state === 'dead';
    }
  }
  /** The opening is over (or skipped): every lamp is in the state the street gave it, and late arrivals are no longer held. */
  private releaseLamps(): void { this.holding = false; for (const c of this.caps) c.visible = false; for (const m of this.lamps) m.lamp.state = m.orig; for (const [l, orig] of this.late) l.state = orig; this.late.clear(); }

  // ------------------------------------------------------------------------------------------------ the frame
  update(dt: number): void {
    this.hd?.update(dt);   // the wind, the curtain and the photograph: in every state, for as long as the street is there
    const fading = !!this.cont; if (fading) this.stepContinue(dt);
    const s = this.flow.state; if (s === 'GATE' || this.finished) { if (s === 'GATE') { if (!this.prepared && this.streetSettled(dt)) this.prepare(); this.apply(); } else { this.ng += dt; this.audioFrame(dt); if (fading) this.apply(); this.keepRun(dt); } return; }   // (the sound goes on in play: the listener follows the player, the wind keeps gusting)
    if (s === 'INTRO' || s === 'MENU_IDLE') {
      this.t += dt; this.stepSkip(dt);
      if (s === 'INTRO' && this.flow.state === 'INTRO') { this.runScript(); if (this.t >= this.plan.interactiveAt) this.toMenu(); }
    } else this.stepNewGame(dt);
    this.apply(); this.audioFrame(dt);
  }

  /** Applies the current time to everything. Also what `seek` ends with, so a still taken after a seek is the frame the player would have seen. */
  private apply(): void {
    const app = this.app, I = app.play.intro, f = (this.frame = sampleIntro(this.plan, this.t)), ng = this.ngFrame, h = this.hero;
    // exposure: the picture opens like an eye adjusting
    app.grade.exposureBias = this.baseBias + f.ev;
    // camera: the road centre line behind the place -> the place; the player's own eye + the menu lift, lowered by NEW GAME
    if (I.on) {
      let yawFollow = 0; I.ox = 0; I.oz = 0; let gy = 0;
      if (h) { trackAt(h, f.pathFrac * this.glide, this.tp); I.ox = this.tp.x - h.x; I.oz = this.tp.z - h.z; yawFollow = angleDelta(this.tp.yaw, h.yaw); if (f.pathFrac > 0) gy = app.lab.groundY(this.tp.x, this.tp.z) - this.heroGround; }
      I.oy = gy + f.dy + MENU_EYE_LIFT * (ng ? 1 - ng.lower : 1); I.yaw = yawFollow + f.yaw; I.pitch = f.pitch; I.roll = f.roll;
      I.breath = BREATH_MAX * f.breath + (ng ? (1 - BREATH_MAX) * smooth(ng.t, NEW_GAME.lower[0], NEW_GAME.unlock) : 0);
      I.viewK = ng ? ng.hand : 0;   // the hand comes up into view over 2.0 - 3.5 s (not drawn at all before)
    }
    // the screen
    const nm = ng ? ng.menu : 1, mf = this.mf;
    for (let i = 0; i < this.letterA.length; i++) this.letterA[i] = letterAlpha(this.plan, i, this.t) * nm;
    mf.cover = Math.max(f.black, this.skipK, this.contK); mf.bars = f.bars; mf.vig = smooth(this.t, this.plan.black[1], this.plan.black[1] + 6) * nm; mf.eyebrow = smooth(this.t, this.plan.title[0] - 0.3, this.plan.title[0] + 0.9) * nm; mf.tagline = f.tagline * nm; mf.menu = f.menu * nm; mf.foot = f.menu * nm;
    mf.skip = this.flow.state === 'INTRO' ? smooth(this.t, 1.5, 3) * (1 - smooth(this.t, this.plan.menu[0] - 1.2, this.plan.menu[0])) * (1 - this.skipK) : 0;
    this.ui.set(mf); if (ng) this.ui.chosen(this.cont ? 'continue' : 'new', ng.select);
    // the lamps: only while the opening is still lighting them
    if (this.flow.state === 'INTRO' || this.flow.state === 'GATE') { this.setLampsFor(this.t); this.holdLateLamps(this.t); }
  }

  // ------------------------------------------------------------------------------------------------ the opening and the menu
  private runScript(): void {
    if (!this.engine || !this.parts || this.skipPhase) return;
    while (this.scriptI < this.script.length && this.script[this.scriptI]!.t <= this.t + LOOKAHEAD) { const e = this.script[this.scriptI++]!; if (this.engine.running) fireEvent(this.engine, e, this.engine.now + Math.max(0, e.t - this.t), this.parts); }
  }
  private toMenu(): void {
    if (!this.flow.go('MENU_IDLE')) return; document.body.style.cursor = ''; this.ui.setInteractive(true); this.releaseLamps();
    this.menuMusic?.start();   // the opening is over: the menu's quiet piano comes in under the street
  }

  /** Any key or click during the opening: through black, straight to the finished menu. Ignored in the first second, and when it is not the opening. */
  requestSkip(): void {
    if (!this.flow.canSkipIntro || this.skipPhase || this.t < SKIP_AFTER) return; this.skipPhase = 'out'; this.note('skip requested');
  }
  private stepSkip(dt: number): void {
    if (this.skipPhase === 'out') { this.skipK = Math.min(1, this.skipK + dt / DIP_OUT); if (this.skipK >= 1) this.jumpToEnd(); }
    else if (this.skipPhase === 'in') { this.skipK = Math.max(0, this.skipK - dt / DIP_IN); if (this.skipK <= 0) this.skipPhase = null; }
  }
  /** While the screen is black: everything is where it ends up, the sound arrives quietly, and the menu opens. */
  private jumpToEnd(): void {
    this.t = this.plan.duration; this.scriptI = this.script.length; this.skipPhase = 'in'; this.setLampsFor(this.t); this.releaseLamps(); this.flow.go('MENU_IDLE'); document.body.style.cursor = ''; this.ui.setInteractive(true);
    this.menuSoundsAtRest(); this.sounds?.play('open', { gain: 0.6 });
  }

  /** Test and stills API: put the opening at time t (no sound is fired, nothing advances). Only while the opening or the menu is showing. */
  seek(t: number): void {
    if (!this.prepared) this.prepare(); if (this.flow.state === 'GATE') this.flow.go('INTRO'); if (!this.flow.is('INTRO', 'MENU_IDLE')) return;
    this.t = Math.max(0, t); this.skipPhase = null; this.skipK = 0; this.scriptI = this.script.findIndex((e) => e.t > this.t); if (this.scriptI < 0) this.scriptI = this.script.length;
    if (this.t >= this.plan.interactiveAt) { if (this.flow.state === 'INTRO') { this.flow.go('MENU_IDLE'); this.ui.setInteractive(true); } }
    this.holding = this.t < this.plan.duration; this.setLampsFor(this.t); if (this.holding) this.holdLateLamps(this.t); else this.releaseLamps(); this.apply();
  }

  // ------------------------------------------------------------------------------------------------ NEW GAME
  /** NEW GAME was chosen. Only possible from the idle menu, only once. */
  startNewGame(): boolean {
    if (!this.flow.acceptsMenuInput || !this.flow.go('MENU_TRANSITION')) return false;
    this.ng = 0; this.ngFrame = sampleNewGame(0, this.app.settings.accessibility.reducedFlashing); this.ui.setInteractive(false); this.distant?.quiet(9); this.menuMusic?.stop(2.5);   // the click, the cloth and the first light have the stage (the game's own music takes over)
    // the click that chose NEW GAME is the user gesture the browser needs to capture the mouse; it is held until the hand-over is finished
    if (!this.lockAsked) { this.lockAsked = true; this.app.play.input.requestLock(); }
    return true;
  }
  /** "Play as her" in the studio: New Game's hand-over, done at once, and then the street is hers (the click is the gesture that captures the mouse). */
  startAsHer(): boolean {
    this.ui.away(false); if (!this.startNewGame()) return false;
    this.ng = NEW_GAME.moveEase[1]; this.stepNewGame(0); this.apply();
    void this.app.playAsHer().catch((e: unknown) => { console.warn('[menu] she could not be played', e); });
    return true;
  }
  private stepNewGame(dt: number): void {
    const app = this.app, I = app.play.intro, before = this.ng; this.ng += dt; const nf = (this.ngFrame = sampleNewGame(this.ng, app.settings.accessibility.reducedFlashing));
    const order: FlowState[] = ['MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY'];
    while (this.flow.state !== nf.state && order.indexOf(this.flow.state) < order.indexOf(nf.state)) { const next = order[order.indexOf(this.flow.state) + 1]!; if (!this.flow.go(next)) break; }
    for (const c of clothBetween(before, this.ng)) this.sounds?.play('cloth', { value: c.amount });   // the jacket as the eye lowers, the sleeve as the arm lifts, the grip
    // the switch: the click starts with the press (3.5 s); the contacts meet 34 ms later and the beam comes on, flickering, then reaches out from the near road (NewGameSequence: beam, reach)
    if (nf.torchOn && !this.torchOn) { this.torchOn = true; app.lab.flashlight.setOn(true); app.play.view.setLightOn(true); this.sounds?.play('torchClick', { gain: 0.9 }); this.note('flashlight on'); }
    if (this.torchOn) { const F = app.lab.flashlight; F.gain = nf.beam; F.range = nf.reach; app.play.view.setBeam(nf.beam); }
    if (nf.look && !this.handedOver) { this.handedOver = true; app.play.leaveIntro(); this.note('controls handed over'); }
    if (this.handedOver) { I.moveGain = nf.move; if (this.ng >= NEW_GAME.moveEase[1]) { I.moveGain = 1; this.finished = true; this.ui.setInteractive(false); } }
  }

  // ------------------------------------------------------------------------------------------------ CONTINUE and saving
  private get storage(): Storage | null { try { return window.localStorage; } catch { return null; } }
  /**
   * CONTINUE: the saved run's difficulty and character are put back, the screen goes black at once, and NEW GAME's hand-over is done in one step under the black (as
   * "Play as her" does): the player is put where the run left them, the streets there are built, the torch is on and the controls are theirs. Then the picture comes
   * back up. The click is still the gesture that captures the mouse. The hunt takes the run's start and lit house from `app.resumeRun` when play begins.
   */
  continueRun(): boolean {
    const run = this.saved; if (!run || !this.flow.acceptsMenuInput || this.cont) return false;
    const st = this.app.settings; st.play.difficulty = run.difficulty; st.play.protagonist = run.protagonist; st.play.antagonist = run.antagonist ?? 'huntress'; this.app.applyAll();   // (which also saves the settings)
    this.app.resumeRun = { home: { ...run.home }, goal: run.goal ? { ...run.goal, house: { ...run.goal.house } } : null };
    if (!this.startNewGame()) { this.app.resumeRun = null; return false; }
    this.cont = { run, frames: 0, placed: false }; this.contK = 1; this.note('continue'); this.apply();
    return true;
  }
  private stepContinue(dt: number): void {
    const c = this.cont!;
    if (!c.placed) {
      if (++c.frames < 2) return;                                     // let the black reach the screen before the (long, synchronous) street build
      const p = c.run.place, play = this.app.play;
      this.app.lab.city?.preload(p.x, p.z);
      play.player.teleport(p.x, p.z, p.yaw, p.pitch);                 // before the hand-over, so the camera starts from here with no swing
      this.ng = NEW_GAME.moveEase[1]; this.stepNewGame(0);             // the whole hand-over at once: torch on, controls given back, walking at full speed
      c.placed = true; this.note('continue: placed'); return;
    }
    this.contK = Math.max(0, this.contK - dt / CONTINUE_IN); if (this.contK <= 0) this.cont = null;
  }

  /** What the save rules need to know about this moment. */
  private moment(): Parameters<typeof canSave>[0] {
    const app = this.app, h = app.hunt;
    return { handedOver: this.finished && !this.cont, active: app.play.active && !app.play.intro.on, asHer: !!app.asHer, huntState: h ? h.hunt.state : null, won: !!h?.won };
  }
  /** Write the run now if the rules allow it. Returns whether it was written. */
  saveNow(): boolean {
    if (!this.saving || !canSave(this.moment())) return false;
    const app = this.app, p = app.play.player, h = app.hunt, home = h?.home ?? { x: p.x, z: p.z, yaw: p.yaw }, g = h?.goal ?? null;
    const run: SavedRun = {
      version: 1, savedAt: Date.now(), seed: this.seed, place: { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch }, home: { x: home.x, z: home.z, yaw: home.yaw },
      goal: g ? { x: g.x, z: g.z, variant: g.variant, house: { ...g.house } } : null, difficulty: app.settings.play.difficulty, protagonist: app.settings.play.protagonist, antagonist: app.hunt?.who ?? app.settings.play.antagonist,
    };
    if (!saveRun(this.storage, run)) return false;
    this.saved = run; this.sinceSave = 0; return true;
  }
  /** Per frame in play: every SAVE_EVERY seconds of play, at once when the game pauses, and the run is over (cleared) when you get inside the lit house. */
  private keepRun(dt: number): void {
    if (!this.saving) return;
    const play = this.app.play, won = !!this.app.hunt?.won;
    if (won && !this.wonWas) { clearRun(this.storage); this.saved = null; this.note('run over: inside the lit house'); }
    this.wonWas = won;
    if (play.paused && !this.pausedWas) this.saveNow();
    this.pausedWas = play.paused;
    if (play.paused) return;
    this.sinceSave += dt; if (this.sinceSave >= SAVE_EVERY) { this.sinceSave = 0; this.saveNow(); }
  }
  /**
   * BACK TO MAIN MENU (the pause card): the run is saved and the page loads again, straight to the menu (no opening: the gate's click is still needed for sound),
   * where CONTINUE carries on. The play and the menu are built as one journey from the menu into the street, so loading again is the clean way back.
   */
  backToMainMenu(): void {
    this.saveNow(); this.note('back to main menu');
    let session: Storage | null = null; try { session = window.sessionStorage; } catch { /* the opening just plays again */ }
    markBackToMenu(session); this.app.play.exit(); location.reload();
  }

  // ------------------------------------------------------------------------------------------------ sound, per frame
  private audioFrame(dt: number): void {
    const e = this.engine; if (!e) return; const cam = this.app.lab.camera, p = cam.position; cam.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    e.setListener(p.x, p.y, p.z, this.fwd.x, this.fwd.y, this.fwd.z, this.up.x, this.up.y, this.up.z); this.bed?.update(dt); this.distant?.update(dt, p.x, p.y, p.z, this.fwd.x, this.fwd.z);
  }

  // ------------------------------------------------------------------------------------------------ the screen's hooks
  private makeHooks(): MenuHooks {
    const app = this.app;
    return {
      sound: (name: SoundName, value?: number) => { this.sounds?.play(name, value === undefined ? {} : { value }); },
      activate: (id) => { if (id === 'new') this.startNewGame(); else if (id === 'continue') this.continueRun(); else if (id === 'exit') this.exit(); else this.studio(id); },
      settingsChanged: (what) => { if (what === 'audio') this.engine?.setLevels(app.settings.audio); if (what === 'motion') { if (this.hd) this.hd.calm = app.settings.camera.motion.reduceMotion ? 0.45 : 1; app.play.refreshComfort(); this.ui.setCalm(this.osCalm || app.settings.camera.motion.reduceMotion); } app.applyAll(); },
      presetChosen: (q) => { app.setGraphicsPreset(q); void app.lab.setTextureQuality(app.settings.graphics.textureQuality); },
      begin: () => this.begin(),
      returned: () => { this.engine?.setDuck(1, 0.5); if (this.flow.state === 'MENU_IDLE') this.ui.setInteractive(true); },
    };
  }
  private exit(): void { this.ui.showExit(); this.engine?.setDuck(0, 0.45); }
  /** The antagonist studio (src/gallery) over the menu; its Back brings the menu back as it was. */
  private studio(mode: 'protagonists' | 'antagonists'): void {
    const back = (): void => { this.ui.away(false); if (this.flow.state === 'MENU_IDLE') this.ui.setInteractive(true); };
    this.ui.setInteractive(false); this.ui.away(true);
    void this.app.openGallery(back, () => { this.startAsHer(); }, mode).catch((e: unknown) => { console.warn('[menu] the studio would not open', e); back(); });
  }

  /** Programmatic menu choice (tests). */
  choose(id: MenuItemId): void { this.ui.activateId(id); }
  info(): { state: FlowState; t: number; ng: number; lamps: number; lampStates: string[]; hero: string | null; audio: string; interactive: boolean } {
    return { state: this.flow.state, t: this.t, ng: this.ng, lamps: this.lamps.length, lampStates: this.lamps.map((m) => m.lamp.state), hero: this.hero?.id ?? null, audio: this.engine?.ctx.state ?? 'none', interactive: this.flow.acceptsMenuInput };
  }
  /** What the audio side has played, for the tests. */
  get audioLog(): { ui: Array<[string, number]>; lamps: Array<[number, boolean]> } { return { ui: this.sounds?.log ?? [], lamps: this.voices?.events ?? [] }; }
  get soundOn(): boolean { return !!this.engine?.running; }

  dispose(): void { window.removeEventListener('pagehide', this.onHide); document.removeEventListener('visibilitychange', this.onHide); this.hd?.dispose(); this.hd = null; for (const c of this.caps) { c.removeFromParent(); } this.caps[0] && (this.caps[0].geometry.dispose(), (this.caps[0].material as MeshBasicMaterial).dispose()); this.caps.length = 0; this.stopKick?.(); window.removeEventListener('keydown', this.onSkipKey); window.removeEventListener('pointerdown', this.onSkipPointer); this.releaseLamps(); this.menuMusic?.dispose(); this.menuMusic = null; this.engine?.dispose(); this.ui.dispose(); document.body.style.cursor = ''; this.audioDown = true; }
  get disposed(): boolean { return this.audioDown; }
}
