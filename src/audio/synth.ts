/**
 * Every sound in the menu and the opening, built from Web Audio nodes (oscillators, filtered noise, envelopes): no audio files, nothing downloaded, nothing to
 * license. The functions take any BaseAudioContext, so the same code runs live and in an OfflineAudioContext, which is how the sounds are rendered to WAV and
 * measured (tools/menu/audio-measure.mjs, src/audio/analyze.ts).
 *
 * A sound is `(ctx, out, t, opts) => seconds`: it schedules itself at time `t` on `out` (a dry and a "wet" send; the wet one goes to the shared fog reverb)
 * and returns how long it stays audible. Every call varies a little (pitch +-4 %, spacing) so repeated clicks never sound machine-made; pass a seeded `rng`
 * for repeatable output.
 */
import { mulberry32, type Rng } from './rng';

/** Where a sound sends its signal: straight out, and into the reverb. */
export interface Out { dry: AudioNode; wet: AudioNode }
export interface SoundOpts { rng: Rng; /** 0..1, for sounds that depend on a value (a slider position, a letter's place in the title) */ value?: number; /** linear level multiplier */ gain?: number }
export type Sound = (ctx: BaseAudioContext, out: Out, t: number, o: SoundOpts) => number;

const SILENT = 0.0001;

// ------------------------------------------------------------------------------------------------ noise and reverb
const noiseCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
export type NoiseKind = 'white' | 'pink' | 'brown';
/** 4 s of mono noise, the same on every machine (seeded), normalised to a steady loudness so the three colours can be swapped without re-balancing. It loops without a click. */
export function noiseBuffer(ctx: BaseAudioContext, kind: NoiseKind): AudioBuffer {
  let m = noiseCache.get(ctx); if (!m) { m = new Map(); noiseCache.set(ctx, m); }
  const hit = m.get(kind); if (hit) return hit;
  const n = Math.floor(ctx.sampleRate * 4), xf = Math.floor(ctx.sampleRate * 0.1), raw = new Float32Array(n + xf), r = mulberry32(kind === 'white' ? 11 : kind === 'pink' ? 23 : 37);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = r() * 2 - 1;
    if (kind === 'white') raw[i] = w;
    else if (kind === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; }
    else { last = (last + 0.02 * w) / 1.02; raw[i] = last; }
  }
  let mean = 0; for (let i = 0; i < raw.length; i++) mean += raw[i]!; mean /= raw.length; let e = 0; for (let i = 0; i < raw.length; i++) { raw[i] = raw[i]! - mean; e += raw[i]! * raw[i]!; }
  const k = 0.3 / Math.sqrt(e / raw.length), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  // seamless loop: the first 0.1 s is an equal-power blend of itself and the 0.1 s that follows the end, so the last sample runs straight into the first
  for (let i = 0; i < n; i++) { const th = i < xf ? (i / xf) * (Math.PI / 2) : Math.PI / 2; d[i] = k * (i < xf ? raw[i]! * Math.sin(th) + raw[n + i]! * Math.cos(th) : raw[i]!); }
  m.set(kind, buf); return buf;
}

/** A dark, wet-fog room tail: stereo, 2.6 s, an early-reflection cluster, then noise that fades and loses its highs as it goes. */
export function buildReverbIR(ctx: BaseAudioContext, seconds = 2.6, seed = 91): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), pre = Math.floor(sr * 0.016), buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), r = mulberry32(seed + c * 7); let lp = 0;
    for (let i = pre; i < n; i++) { const t = (i - pre) / sr, env = Math.exp(-3.14 * t), a = 0.5 * Math.exp(-t / 0.7) + 0.07; lp += a * ((r() * 2 - 1) * env - lp); d[i] = lp * (t < 0.03 ? t / 0.03 : 1); }
    for (let k = 0; k < 9; k++) { const at = pre + Math.floor(sr * (0.006 + r() * 0.07)); d[at] = (d[at] ?? 0) + (r() < 0.5 ? -1 : 1) * (0.5 - k * 0.04); }
  }
  return buf;
}

