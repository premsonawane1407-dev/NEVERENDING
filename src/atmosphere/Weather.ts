/**
 * The rain over the night (stage 6 of docs/EXPANSION/PLAN.md; the owner's plan: "Light rain during exploration. Rain intensifying during
 * major encounters. Wet pavement. Dripping water."; the story's own forecast on the back of her clipping: "rain expected through the weekend").
 *
 * `rain` (0..1) is how hard it is raining: a drizzle while the street is quiet, heavier while she is out, heavier still once the final pursuit
 * has begun. Real rain does not switch: a shower builds and eases over tens of seconds (a convective cell's rain rate rises over minutes), so
 * the rain eases toward where it is going, up faster than down. `wet` (0..1) is how wet the ground is: it follows the rain, slower again
 * (asphalt darkens and shines within a minute of steady rain, and takes many minutes to dry: the road never dries tonight).
 * Rates, for reference (American Meteorological Society): light rain under 2.5 mm/h, moderate to 7.6, heavy above. Pure.
 */
export interface WeatherMood { /** she is out (any state but dormant) */ hunting: boolean; /** the final pursuit has begun */ final: boolean }
export const WEATHER = {
  /** how hard it rains (0..1): exploring, while she is out, and the same once the final pursuit has begun */ explore: 0.22, hunt: 0.7, final: 0.5, finalHunt: 1,
  /** how fast it eases toward that (per second): up, and down */ rise: 1 / 35, fall: 1 / 80,
  /** how fast the ground wets and dries (per second), and how wet it is with no rain at all */ wetUp: 1 / 50, wetDown: 1 / 600, dry: 0.35,
};

/** `?rain=0` (none), `?rain=heavy` or a number 0..1 (held there): for looking at it. Null when not set. */
export function rainRequested(search = typeof location !== 'undefined' ? location.search : ''): number | null {
  const v = new URLSearchParams(search).get('rain'); if (v === null) return null; if (v === 'heavy') return 1; if (v === 'off') return 0;
  const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
}

export class Weather {
  rain: number; wet: number;
  mood: WeatherMood = { hunting: false, final: false };
  constructor(readonly fixed: number | null = null) { this.rain = fixed ?? WEATHER.explore; this.wet = fixed === null ? 0.55 : WEATHER.dry + (1 - WEATHER.dry) * fixed; }
  /** where the rain is going now */
  get target(): number { const W = WEATHER, m = this.mood; return this.fixed ?? (m.final ? (m.hunting ? W.finalHunt : W.final) : m.hunting ? W.hunt : W.explore); }
  update(dt: number): void {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.25);                                     // (a rewound or stalled frame moves nothing)
    const t = this.target, W = WEATHER;
    this.rain = t > this.rain ? Math.min(t, this.rain + W.rise * dt) : Math.max(t, this.rain - W.fall * dt);
    const w = W.dry + (1 - W.dry) * Math.min(1, this.rain * 1.6);                         // (a steady moderate rain wets the road through)
    this.wet = w > this.wet ? Math.min(w, this.wet + W.wetUp * dt) : Math.max(w, this.wet - W.wetDown * dt);
  }
}
