/**
 * The street's sound bed, and the voices of the street lamps.
 *
 * Ambience: wind drifting in slow swells (two decorrelated left / right voices, gusting now and then), a very low room tone with a little air in it, the
 * mains hum of the wires, and a deep rumble that swells while the opening camera moves. Everything is looped noise or oscillators: no files.
 * LampVoices: one spatialised (HRTF) hum per street lamp, standing at the lamp's head, so the sound of a lamp coming on arrives from where you see it.
 * Both write to the ambience bus of the AudioEngine.
 */
import type { AudioHost } from './AudioEngine';
import { mulberry32, type Rng } from './rng';
import { SOUNDS, noiseBuffer } from './synth';

/**
 * Gain staging of the bed, measured (tools/menu/audio-measure.mjs prints each layer alone). Pink / brown noise is normalised to RMS 0.3, so each figure is the layer's
 * level relative to that. Targets, mono RMS before the bus: wind about -35 dB, room tone -36, mains hum -38, camera rumble -30, the whole street about -30.
 * The wind was -30 dB with gusts to 2.2 times; on 2026-12-27 the owner heard it as "windy background music" and asked for soft, low, mysterious
 * music instead, so it sits 5 dB lower with softer gusts and the music (Music.ts, MusicPlan.ts) now carries the background.
 */
const GUST_SCALE = 0.55;
const WIND_GAIN = 0.135, ROOM_GAIN = 0.08, AIR_GAIN = 0.004, HUM_GAIN = 0.04, RUMBLE_GAIN = 0.18;

export interface AmbienceLevels { /** everything, 0..1 */ presence: number; /** wind, 0..1 */ wind: number; /** mains hum of the wires, 0..1 */ hum: number; /** deep rumble, 0..1 */ rumble: number }

export class Ambience {
  private started = false; private out!: GainNode; private windG!: GainNode; private humG!: GainNode; private rumbleG!: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = []; private readonly windFilters: BiquadFilterNode[] = [];
  private gustIn = 7; private readonly rng: Rng;
  constructor(private readonly engine: AudioHost, rng: Rng = mulberry32(1234)) { this.rng = rng; }