/**
 * A small furnished room's tail: stereo, decaying 60 dB in `rt60` s (0.55 s: measured living rooms and bedrooms are 0.4 to 0.6 s furnished, longer
 * bare; Diaz and Pedrero, "The reverberation time of furnished rooms in dwellings", Applied Acoustics 66, 2005), the first reflections dense and early
 * (walls a metre or two away: 3 to 12 ms), the highs damped faster than the lows (soft furnishings, plaster).
 */
export function buildRoomIR(ctx: BaseAudioContext, rt60 = 0.55, seed = 57): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sr * rt60 * 1.3), buf = ctx.createBuffer(2, n, sr), k = 6.91 / rt60;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), r = mulberry32(seed + c * 13); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, a = 0.62 * Math.exp(-t / 0.12) + 0.12; lp += a * ((r() * 2 - 1) * Math.exp(-k * t) - lp); d[i] = 0.7 * lp * (t < 0.004 ? t / 0.004 : 1); }
    for (let j = 0; j < 14; j++) { const at = Math.floor(sr * (0.003 + r() * 0.012 + j * 0.0016)); if (at < n) d[at] = (d[at] ?? 0) + (r() < 0.5 ? -1 : 1) * (0.45 - j * 0.025); }
  }
  return buf;
}

// ------------------------------------------------------------------------------------------------ primitives
function env(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain(); g.gain.setValueAtTime(SILENT, t); g.gain.linearRampToValueAtTime(Math.max(SILENT * 2, peak), t + attack); g.gain.exponentialRampToValueAtTime(SILENT, t + attack + decay); return g;
}
function route(ctx: BaseAudioContext, from: AudioNode, out: Out, wet = 0, pan = 0): void {
  let tail = from; if (pan !== 0) { const p = ctx.createStereoPanner(); p.pan.value = pan; from.connect(p); tail = p; }
  tail.connect(out.dry); if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; tail.connect(w); w.connect(out.wet); }
}
export interface HitParams { kind?: NoiseKind; type: BiquadFilterType; f: number; f1?: number; sweep?: number; q?: number; peak: number; attack?: number; decay: number; wet?: number; pan?: number }
/** A burst of filtered noise with its own envelope (clicks, scrapes, wind, breath). */
export function hit(ctx: BaseAudioContext, out: Out, t: number, p: HitParams, rng: Rng): number {
  const buf = noiseBuffer(ctx, p.kind ?? 'white'), src = ctx.createBufferSource(); src.buffer = buf; const attack = p.attack ?? 0.001, life = attack + p.decay;
  const f = ctx.createBiquadFilter(); f.type = p.type; f.frequency.setValueAtTime(p.f, t); if (p.f1) f.frequency.exponentialRampToValueAtTime(p.f1, t + (p.sweep ?? life)); f.Q.value = p.q ?? 1;
  const g = env(ctx, t, p.peak, attack, p.decay); src.connect(f); f.connect(g); route(ctx, g, out, p.wet, p.pan);
  src.start(t, rng() * Math.max(0, buf.duration - life - 0.1)); src.stop(t + life + 0.04); return life;
}
export interface ToneParams { type?: OscillatorType; f: number; f1?: number; glide?: number; peak: number; attack?: number; decay: number; wet?: number; pan?: number }
/** An oscillator with a pitch glide and its own envelope (thumps, pings, sub booms). */
export function tone(ctx: BaseAudioContext, out: Out, t: number, p: ToneParams): number {
  const o = ctx.createOscillator(); o.type = p.type ?? 'sine'; const attack = p.attack ?? 0.001, life = attack + p.decay;
  o.frequency.setValueAtTime(p.f, t); if (p.f1) o.frequency.exponentialRampToValueAtTime(p.f1, t + (p.glide ?? life));
  const g = env(ctx, t, p.peak, attack, p.decay); o.connect(g); route(ctx, g, out, p.wet, p.pan); o.start(t); o.stop(t + life + 0.04); return life;
}
export interface PingParams { f: number; q: number; peak: number; wet?: number; pan?: number }
const impulses = new WeakMap<BaseAudioContext, AudioBuffer>();
/**
 * A tick the way a mechanism makes it: one impulse into a resonator, which rings at its own pitch and dies away by itself (about q / (pi * f) seconds per e-fold).
 * Unlike a burst of noise it is exactly as strong every time, which is what keeps a row of identical clicks even; the noise bursts around it supply the texture.
 * `peak` is the height of the first ring.
 */
