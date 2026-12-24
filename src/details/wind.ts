/**
 * The street's wind as one number that everything reads: the curtain in the lit window, the photograph in the mailbox, and (through `Ambience.gust`) the sound of the wind itself. One model
 * means the wind you hear swelling is the wind that lifts the curtain: a gust starts, the sound rises over 2.4 s, the curtain lifts with it, and both settle over the next 4 s.
 *
 * Pure and deterministic (a seeded generator, no clock): advance it with `update(dt)`. A gust every 9 - 21 s; between gusts a slow breeze that never quite stops, so the curtain is never frozen.
 */
import { mulberry32, type Rng } from '../audio/rng';

/** Shape of a gust, in seconds: it rises over `rise`, falls over `fall` (6.5 s in all, as the wind's own swell in Ambience), and the next one starts `minGap` - `maxGap` after the last started. */
export const GUST = { rise: 2.4, fall: 4.1, minGap: 9, maxGap: 21 } as const;
/** The breeze between gusts, 0.01 .. 0.27. */
export function breezeAt(t: number): number { return 0.14 + 0.08 * Math.sin((2 * Math.PI * t) / 11) + 0.05 * Math.sin((2 * Math.PI * t) / 4.3 + 1); }
/** One gust's envelope 0..1 at `tau` seconds after it began (smooth on both sides, 0 before and after). */
export function gustEnvelope(tau: number): number {
  if (tau <= 0 || tau >= GUST.rise + GUST.fall) return 0;
  const sm = (x: number): number => x * x * (3 - 2 * x);
  return tau < GUST.rise ? sm(tau / GUST.rise) : 1 - sm((tau - GUST.rise) / GUST.fall);
}

export class WindModel {
  /** Seconds since the model began. */
  t = 0; private readonly rng: Rng; private nextGust: number; private gustStart = -1e9; private gustPower = 0;
  /** Gusts begun so far. */
  gusts = 0;
  /** Called the moment a gust begins: its power 0.6 .. 1 (the sound scales its swell with it). */
  onGust: ((power: number) => void) | null = null;
  constructor(seed = 91, firstGustIn = 6) { this.rng = mulberry32(seed); this.nextGust = firstGustIn; }
  /** Advance `dt` seconds. */
  update(dt: number): void {
    this.t += dt;
    if (this.t >= this.nextGust) {
      this.gustStart = this.nextGust; this.gustPower = 0.6 + 0.4 * this.rng(); this.gusts++;
      this.nextGust = this.gustStart + GUST.minGap + (GUST.maxGap - GUST.minGap) * this.rng(); this.onGust?.(this.gustPower);
    }
  }
  /** The gust alone, 0 .. 1. */
  get gust(): number { return gustEnvelope(this.t - this.gustStart) * this.gustPower; }
  /** The wind the cloth feels: breeze plus gust, 0 .. 1. */
  get strength(): number { if (this.held !== null) return this.held; const s = breezeAt(this.t) + 0.85 * this.gust; return s < 0 ? 0 : s > 1 ? 1 : s; }
  /** Test and stills hook: hold the wind at a fixed strength 0..1 (null lets it blow again). */
  held: number | null = null;
}
