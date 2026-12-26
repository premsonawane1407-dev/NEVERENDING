/**
 * The one Web Audio context of the game: buses (interface, ambience, music), a shared fog reverb, a master compressor, and the loudness levels from Settings.
 *
 *   sounds -> bus.dry ------------------------------> master -> compressor -> speakers
 *          -> bus.wet -> reverb (convolver) -> return -> master
 *
 * Browsers only start audio after a click or key press, so the engine is created by the "click to begin" gate (the click is the gesture) and starts
 * running at once. It pauses with the tab (nobody wants a hidden tab to hum) and answers to `setLevels` with short ramps (no zipper noise).
 */
import type { AudioSettings } from '../core/Settings';
import { buildReverbIR, buildRoomIR, type Out } from './synth';

/** level of the room reverb's return (its tail is shorter and denser than the street's, so it needs less to be heard) */
const ROOM_RETURN = 0.75;
/** the street heard from inside a house: through a low-pass at `lp` Hz and `db` lower */
export const WALL = { lp: 650, db: -12 };

/** The street while the pause card is open: it falls to `k` of its level (0.3 = about -10 dB: still there, but well back) quickly (`down` s) and comes back a little more slowly (`up` s) when the game resumes. Time constants, in seconds. */
export const PAUSE_STREET_DUCK = { k: 0.3, down: 0.12, up: 0.3 } as const;

/** Slider percent -> linear gain. Squared, so the lower half of a slider still has a useful range. */
export const toGain = (pct: number): number => { const p = Math.min(100, Math.max(0, pct)) / 100; return p * p; };

export interface Bus extends Out { readonly dry: GainNode; readonly wet: GainNode }
export type BusName = 'ui' | 'ambience' | 'music';
/** What the ambience and the lamp voices need from an audio engine: the live one (AudioEngine) or an offline one built for measuring (offline.ts). */
export interface AudioHost { readonly ctx: BaseAudioContext; readonly buses: Record<BusName, Out>; readonly now: number; readonly running: boolean;
  /** the street's own sounds (wind, wires, lamps, far noises): on the ambience bus, but heard through the walls once the listener is indoors (setSpace). Absent: use buses.ambience. */
  readonly street?: Out }

export class AudioEngine implements AudioHost {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly buses: Record<BusName, Bus>;
  private readonly compressor: DynamicsCompressorNode; private readonly limiter: DynamicsCompressorNode; private readonly reverb: ConvolverNode; private readonly room: ConvolverNode;
  /** every bus's wet send meets here, then goes to the street's fog reverb or a room's, by where the listener is (setSpace) */
  private readonly wetIn: GainNode; private readonly toFog: GainNode; private readonly toRoom: GainNode; private space = 0;
  readonly street: Out; private readonly wall: Array<{ lp: BiquadFilterNode; g: GainNode }> = []; private streetDuck = 1;
  private levels: AudioSettings; private duck = 1; private readonly busDuck: Record<BusName, number> = { ui: 1, ambience: 1, music: 1 };
  private hidden = false; private wantRunning = true; private readonly onVis: () => void;
  private readonly hearLp: BiquadFilterNode; private readonly hearGain: GainNode; private readonly ring: GainNode; private ringOsc: OscillatorNode[] = [];