export function ping(ctx: BaseAudioContext, out: Out, t: number, p: PingParams): number {
  let buf = impulses.get(ctx); if (!buf) { buf = ctx.createBuffer(1, 32, ctx.sampleRate); buf.getChannelData(0)[0] = 1; impulses.set(ctx, buf); }
  const src = ctx.createBufferSource(); src.buffer = buf; const g = ctx.createGain(); g.gain.value = (p.peak * p.q * ctx.sampleRate) / (2 * Math.PI * p.f);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = p.f; f.Q.value = p.q; src.connect(g); g.connect(f); route(ctx, f, out, p.wet, p.pan); src.start(t); return (8 * p.q) / (Math.PI * p.f);
}
const vary = (rng: Rng, spread = 0.08): number => 1 + (rng() - 0.5) * spread;

// ------------------------------------------------------------------------------------------------ the sounds
export const SOUND_NAMES = ['hover', 'select', 'back', 'toggleOn', 'toggleOff', 'detent', 'open', 'close', 'denied', 'confirm', 'letterTick', 'lampTick', 'lampStrike', 'riser', 'boom', 'breath', 'torchClick', 'cloth', 'farCar', 'farThud', 'farClank', 'farChime'] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

/**
 * How loud each sound is, in one place: a multiplier on the whole recipe, set from measurements (tools/menu/audio-measure.mjs prints each sound's peak and its
 * A-weighted loudness). Small ones (a hover, a slider notch, a letter) are quiet on purpose, the ones that mean something (a choice, the boom) are the loudest.
 * A noise burst through a narrow filter keeps only a sliver of the noise's energy, so inside the recipes the clicks are written large and these trims bring the lot down.
 */
export const TRIM: Record<SoundName, number> = {
  hover: 0.16, select: 0.8, back: 0.6, toggleOn: 0.5, toggleOff: 0.5, detent: 0.1, open: 0.75, close: 0.6, denied: 0.6, confirm: 0.55,
  letterTick: 0.09, lampTick: 0.5, lampStrike: 0.4, riser: 0.45, boom: 0.7, breath: 1.8, torchClick: 0.5, cloth: 0.5, farCar: 0.25, farThud: 0.2, farClank: 0.25, farChime: 0.22,
};
/** When, inside `torchClick`, the contacts meet (the light comes on) and the two loose-contact ticks fall (s after the press). NEW GAME's flicker is timed to the same moments: see `CONTACT` and `FLICKER` in menu/NewGameSequence (a test keeps them equal). */
export const TORCH_CLICK_AT = { contact: 0.034, ticks: [0.09, 0.2] } as const;
const lvl = (o: SoundOpts, name: SoundName): number => (o.gain ?? 1) * TRIM[name];

const rocker = (up: boolean): Sound => (ctx, out, t, o) => {
  const k = vary(o.rng, 0.05) * (up ? 1.12 : 0.9), gap = up ? 0.034 : 0.046, g = lvl(o, up ? 'toggleOn' : 'toggleOff');
  ping(ctx, out, t, { f: 3000 * k, q: 22, peak: 0.55 * g });                                                                                  // stage one: the light first click
  ping(ctx, out, t, { f: 4700 * k, q: 28, peak: 0.25 * g });
  hit(ctx, out, t, { type: 'bandpass', f: 3000 * k, q: 4, peak: 1.0 * g, attack: 0.0006, decay: 0.009 }, o.rng);
  tone(ctx, out, t, { f: 1900 * k, peak: 0.04 * g, attack: 0.001, decay: 0.02 });
  ping(ctx, out, t + gap, { f: 1500 * k, q: 14, peak: 0.5 * g }); ping(ctx, out, t + gap, { f: 2600 * k, q: 20, peak: 0.3 * g });                  // stage two: the heavy clack
  hit(ctx, out, t + gap, { type: 'bandpass', f: 1500 * k, q: 2.5, peak: 2.6 * g, attack: 0.0008, decay: 0.024 }, o.rng);
  tone(ctx, out, t + gap, { f: 250 * k, f1: 170 * k, glide: 0.04, peak: 0.26 * g, attack: 0.001, decay: 0.07 });
  return gap + 0.1;
};
/** One knock on wood: the body of the wood (a short, damped resonance), the low thump under it, and the click of the knuckle. */
const knock = (ctx: BaseAudioContext, out: Out, at: number, k: number, g: number, rng: Rng): void => {
  tone(ctx, out, at, { f: 165 * k, f1: 120 * k, glide: 0.06, peak: 0.5 * g, attack: 0.002, decay: 0.1, wet: 0.08 });
  tone(ctx, out, at, { f: 430 * k, f1: 330 * k, glide: 0.05, peak: 0.34 * g, attack: 0.001, decay: 0.05, wet: 0.05 });
  hit(ctx, out, at, { type: 'lowpass', f: 480, q: 0.7, peak: 3.0 * g, attack: 0.001, decay: 0.035 }, rng);
  hit(ctx, out, at, { type: 'bandpass', f: 1800 * k, q: 2, peak: 2.4 * g, attack: 0.0005, decay: 0.007 }, rng);
};