  start(): void {
    if (this.started) return; this.started = true;
    const { ctx, buses } = this.engine, t = ctx.currentTime, keep = <T extends AudioScheduledSourceNode>(n: T): T => { this.sources.push(n); return n; };
    const out = (this.out = ctx.createGain()); out.gain.value = 0; const street = this.engine.street ?? buses.ambience; out.connect(street.dry);
    const send = ctx.createGain(); send.gain.value = 0.14; out.connect(send); send.connect(street.wet);
    const loop = (kind: 'white' | 'pink' | 'brown', at: number): AudioBufferSourceNode => { const s = keep(ctx.createBufferSource()); s.buffer = noiseBuffer(ctx, kind); s.loop = true; s.start(t, at); return s; };

    // wind: two decorrelated voices, left and right; slow swells of level and of tone
    this.windG = ctx.createGain(); this.windG.gain.value = 0; this.windG.connect(out);
    for (const side of [-1, 1]) {
      const src = loop('pink', side > 0 ? 1.7 : 0.3), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
      bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.6; lp.type = 'lowpass'; lp.frequency.value = 1700; g.gain.value = WIND_GAIN; pan.pan.value = side * 0.65;
      for (const [hz, depth] of [[0.071 + side * 0.006, 0.45], [0.113 - side * 0.009, 0.27]] as const) { const lfo = keep(ctx.createOscillator()), d = ctx.createGain(); lfo.frequency.value = hz; d.gain.value = depth * WIND_GAIN; lfo.connect(d); d.connect(g.gain); lfo.start(t); }
      const lf = keep(ctx.createOscillator()), ld = ctx.createGain(); lf.frequency.value = 0.043 + side * 0.004; ld.gain.value = 150; lf.connect(ld); ld.connect(bp.frequency); lf.start(t);
      src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.windG); this.windFilters.push(bp);
    }
    // room tone (always on) and a breath of air
    { const room = loop('brown', 2.2), lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = 'lowpass'; lp.frequency.value = 110; g.gain.value = ROOM_GAIN; room.connect(lp); lp.connect(g); g.connect(out); }
    { const air = loop('white', 0.9), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 5500; g.gain.value = AIR_GAIN; air.connect(hp); hp.connect(g); g.connect(out); }
    // mains hum of the wires: 120 Hz and its harmonics, each doubled and slightly detuned so it beats slowly
    this.humG = ctx.createGain(); this.humG.gain.value = 0; this.humG.connect(out);
    { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(this.humG);
      for (const [f, a] of [[120, 1], [240, 0.45], [360, 0.2], [480, 0.1]] as const) for (const det of [-0.2, 0.17]) { const o = keep(ctx.createOscillator()), g = ctx.createGain(); o.frequency.value = f + det * (f / 120); g.gain.value = a * 0.5 * HUM_GAIN; o.connect(g); g.connect(lp); o.start(t); } }
    // the rumble the camera brings with it
    { const src = loop('brown', 0.7), lp = ctx.createBiquadFilter(); this.rumbleG = ctx.createGain(); lp.type = 'lowpass'; lp.frequency.value = 70; lp.Q.value = 0.7; this.rumbleG.gain.value = 0; src.connect(lp); lp.connect(this.rumbleG); this.rumbleG.connect(out); }
  }

  /** Move any of the layers to a new level; they glide there (time constant `tc` seconds). */
  set(l: Partial<AmbienceLevels>, tc = 0.5, at?: number): void {
    if (!this.started) return; const t = at ?? this.engine.now;
    if (l.presence !== undefined) this.out.gain.setTargetAtTime(l.presence, t, tc);
    if (l.wind !== undefined) this.windG.gain.setTargetAtTime(l.wind, t, tc);
    if (l.hum !== undefined) this.humG.gain.setTargetAtTime(l.hum, t, tc);
    if (l.rumble !== undefined) this.rumbleG.gain.setTargetAtTime(l.rumble * RUMBLE_GAIN, t, tc);
  }

  /** True when something else (the street's wind model, src/details/wind.ts) decides when gusts happen and calls `gust`: the bed then does not time its own, so the wind you hear is the wind the curtain feels. */
  externalGusts = false;
  /** Per frame: now and then a gust leans on the wind (louder and brighter for a few seconds), unless the wind model is calling the gusts. */
  update(dt: number): void {
    if (!this.started || !this.engine.running || this.externalGusts) return; this.gustIn -= dt; if (this.gustIn > 0) return;
    this.gustIn = 9 + this.rng() * 12; this.gust(1.5 + this.rng() * 0.7);
  }
  /** A gust leans on the wind now: the level swells (asked 1.5 .. 2.2 times, played at GUST_SCALE of that: about 1.3 .. 1.7) over 2.4 s and settles over the next 4 s, the tone brightens and relaxes. */
  gust(k: number): void {
    if (!this.started || !this.engine.running) return; const t = this.engine.now; k = 1 + (k - 1) * GUST_SCALE;    // softer than asked: the wind stays air, not a sound of its own
    this.windG.gain.cancelScheduledValues(t); const cur = this.windG.gain.value; this.windG.gain.setValueAtTime(cur, t); this.windG.gain.linearRampToValueAtTime(cur * k, t + 2.4); this.windG.gain.linearRampToValueAtTime(cur, t + 6.5);
    for (const f of this.windFilters) { f.frequency.cancelScheduledValues(t); f.frequency.setTargetAtTime(560, t, 1.1); f.frequency.setTargetAtTime(380, t + 3.2, 1.8); }
  }

  stop(): void { for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } } this.sources.length = 0; this.started = false; }
}