  constructor(levels: AudioSettings, ctx: AudioContext = new AudioContext({ latencyHint: 'interactive' })) {
    this.ctx = ctx; this.levels = { ...levels };
    this.master = ctx.createGain(); this.master.gain.value = toGain(levels.master);
    this.compressor = ctx.createDynamicsCompressor(); this.compressor.threshold.value = -12; this.compressor.knee.value = 12; this.compressor.ratio.value = 3.5; this.compressor.attack.value = 0.004; this.compressor.release.value = 0.22;
    // and a limiter last: nothing leaves above -2 dBFS whatever plays at once (the brief: "avoid excessive volume spikes and protect the player's hearing";
    // a true-peak ceiling of -1 to -2 dBTP is the loudness practice for games, Sony ASWG-R001 and EBU R 128)
    this.limiter = ctx.createDynamicsCompressor(); this.limiter.threshold.value = -2; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.001; this.limiter.release.value = 0.12;
    // the listener's own ears after a gunshot (deafen): everything heard through a low-pass and a level that close and then open again, and a thin
    // ringing of their own; open and silent until then
    this.hearLp = ctx.createBiquadFilter(); this.hearLp.type = 'lowpass'; this.hearLp.frequency.value = 22000; this.hearLp.Q.value = 0.5; this.hearGain = ctx.createGain();
    this.master.connect(this.hearLp); this.hearLp.connect(this.hearGain); this.hearGain.connect(this.compressor); this.compressor.connect(this.limiter); this.limiter.connect(ctx.destination);
    this.ring = ctx.createGain(); this.ring.gain.value = 0; this.ring.connect(this.compressor);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = buildReverbIR(ctx); const ret = ctx.createGain(); ret.gain.value = 0.9; this.reverb.connect(ret); ret.connect(this.master);
    this.room = ctx.createConvolver(); this.room.buffer = buildRoomIR(ctx); const rret = ctx.createGain(); rret.gain.value = ROOM_RETURN; this.room.connect(rret); rret.connect(this.master);
    this.wetIn = ctx.createGain(); this.toFog = ctx.createGain(); this.toRoom = ctx.createGain(); this.toRoom.gain.value = 0;
    this.wetIn.connect(this.toFog); this.toFog.connect(this.reverb); this.wetIn.connect(this.toRoom); this.toRoom.connect(this.room);
    const bus = (level: number): Bus => { const dry = ctx.createGain(), wet = ctx.createGain(); dry.gain.value = wet.gain.value = toGain(level); dry.connect(this.master); wet.connect(this.wetIn); return { dry, wet }; };
    this.buses = { ui: bus(levels.ui), ambience: bus(levels.ambience), music: bus(levels.music ?? 70) };
    // the street, and the walls of a house between it and you: dry and wet sends each through a low-pass and a level that close as you go in
    const through = (to: AudioNode): GainNode => { const i = ctx.createGain(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = 'lowpass'; lp.frequency.value = 22000; lp.Q.value = 0.5; i.connect(lp); lp.connect(g); g.connect(to); this.wall.push({ lp, g }); return i; };
    this.street = { dry: through(this.buses.ambience.dry), wet: through(this.buses.ambience.wet) };
    this.onVis = () => { this.hidden = document.hidden; void this.sync(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVis);
  }

  /**
   * A gunshot close by (src/gun, docs/EXPANSION/GUN_PLAN.md "Sound"): a .38 at the ear is 155 to 160 dB, far past the 140 dB at which the ear's
   * protective reflex and hair cells give out, so for a while afterwards everything is muffled and quieter and a ringing is left (the temporary
   * threshold shift and tinnitus that shooters describe; audiology puts most of the shift above 2 kHz, the ring often near 4 kHz). Here:
   * the world through a low-pass that drops to `lowHz` and a level `dropDb` down, both coming back over `secs`, and a thin tone near 4 kHz
   * fading over the same time. `k` 0..1 how much (indoors 1; outdoors, with no walls to throw the blast back, about half, and half as long).
   * Starts a moment after `at` so the shot itself is heard whole.
   */
  deafen(k: number, secs: number, at = this.ctx.currentTime, o: { lowHz?: number; dropDb?: number; ringDb?: number } = {}): void {
    const ctx = this.ctx, t = Math.max(ctx.currentTime, at) + 0.04, kk = Math.max(0, Math.min(1, k)); if (kk <= 0 || secs <= 0) return;
    const low = Math.max(400, (o.lowHz ?? 1000) / kk), drop = 10 ** (-((o.dropDb ?? 11) * kk) / 20), ring = 10 ** ((o.ringDb ?? -52) / 20) * kk;
    const f = this.hearLp.frequency, g = this.hearGain.gain, r = this.ring.gain;
    // closed at once, held shut for the first quarter, then opening (most of the way back by the end)
    const hold = t + 0.05 + secs * 0.25;
    f.cancelScheduledValues(t); f.setValueAtTime(Math.min(f.value, 22000), t); f.exponentialRampToValueAtTime(Math.min(22000, low), t + 0.05); f.setValueAtTime(Math.min(22000, low), hold); f.exponentialRampToValueAtTime(22000, t + secs);
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(drop, t + 0.05); g.setValueAtTime(drop, hold); g.setTargetAtTime(1, hold, secs / 4.5);
    if (!this.ringOsc.length) for (const hz of [3980, 4160]) { const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = hz; o2.connect(this.ring); o2.start(); this.ringOsc.push(o2); }
    r.cancelScheduledValues(t); r.setValueAtTime(r.value, t); r.linearRampToValueAtTime(ring, t + 0.15); r.setTargetAtTime(0, t + 0.15, secs / 3);
  }

  get running(): boolean { return this.ctx.state === 'running'; }
  get now(): number { return this.ctx.currentTime; }
  /** Call from a click / key handler. Resolves to whether audio is running. */
  async resume(): Promise<boolean> { this.wantRunning = true; await this.sync(); return this.running; }
  async suspend(): Promise<void> { this.wantRunning = false; await this.sync(); }
  private async sync(): Promise<void> {
    const should = this.wantRunning && !this.hidden;
    try { if (should && this.ctx.state === 'suspended') await this.ctx.resume(); else if (!should && this.ctx.state === 'running') await this.ctx.suspend(); } catch { /* the browser refused (no gesture yet): the next click retries */ }
  }

  setLevels(l: AudioSettings): void {
    this.levels = { ...l }; const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(toGain(l.master) * this.duck, t, 0.03);
    for (const [name, b] of Object.entries(this.buses) as Array<[BusName, Bus]>) { const g = toGain(l[name]) * this.busDuck[name]; b.dry.gain.setTargetAtTime(g, t, 0.03); b.wet.gain.setTargetAtTime(g, t, 0.03); }
  }
  get currentLevels(): AudioSettings { return { ...this.levels }; }
  /** Everything fades to `k` (0..1 of its set level) with time constant `tc` seconds: the exit screen, a hidden menu. */
  setDuck(k: number, tc = 0.4): void { this.duck = Math.min(1, Math.max(0, k)); this.master.gain.setTargetAtTime(toGain(this.levels.master) * this.duck, this.ctx.currentTime, tc); }
  /**
   * One bus alone fades to `k` (0..1 of its set level) with time constant `tc` seconds: the pause card lowers the street (the ambience bus) and leaves the interface
   * bus, and with it the card's own clicks and ticks, exactly as loud as before. (`setDuck` above turns everything down, the interface sounds included.) The reverb send
   * is lowered with the dry sound, so the tail does not stay loud after the wind has gone down.
   */
  setBusDuck(name: BusName, k: number, tc = 0.25): void {
    this.busDuck[name] = Math.min(1, Math.max(0, k)); const g = toGain(this.levels[name]) * this.busDuck[name], t = this.ctx.currentTime, b = this.buses[name];
    b.dry.gain.setTargetAtTime(g, t, tc); b.wet.gain.setTargetAtTime(g, t, tc);
  }
  busDuckOf(name: BusName): number { return this.busDuck[name]; }

  /**
   * Where the listener is: 0 out in the street, 1 in a room. Every wet send goes to the street's long fog tail outdoors and to a small room's short,
   * dense one indoors, crossfading over `tc` s (a doorway is crossed in about half a second). This is a listener-based reverb zone, the usual way
   * games do it (Wwise "auxiliary sends" by environment; Alien: Isolation and The Last of Us switch the reverb with the space the listener is in).
   */
  setSpace(indoor: number, tc = 0.25): void {
    const k = Math.min(1, Math.max(0, indoor)); if (Math.abs(k - this.space) < 1e-3) return; this.space = k; const t = this.ctx.currentTime;
    this.toFog.gain.setTargetAtTime(Math.cos(k * Math.PI / 2), t, tc); this.toRoom.gain.setTargetAtTime(Math.sin(k * Math.PI / 2), t, tc);
    // through a house's walls the street loses its highs far more than its lows (mass law: about 6 dB more loss per octave; an outside wall with windows
    // keeps out some 25 - 35 dB at 1 - 2 kHz but only 10 - 15 dB at 125 Hz): a low-pass closing to WALL.lp and the whole lowered by WALL.db (12 dB: about what is left at 125 Hz)
    const f = 22000 * Math.pow(WALL.lp / 22000, k);
    for (const w of this.wall) w.lp.frequency.setTargetAtTime(f, t, tc); this.streetLevel(tc);
  }
  get spaceNow(): number { return this.space; }
  /** The street's own sounds fall to `k` (0..1) of their level, gliding with time constant `tc` s (the town's silence event; 1 brings them back). */
  setStreetDuck(k: number, tc = 0.8): void { this.streetDuck = Math.min(1, Math.max(0, k)); this.streetLevel(tc); }
  get streetDuckNow(): number { return this.streetDuck; }
  private streetLevel(tc: number): void { const g = 10 ** ((WALL.db * this.space) / 20) * this.streetDuck, t = this.ctx.currentTime; for (const w of this.wall) w.g.gain.setTargetAtTime(g, t, tc); }

  /** The listener is the camera: call once per frame with its world position and its forward / up directions. */
  setListener(px: number, py: number, pz: number, fx: number, fy: number, fz: number, ux = 0, uy = 1, uz = 0): void {
    const l = this.ctx.listener;
    if (l.positionX) { l.positionX.value = px; l.positionY.value = py; l.positionZ.value = pz; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz; }
    else { l.setPosition(px, py, pz); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }

  dispose(): void { if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVis); void this.ctx.close(); }
}