export const SOUNDS: Record<SoundName, Sound> = {
  /**
   * The player's clothes moving: a sleeve and a jacket sliding as an arm lifts. Soft filtered noise, no tone: a brush that rises and falls over a quarter of a second, a duller body under it,
   * a second smaller brush after it and a few tiny fibre ticks. `value` is how much cloth moves, 0..1 (default 0.6).
   */
  cloth: (ctx, out, t, o) => {
    const amt = 0.25 + 0.75 * (o.value ?? 0.6), k = vary(o.rng, 0.2), g = lvl(o, 'cloth') * amt;
    hit(ctx, out, t, { kind: 'pink', type: 'bandpass', f: 650 * k, f1: 2200 * k, sweep: 0.2, q: 0.8, peak: 0.34 * g, attack: 0.07, decay: 0.22 }, o.rng);                       // the brush
    hit(ctx, out, t + 0.01, { kind: 'brown', type: 'lowpass', f: 520, q: 0.5, peak: 0.3 * g, attack: 0.05, decay: 0.3 }, o.rng);                                              // the weight of it
    hit(ctx, out, t + 0.16 + 0.04 * o.rng(), { kind: 'pink', type: 'bandpass', f: 1500 * k, f1: 900 * k, sweep: 0.14, q: 1, peak: 0.2 * g, attack: 0.04, decay: 0.17 }, o.rng);   // it settles
    for (let i = 0; i < 3; i++) hit(ctx, out, t + 0.05 + 0.25 * o.rng(), { kind: 'white', type: 'highpass', f: 5200, q: 0.7, peak: 0.07 * g, attack: 0.001, decay: 0.008 }, o.rng);   // fibres
    return 0.7;
  },
  /** Far away: a car going by on another street, a swell of low road noise with a little hiss on top that comes up and goes again over 6 s. */
  farCar: (ctx, out, t, o) => {
    const g = lvl(o, 'farCar'), k = vary(o.rng, 0.2);
    hit(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 330 * k, f1: 190 * k, sweep: 6, q: 0.6, peak: 0.55 * g, attack: 2.6, decay: 3.6, wet: 0.25 }, o.rng);
    hit(ctx, out, t + 0.2, { kind: 'pink', type: 'bandpass', f: 1700 * k, f1: 1000 * k, sweep: 5.5, q: 0.7, peak: 0.06 * g, attack: 2.3, decay: 3.4, wet: 0.25 }, o.rng);
    return 6.4;
  },
  /** Far away: a door or a car boot shut hard, heard through the air: a dull thud with the room's boom and a short wooden knock, and a long way of reverb behind it. */
  farThud: (ctx, out, t, o) => {
    const g = lvl(o, 'farThud'), k = vary(o.rng, 0.16);
    tone(ctx, out, t, { f: 82 * k, f1: 46 * k, glide: 0.16, peak: 0.55 * g, attack: 0.004, decay: 0.24, wet: 0.5 });
    hit(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 190, q: 0.7, peak: 0.9 * g, attack: 0.003, decay: 0.14, wet: 0.5 }, o.rng);
    hit(ctx, out, t + 0.002, { kind: 'pink', type: 'bandpass', f: 430 * k, q: 3, peak: 0.12 * g, attack: 0.001, decay: 0.05, wet: 0.5 }, o.rng);
    return 0.9;
  },
  /** Far away: a metal gate or a swing chain, two knocks of loose metal that ring a little and die. */
  farClank: (ctx, out, t, o) => {
    const g = lvl(o, 'farClank'), k = vary(o.rng, 0.12), gap = 0.28 + 0.12 * o.rng();
    [0, gap].forEach((at, i) => {
      for (const [f, q, p] of [[430, 50, 0.26], [980, 60, 0.16], [1490, 70, 0.09]] as const) ping(ctx, out, t + at, { f: f * k * (i ? 0.96 : 1), q, peak: p * g * (i ? 0.7 : 1), wet: 0.4 });
      hit(ctx, out, t + at, { kind: 'pink', type: 'bandpass', f: 2200 * k, q: 2, peak: 0.1 * g * (i ? 0.7 : 1), attack: 0.001, decay: 0.02, wet: 0.4 }, o.rng);
    });
    return 1.8;
  },
  /** Far away: a wind chime on someone's porch, four or five soft notes in no order, ringing out. */
  farChime: (ctx, out, t, o) => {
    const g = lvl(o, 'farChime'), notes = [1318.5, 1568, 1760, 2093, 2349.3], n = 4 + Math.floor(o.rng() * 2); let at = 0;
    for (let i = 0; i < n; i++) {
      const f = notes[Math.floor(o.rng() * notes.length)]! * vary(o.rng, 0.01), p = (0.5 + 0.5 * o.rng()) * g;
      tone(ctx, out, t + at, { f, peak: 0.2 * p, attack: 0.003, decay: 1.7, wet: 0.5 }); tone(ctx, out, t + at, { f: f * 2.76, peak: 0.04 * p, attack: 0.002, decay: 0.55, wet: 0.5 });
      at += 0.32 + 0.8 * o.rng();
    }
    return at + 1.8;
  },
  /**
   * A hand torch's tail-cap switch: the rubber button goes down with a dull thock, 34 ms later the metal contacts meet with a short hard click and a faint ring of the spring, and then, as
   * the beam catches and flickers, two small ticks of the contact bouncing. Close and dry: it is in the player's own hand.
   */
  torchClick: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.05), g = lvl(o, 'torchClick'), c = TORCH_CLICK_AT.contact;
    tone(ctx, out, t, { f: 210 * k, f1: 120 * k, glide: 0.035, peak: 0.34 * g, attack: 0.001, decay: 0.07, wet: 0.04 });                                          // the button goes down
    hit(ctx, out, t, { type: 'lowpass', f: 700 * k, q: 0.7, peak: 1.3 * g, attack: 0.001, decay: 0.03 }, o.rng);
    hit(ctx, out, t + 0.004, { type: 'bandpass', f: 1500 * k, q: 1.6, peak: 0.5 * g, attack: 0.001, decay: 0.014 }, o.rng);                                       // plastic on plastic
    ping(ctx, out, t + c, { f: 2600 * k, q: 18, peak: 0.62 * g }); ping(ctx, out, t + c, { f: 4100 * k, q: 24, peak: 0.3 * g });                                   // the contacts meet
    hit(ctx, out, t + c, { type: 'bandpass', f: 3200 * k, q: 3, peak: 2.3 * g, attack: 0.0006, decay: 0.009 }, o.rng);
    hit(ctx, out, t + c, { type: 'bandpass', f: 1700 * k, q: 2.2, peak: 1.5 * g, attack: 0.0008, decay: 0.02 }, o.rng);
    tone(ctx, out, t + c, { f: 1250 * k, peak: 0.05 * g, attack: 0.001, decay: 0.05 });                                                                            // the spring rings
    TORCH_CLICK_AT.ticks.forEach((at, i) => { const kk = k * (i ? 0.86 : 1); ping(ctx, out, t + at, { f: 3300 * kk, q: 20, peak: (i ? 0.16 : 0.24) * g }); hit(ctx, out, t + at, { type: 'bandpass', f: 2400 * kk, q: 3, peak: (i ? 0.45 : 0.7) * g, attack: 0.0006, decay: 0.006 }, o.rng); });   // the bouncing contact
    return 0.35;
  },
  /** a tiny relay contact: the pointer touches an item */
  hover: (ctx, out, t, o) => {
    const k = vary(o.rng), g = lvl(o, 'hover');
    ping(ctx, out, t, { f: 3400 * k, q: 24, peak: 0.6 * g }); ping(ctx, out, t, { f: 5300 * k, q: 30, peak: 0.18 * g });
    hit(ctx, out, t, { type: 'bandpass', f: 3400 * k, q: 5, peak: 0.6 * g, attack: 0.0008, decay: 0.02 }, o.rng);
    tone(ctx, out, t, { f: 1650 * k, peak: 0.07 * g, attack: 0.002, decay: 0.05 });
    tone(ctx, out, t, { type: 'triangle', f: 420 * k, f1: 360 * k, glide: 0.03, peak: 0.03 * g, attack: 0.002, decay: 0.035 });
    return 0.07;
  },
  /** a tape-deck key bottoming out, then its spring shivering: choosing an item */
  select: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.06), g = lvl(o, 'select');
    tone(ctx, out, t, { f: 138 * k, f1: 60 * k, glide: 0.075, peak: 0.36 * g, attack: 0.002, decay: 0.17, wet: 0.12 });
    hit(ctx, out, t, { type: 'lowpass', f: 560 * k, q: 0.7, peak: 0.9 * g, attack: 0.001, decay: 0.055 }, o.rng);
    ping(ctx, out, t, { f: 2700 * k, q: 12, peak: 0.55 * g }); ping(ctx, out, t, { f: 1700 * k, q: 10, peak: 0.35 * g });
    hit(ctx, out, t, { type: 'bandpass', f: 2700 * k, q: 2.5, peak: 3.0 * g, attack: 0.0008, decay: 0.014 }, o.rng);
    let at = t + 0.016, amp = 2.2 * g; for (let i = 0; i < 7; i++) { hit(ctx, out, at, { type: 'bandpass', f: 2300 * k * (1 + o.rng() * 0.3), q: 14, peak: amp, attack: 0.0005, decay: 0.03, wet: 0.2 }, o.rng); at += 0.008 + o.rng() * 0.014; amp *= 0.7; }
    return 0.26;
  },
  /** a soft thud and an exhale: going back */
  back: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.06), g = lvl(o, 'back');
    tone(ctx, out, t, { f: 100 * k, f1: 55 * k, glide: 0.1, peak: 0.5 * g, attack: 0.003, decay: 0.15, wet: 0.1 });
    hit(ctx, out, t, { type: 'bandpass', f: 1900 * k, q: 3, peak: 1.2 * g, attack: 0.0006, decay: 0.012 }, o.rng);
    hit(ctx, out, t + 0.012, { kind: 'pink', type: 'bandpass', f: 1500 * k, f1: 420 * k, sweep: 0.3, q: 1.1, peak: 0.9 * g, attack: 0.05, decay: 0.24, wet: 0.3 }, o.rng);
    return 0.34;
  },
  /** a rocker switch thrown up: light click, then the heavy clack */
  toggleOn: rocker(true),
  /** and thrown down: lower, slower */
  toggleOff: rocker(false),
  /** one notch of a slider; the pitch climbs with the value (0..1) */
  detent: (ctx, out, t, o) => {
    const v = Math.max(0, Math.min(1, o.value ?? 0.5)), k = vary(o.rng, 0.04), g = lvl(o, 'detent');
    ping(ctx, out, t, { f: (1900 + v * 2600) * k, q: 20, peak: 0.75 * g }); ping(ctx, out, t, { f: (3600 + v * 2400) * k, q: 26, peak: 0.3 * g });
    hit(ctx, out, t, { type: 'bandpass', f: (1400 + v * 2600) * k, q: 6, peak: 0.6 * g, attack: 0.0006, decay: 0.008 }, o.rng);
    tone(ctx, out, t, { f: (520 + v * 1100) * k, peak: 0.06 * g, attack: 0.001, decay: 0.03 });
    return 0.05;
  },
  /** a section opens: air moves through the fog and something heavy settles */
  open: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.05), g = lvl(o, 'open');
    tone(ctx, out, t, { f: 60 * k, f1: 42 * k, glide: 0.3, peak: 0.45 * g, attack: 0.004, decay: 0.4, wet: 0.35 });
    hit(ctx, out, t, { kind: 'pink', type: 'bandpass', f: 260 * k, f1: 1500 * k, sweep: 0.42, q: 0.9, peak: 1.1 * g, attack: 0.13, decay: 0.3, wet: 0.55 }, o.rng);
    hit(ctx, out, t + 0.36, { type: 'highpass', f: 5200, q: 0.7, peak: 0.3 * g, attack: 0.001, decay: 0.012 }, o.rng);
    return 0.75;
  },
  /** a section closes: the air is drawn back, then it lands */
  close: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.05), g = lvl(o, 'close');
    hit(ctx, out, t, { kind: 'pink', type: 'bandpass', f: 1500 * k, f1: 240 * k, sweep: 0.3, q: 0.9, peak: 0.95 * g, attack: 0.04, decay: 0.26, wet: 0.5 }, o.rng);
    tone(ctx, out, t + 0.2, { f: 74 * k, f1: 46 * k, glide: 0.2, peak: 0.42 * g, attack: 0.003, decay: 0.3, wet: 0.3 });
    hit(ctx, out, t + 0.2, { type: 'lowpass', f: 700, q: 0.7, peak: 1.2 * g, attack: 0.002, decay: 0.05 }, o.rng);
    return 0.6;
  },
  /** two low knocks on wood: nothing there */
  denied: (ctx, out, t, o) => { const k = vary(o.rng, 0.05), g = lvl(o, 'denied'); knock(ctx, out, t, k, g, o.rng); knock(ctx, out, t + 0.135, k * 0.87, g * 0.9, o.rng); return 0.3; },
  /** NEW GAME: the key, and under it a low swell that carries into the hand-over */
  confirm: (ctx, out, t, o) => {
    const g = lvl(o, 'confirm'); SOUNDS.select(ctx, out, t, { ...o, gain: (o.gain ?? 1) * 1.05 });
    tone(ctx, out, t + 0.02, { f: 55, f1: 86, glide: 0.9, peak: 0.3 * g, attack: 0.25, decay: 0.7, wet: 0.5 });
    hit(ctx, out, t + 0.02, { kind: 'pink', type: 'bandpass', f: 180, f1: 900, sweep: 0.9, q: 1.2, peak: 0.7 * g, attack: 0.4, decay: 0.5, wet: 0.6 }, o.rng);
    return 1.3;
  },
  /** one letter of the title catching, like a neon tube; `value` = its place in the title, 0..1 */
  letterTick: (ctx, out, t, o) => {
    const v = Math.max(0, Math.min(1, o.value ?? 0)), k = vary(o.rng, 0.1), g = lvl(o, 'letterTick');
    ping(ctx, out, t, { f: (2600 + v * 1400) * k, q: 22, peak: 0.8 * g }); ping(ctx, out, t, { f: (4200 + v * 1800) * k, q: 26, peak: 0.35 * g });
    hit(ctx, out, t, { type: 'bandpass', f: (2300 + v * 1400) * k, q: 7, peak: 0.8 * g, attack: 0.0006, decay: 0.01 }, o.rng);
    tone(ctx, out, t, { f: (900 + v * 500) * k, peak: 0.025 * g, attack: 0.001, decay: 0.03 });
    return 0.05;
  },
  /** the tick of a lamp's ballast flickering on (value 1) or out (0) */
  lampTick: (ctx, out, t, o) => {
    const on = (o.value ?? 1) > 0.5, k = vary(o.rng, 0.12), g = lvl(o, 'lampTick');
    hit(ctx, out, t, { type: 'highpass', f: 1900 * k, q: 0.7, peak: (on ? 0.5 : 0.3) * g, attack: 0.0004, decay: 0.005 }, o.rng);
    ping(ctx, out, t, { f: (on ? 4300 : 3300) * k, q: 24, peak: 0.55 * g });
    tone(ctx, out, t, { f: (on ? 2900 : 2300) * k, peak: 0.05 * g, attack: 0.0008, decay: 0.03 });
    return 0.05;
  },
  /** a street lamp catching for the first time: the relay thunks, the arc crackles */
  lampStrike: (ctx, out, t, o) => {
    const k = vary(o.rng, 0.1), g = lvl(o, 'lampStrike');
    tone(ctx, out, t, { f: 92 * k, f1: 58 * k, glide: 0.09, peak: 0.28 * g, attack: 0.002, decay: 0.16, wet: 0.2 });
    hit(ctx, out, t, { type: 'bandpass', f: 1500 * k, q: 2, peak: 1.4 * g, attack: 0.0006, decay: 0.012 }, o.rng);
    SOUNDS.lampTick(ctx, out, t, { rng: o.rng, value: 1, gain: (o.gain ?? 1) * 1.4 });
    let at = t + 0.01; for (let i = 0; i < 12; i++) { at += 0.004 + o.rng() * 0.017; hit(ctx, out, at, { type: 'bandpass', f: (2800 + o.rng() * 3200) * k, q: 3, peak: (0.35 + o.rng() * 0.55) * g * (1 - i / 16), attack: 0.0003, decay: 0.004 + o.rng() * 0.01 }, o.rng); }
    return 0.45;
  },
  /** the tension before the title: a filtered rush and a sub tone climbing together; `value` = seconds */
  riser: (ctx, out, t, o) => {
    const g = lvl(o, 'riser'), dur = o.value && o.value > 0.5 ? o.value : 3.6;
    hit(ctx, out, t, { kind: 'pink', type: 'bandpass', f: 180, f1: 1900, sweep: dur, q: 2.2, peak: 0.8 * g, attack: dur * 0.9, decay: dur * 0.1, wet: 0.45 }, o.rng);
    hit(ctx, out, t, { type: 'bandpass', f: 2500, f1: 6500, sweep: dur, q: 1.5, peak: 0.5 * g, attack: dur * 0.95, decay: dur * 0.05, wet: 0.4 }, o.rng);
    tone(ctx, out, t, { f: 55, f1: 110, glide: dur, peak: 0.2 * g, attack: dur * 0.92, decay: dur * 0.08, wet: 0.35 });
    return dur;
  },
  /** the title lands: a deep boom with a metallic shimmer in the fog; the sub is felt on headphones, the body and the shimmer are what small speakers carry */
  boom: (ctx, out, t, o) => {
    const g = lvl(o, 'boom');
    tone(ctx, out, t, { f: 48, f1: 30, glide: 1.4, peak: 0.62 * g, attack: 0.008, decay: 2.3, wet: 0.5 });
    hit(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 170, q: 0.7, peak: 0.45 * g, attack: 0.004, decay: 1.0, wet: 0.6 }, o.rng);
    hit(ctx, out, t, { type: 'bandpass', f: 380, f1: 150, sweep: 0.6, q: 0.8, peak: 1.0 * g, attack: 0.004, decay: 0.55, wet: 0.5 }, o.rng);
    const partials = [1, 1.51, 2.04, 2.76, 3.4]; partials.forEach((p, i) => tone(ctx, out, t + 0.01 * i, { f: 220 * p, peak: 0.1 * g, attack: 0.01, decay: 2.8 - i * 0.3, wet: 0.9 }));
    return 3.4;
  },
/** the first human sound: one slow breath in, one out (dry, close, very quiet) */
  breath: (ctx, out, t, o) => {
    const g = lvl(o, 'breath');
    hit(ctx, out, t, { kind: 'pink', type: 'bandpass', f: 1100, f1: 1500, sweep: 0.9, q: 0.9, peak: 0.13 * g, attack: 0.85, decay: 0.2 }, o.rng);
    hit(ctx, out, t + 1.18, { kind: 'pink', type: 'bandpass', f: 800, f1: 520, sweep: 1.3, q: 0.8, peak: 0.15 * g, attack: 0.08, decay: 1.2 }, o.rng);
    return 2.6;
  },
};