// ------------------------------------------------------------------------------------------------ street lamps
interface LampVoice { panner: PannerNode; gain: GainNode; lp: BiquadFilterNode; osc: OscillatorNode[]; lit: boolean; struck: boolean }
/** One lamp's hum at its source (about -40 dB at 12 m once the distance is applied). */
const HUM_LEVEL = 0.02;

export class LampVoices {
  private readonly voices: LampVoice[] = [];
  /** Every ignition and flicker tick fired, as [lamp, lit]: diagnostics and tests. */
  readonly events: Array<[number, boolean]> = [];
  constructor(private readonly engine: AudioHost, private readonly rng: Rng = mulberry32(777)) {}
  get count(): number { return this.voices.length; }

  /** A lamp standing at (x, y, z) in world space. Returns its id. Dark until `setLit(id, true)`. `hrtf: false` (the far ones) is the cheap panner: a lamp 150 m away needs a direction, not a head model. */
  add(x: number, y: number, z: number, hrtf = true): number {
    const { ctx, buses } = this.engine;
    const panner = ctx.createPanner(); panner.panningModel = hrtf ? 'HRTF' : 'equalpower'; panner.distanceModel = 'inverse'; panner.refDistance = 10; panner.rolloffFactor = 0.5; panner.maxDistance = 220;   // gentler than nature, so lamps 50 and 120 m down the street can still be heard lighting
    panner.positionX.value = x; panner.positionY.value = y; panner.positionZ.value = z;
    const gain = ctx.createGain(), lp = ctx.createBiquadFilter(), saw = ctx.createOscillator(), sine = ctx.createOscillator(), sg = ctx.createGain();
    gain.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 200; saw.type = 'sawtooth'; saw.frequency.value = 120 + (this.rng() - 0.5) * 0.4; sine.frequency.value = 240.2 + (this.rng() - 0.5) * 0.6; sg.gain.value = 0.55;
    saw.connect(lp); sine.connect(sg); sg.connect(lp); lp.connect(gain); gain.connect(panner); const street = this.engine.street ?? buses.ambience; panner.connect(street.dry); const w = ctx.createGain(); w.gain.value = 0.18; panner.connect(w); w.connect(street.wet);
    saw.start(); sine.start(); this.voices.push({ panner, gain, lp, osc: [saw, sine], lit: false, struck: false }); return this.voices.length - 1;
  }

  /** The lamp comes on (true) or goes out (false), now or at the absolute audio time `at`. The first time it lights it strikes; after that each change is a tick of the ballast (`quiet`: change the hum without the strike or the tick, e.g. when an opening is skipped). Repeats are ignored. */
  setLit(id: number, lit: boolean, at?: number, quiet = false): void {
    const v = this.voices[id]; if (!v || v.lit === lit) return; v.lit = lit; this.events.push([id, lit]); const { ctx, buses } = this.engine, t = at ?? ctx.currentTime, out = { dry: v.panner, wet: (this.engine.street ?? buses.ambience).wet };
    if (this.engine.running && !quiet) { if (lit && !v.struck) SOUNDS.lampStrike(ctx, out, t + 0.002, { rng: this.rng }); else SOUNDS.lampTick(ctx, out, t + 0.002, { rng: this.rng, value: lit ? 1 : 0 }); }
    if (lit) v.struck = true;
    v.gain.gain.cancelScheduledValues(t); v.lp.frequency.cancelScheduledValues(t);
    if (lit) { v.gain.gain.setTargetAtTime(HUM_LEVEL, t, 0.35); v.lp.frequency.setTargetAtTime(650, t, 0.5); }
    else { v.gain.gain.setTargetAtTime(0, t, 0.012); v.lp.frequency.setTargetAtTime(220, t, 0.05); }
  }

  dispose(): void { for (const v of this.voices) { for (const o of v.osc) { try { o.stop(); } catch { /* stopped */ } } v.gain.disconnect(); v.panner.disconnect(); } this.voices.length = 0; }
}
