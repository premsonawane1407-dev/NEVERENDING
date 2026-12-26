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

/** The street while the pause card is open: it falls to `k` of its level (0.3 = about -10 dB: still there, but well back) quickly (`down` s) and comes back a little more slowly (`up` s) when the game resumes. Time constants, in seconds. */
export const PAUSE_STREET_DUCK = { k: 0.3, down: 0.12, up: 0.3 } as const;

/** Slider percent -> linear gain. Squared, so the lower half of a slider still has a useful range. */
export const toGain = (pct: number): number => { const p = Math.min(100, Math.max(0, pct)) / 100; return p * p; };

export interface Bus extends Out { readonly dry: GainNode; readonly wet: GainNode }
export type BusName = 'ui' | 'ambience' | 'music';
/** What the ambience and the lamp voices need from an audio engine: the live one (AudioEngine) or an offline one built for measuring (offline.ts). */
export interface AudioHost { readonly ctx: BaseAudioContext; readonly buses: Record<BusName, Out>; readonly now: number; readonly running: boolean }

export class AudioEngine implements AudioHost {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly buses: Record<BusName, Bus>;
  private readonly compressor: DynamicsCompressorNode; private readonly limiter: DynamicsCompressorNode; private readonly reverb: ConvolverNode; private readonly room: ConvolverNode;
  /** every bus's wet send meets here, then goes to the street's fog reverb or a room's, by where the listener is (setSpace) */
  private readonly wetIn: GainNode; private readonly toFog: GainNode; private readonly toRoom: GainNode; private space = 0;
  private levels: AudioSettings; private duck = 1; private readonly busDuck: Record<BusName, number> = { ui: 1, ambience: 1, music: 1 };
  private hidden = false; private wantRunning = true; private readonly onVis: () => void;

  constructor(levels: AudioSettings, ctx: AudioContext = new AudioContext({ latencyHint: 'interactive' })) {
    this.ctx = ctx; this.levels = { ...levels };
    this.master = ctx.createGain(); this.master.gain.value = toGain(levels.master);
    this.compressor = ctx.createDynamicsCompressor(); this.compressor.threshold.value = -12; this.compressor.knee.value = 12; this.compressor.ratio.value = 3.5; this.compressor.attack.value = 0.004; this.compressor.release.value = 0.22;
    // and a limiter last: nothing leaves above -2 dBFS whatever plays at once (the brief: "avoid excessive volume spikes and protect the player's hearing";
    // a true-peak ceiling of -1 to -2 dBTP is the loudness practice for games, Sony ASWG-R001 and EBU R 128)
    this.limiter = ctx.createDynamicsCompressor(); this.limiter.threshold.value = -2; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.001; this.limiter.release.value = 0.12;
    this.master.connect(this.compressor); this.compressor.connect(this.limiter); this.limiter.connect(ctx.destination);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = buildReverbIR(ctx); const ret = ctx.createGain(); ret.gain.value = 0.9; this.reverb.connect(ret); ret.connect(this.master);
    this.room = ctx.createConvolver(); this.room.buffer = buildRoomIR(ctx); const rret = ctx.createGain(); rret.gain.value = ROOM_RETURN; this.room.connect(rret); rret.connect(this.master);
    this.wetIn = ctx.createGain(); this.toFog = ctx.createGain(); this.toRoom = ctx.createGain(); this.toRoom.gain.value = 0;
    this.wetIn.connect(this.toFog); this.toFog.connect(this.reverb); this.wetIn.connect(this.toRoom); this.toRoom.connect(this.room);
    const bus = (level: number): Bus => { const dry = ctx.createGain(), wet = ctx.createGain(); dry.gain.value = wet.gain.value = toGain(level); dry.connect(this.master); wet.connect(this.wetIn); return { dry, wet }; };
    this.buses = { ui: bus(levels.ui), ambience: bus(levels.ambience), music: bus(levels.music ?? 70) };
    this.onVis = () => { this.hidden = document.hidden; void this.sync(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVis);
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
  }
  get spaceNow(): number { return this.space; }

  /** The listener is the camera: call once per frame with its world position and its forward / up directions. */
  setListener(px: number, py: number, pz: number, fx: number, fy: number, fz: number, ux = 0, uy = 1, uz = 0): void {
    const l = this.ctx.listener;
    if (l.positionX) { l.positionX.value = px; l.positionY.value = py; l.positionZ.value = pz; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz; }
    else { l.setPosition(px, py, pz); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }

  dispose(): void { if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVis); void this.ctx.close(); }
}
