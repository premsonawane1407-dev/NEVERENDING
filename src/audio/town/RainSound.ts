/**
 * The rain's sound (stage 6 of the sound plan; the owner's brief: "rain intensifying during major encounters", "dripping water"; design and
 * references: docs/EXPANSION/STAGE5_SOUND.md, "Rain"). It follows the weather (`atmosphere/Weather.ts`: `rain`, how hard, and `wet`, how wet
 * the ground is), and what is heard depends on where you are:
 *  - outside, the street in the rain: three recorded beds, a drizzle, steady rain and a downpour, crossfaded by how hard it rains. A recording of
 *    light rain is not a quiet recording of heavy rain (fewer, separate drops against many running together), so each strength has its own
 *    recording, as Red Dead Redemption 2 and The Last of Us Part II layer their rain by intensity. The beds go through the street's path, so in a
 *    house they are heard through the walls (dark and lower) and the town's silence takes them away with everything else;
 *  - in a house, the rain on its roof just above you (a one-storey house: the roof is the ceiling's other side), the soft patter of light rain
 *    and the drumming of heavy rain from the room under it; and at a window, the rain on the pane, from where the window is;
 *  - by a house outside, its downspout pouring into a puddle at the corner nearest you, which keeps running a while after the rain eases
 *    (the gutters drain the roof);
 *  - your steps on a wet road splash a little (Footsteps.ts, `wet`).
 * Each bed is two voices of the same recording at different places in it, panned apart (two decorrelated takes make a wide, steady bed from one
 * mono file, the way the street's wind is made), each restarted at a random place before it ends with a long crossfade, so no loop is heard.
 * `RainMix` is the pure part (levels from the weather and the place, testable); `RainSound` plays it.
 */
import type { AudioEngine } from '../AudioEngine';
import type { SfxBank, SfxVoice } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';

/** the banks it plays (tools/assets/sfx.json) */
export const RAIN_BANKS = ['rain_light', 'rain_mid', 'rain_heavy', 'rain_roof', 'rain_roof_soft', 'rain_glass', 'downspout'] as const;
export type RainBed = (typeof RAIN_BANKS)[number];

export const RAIN = {
  /** each street bed's share by how hard it rains: rises from a to b, and (light, steady) gives way from c to d down to `rest` */
  street: { rain_light: { a: 0.02, b: 0.14, c: 0.45, d: 0.8, rest: 0.35 }, rain_mid: { a: 0.3, b: 0.55, c: 0.85, d: 1, rest: 0.6 }, rain_heavy: { a: 0.5, b: 1, c: 2, d: 3, rest: 1 } },
  /** each bed's level at its full share (dB): measured against your steps (tools/audio/rain-render.mjs) */
  db: { rain_light: -10, rain_mid: -4.5, rain_heavy: 0, rain_roof: -12.5, rain_roof_soft: -27, rain_glass: -13, downspout: 14 } as Record<RainBed, number>,
  /** the roof from inside: the soft patter up to `soft`, the drumming from `hard` */ roof: { soft: 0.5, hard: [0.35, 1] as const, lowpass: 3200 },
  /** the pane: heard within this many metres of a window, indoors */ glass: { near: 3, lowpass: 7000 },
  /** the downspout: within this many metres of a house; the gutter fills over `fill` s and drains over `drain` s */ downspout: { near: 14, fill: 25, drain: 90, ref: 2 },
  /** a bed's take: restart each voice before it ends, with this long a crossfade (s) */ xfade: 2.5,
};

const ramp = (x: number, a: number, b: number): number => Math.max(0, Math.min(1, (x - a) / (b - a)));
const s2 = (x: number): number => x * x * (3 - 2 * x);

/** How loud each bed should be (linear, 0 when silent) from how hard it rains (0..1), how far inside you are (0..1), the gutter's flow, and the nearest window (m). */
export function rainLevels(rain: number, indoor: number, flow: number, windowD: number): Record<RainBed, number> {
  const R = RAIN, DB = (d: number): number => 10 ** (d / 20), out = {} as Record<RainBed, number>;
  for (const [k, c] of Object.entries(R.street) as Array<[RainBed, { a: number; b: number; c: number; d: number; rest: number }]>) {
    const up = s2(ramp(rain, c.a, c.b)), down = 1 - (1 - c.rest) * s2(ramp(rain, c.c, c.d));
    out[k] = up * down * DB(R.db[k]);
  }
  const ins = s2(ramp(indoor, 0.2, 0.9));
  out.rain_roof_soft = ins * s2(ramp(rain, 0.02, 0.15)) * (1 - 0.6 * s2(ramp(rain, R.roof.soft, 1))) * DB(R.db.rain_roof_soft);
  out.rain_roof = ins * s2(ramp(rain, R.roof.hard[0], R.roof.hard[1])) * DB(R.db.rain_roof);
  out.rain_glass = ins * (windowD < R.glass.near ? 1 - windowD / R.glass.near : 0) * Math.sqrt(Math.max(0, rain)) * DB(R.db.rain_glass);
  out.downspout = Math.max(0, Math.min(1, flow)) * DB(R.db.downspout);
  return out;
}

/** The gutter: fills toward how hard it rains over `fill` s and drains over `drain` s. */
export function gutterFlow(flow: number, rain: number, dt: number): number {
  const k = rain > flow ? dt / RAIN.downspout.fill : dt / RAIN.downspout.drain; return flow + (rain - flow) * Math.min(1, k);
}

export interface RainPlace {
  /** how hard it rains, how wet the ground is (atmosphere/Weather) */ rain: number;
  /** 0 out in the street .. 1 in a room */ indoor: number;
  /** the listener */ x: number; y: number; z: number;
  /** the nearest window, if any near (its centre, and the way it faces out) */ window: { x: number; y: number; z: number; nx: number; nz: number; d: number } | null;
  /** the nearest walk-in house outside (its centre, radius), if any near */ house: { x: number; y: number; z: number; r: number } | null;
}

interface Bed { gain: GainNode; voices: Array<{ to: AudioNode; v: SfxVoice | null; next: number }>; level: number }

export class RainSound {
  private readonly beds = new Map<RainBed, Bed>(); private readonly rng: Rng; private started = false;
  /** the gutter's flow, 0..1 */ flow = 0;
  /** the levels last set (checks) */ levels: Record<RainBed, number> | null = null;
  private glassP: PannerNode | null = null; private spoutP: PannerNode | null = null;
  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxBank, seed = 4242) { this.rng = mulberry32(seed); }

  private build(): void {
    this.started = true; this.sfx.preload(...RAIN_BANKS);
    const ctx = this.engine.ctx, amb = this.engine.buses.ambience, street = this.engine.street;
    const panner = (ref: number): PannerNode => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1; return p; };
    this.glassP = panner(0.8); this.glassP.connect(amb.dry);
    this.spoutP = panner(RAIN.downspout.ref); this.spoutP.connect(street.dry); { const w = ctx.createGain(); w.gain.value = 0.25; this.spoutP.connect(w); w.connect(street.wet); }
    for (const name of RAIN_BANKS) {
      const gain = ctx.createGain(); gain.gain.value = 0; const voices: Bed['voices'] = [];
      if (name === 'rain_glass') { gain.connect(this.glassP); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = RAIN.glass.lowpass; lp.connect(gain); voices.push({ to: lp, v: null, next: 0 }); }
      else if (name === 'downspout') { gain.connect(this.spoutP); voices.push({ to: gain, v: null, next: 0 }); }
      else {
        // the street's beds through the street's path (walls, the silence); the roof's straight into the room, with a little of the room's reverb
        const roof = name === 'rain_roof' || name === 'rain_roof_soft', dest = roof ? amb : street, w = ctx.createGain(); w.gain.value = roof ? 0.12 : 0.2;
        let into: AudioNode = gain; if (roof) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = RAIN.roof.lowpass; gain.connect(lp); into = lp; }
        into.connect(dest.dry); into.connect(w); w.connect(dest.wet);
        for (const side of [-1, 1]) { const p = ctx.createStereoPanner(); p.pan.value = side * 0.6; p.connect(gain); voices.push({ to: p, v: null, next: 0 }); }
      }
      this.beds.set(name, { gain, voices, level: 0 });
    }
  }

  /** Once a frame. */
  frame(dt: number, p: RainPlace): void {
    if (!this.started) { if (p.rain <= 0.01) return; this.build(); }
    this.flow = gutterFlow(this.flow, p.rain, dt);
    const nearHouse = p.house && p.indoor < 0.5 ? Math.hypot(p.house.x - p.x, p.house.z - p.z) - p.house.r : Infinity;
    const L = (this.levels = rainLevels(p.rain, p.indoor, nearHouse < RAIN.downspout.near ? this.flow : 0, p.window?.d ?? Infinity));
    // the roof drums under the town's silence too: it is the street's quiet, so it goes with it
    const duck = this.engine.streetDuckNow, t = this.engine.now;
    if (p.window && this.glassP) { const w = p.window; this.glassP.positionX.value = w.x - w.nx * 0.15; this.glassP.positionY.value = w.y; this.glassP.positionZ.value = w.z - w.nz * 0.15; }
    if (p.house && this.spoutP) {                                                                // the corner of the house nearest you, a little round from straight toward you
      const h = p.house, a = Math.atan2(p.x - h.x, p.z - h.z) + 0.6; this.spoutP.positionX.value = h.x + Math.sin(a) * h.r * 0.8; this.spoutP.positionY.value = h.y + 0.1; this.spoutP.positionZ.value = h.z + Math.cos(a) * h.r * 0.8;
    }
    for (const [name, b] of this.beds) {
      const want = L[name] * (name === 'rain_roof' || name === 'rain_roof_soft' || name === 'rain_glass' ? duck : 1);
      if (Math.abs(want - b.level) > 1e-4) { b.level = want; b.gain.gain.setTargetAtTime(want, t, 0.6); }
      if (want <= 1e-4 && b.voices.every((v) => !v.v || v.v.end < t)) continue;
      for (const v of b.voices) if (t >= v.next - 0.5) this.take(name, v, Math.max(t + 0.02, v.next));
    }
  }

  /** a new take of the bed in this voice at `at`, from a random place in the recording, faded in as the last one fades out */
  private take(name: RainBed, v: Bed['voices'][number], at: number): void {
    const len = this.sfx.length(name, 0); if (!this.sfx.ready(name) || len <= 0) { void this.sfx.load(name); v.next = this.engine.now + 0.5; return; }
    const X = RAIN.xfade, skip = this.rng() * Math.max(0, len * 0.6), run = len - skip;
    const voice = this.sfx.play(name, v.to, at, { index: 0, skip, gain: 0 }); if (!voice) { v.next = this.engine.now + 0.5; return; }
    const g = voice.gain.gain; g.setValueAtTime(0, at); g.linearRampToValueAtTime(1, at + X); g.setValueAtTime(1, at + run - X); g.linearRampToValueAtTime(0, at + run);
    v.v = voice; v.next = at + run - X;
  }

  stop(): void { const t = this.engine.now; for (const b of this.beds.values()) { b.gain.gain.setTargetAtTime(0, t, 0.3); b.level = 0; } }
}
