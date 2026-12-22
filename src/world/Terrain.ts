/**
 * World-space elevation: a pure, seeded function of (x, z). No three.js, no chunk indices, no state that depends on what was
 * generated before, so any chunk / junction / curved street that asks for a height at the same world point gets the same
 * answer (no seams by construction). See docs/PREPRODUCTION/TERRAIN_ELEVATION_DESIGN.md.
 *
 *   S = street-level surface: low frequency, gains up in a minority of "hilly districts" (roads and lot levels follow it)
 *   D = small irregularity for lawns / back yards (never applied to road, curb, sidewalk, driveway)
 */
export interface TerrainConfig {
  seed: number;
  /** Global scale of the street-level surface (1 = tuned values). 0 gives perfectly flat ground. */
  amplitude: number;
  /** Shifts which part of the infinite field the origin sits on (used to place the Lab street on a good stretch). */
  ox: number; oz: number;
}
export const DEFAULT_TERRAIN: TerrainConfig = { seed: 20261221, amplitude: 1, ox: 0, oz: 0 };

const GRADS: Array<readonly [number, number]> = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8 + 0.3), Math.sin((i * Math.PI) / 8 + 0.3)] as const);
const ihash = (x: number, y: number, s: number): number => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0;
};
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
export const smoothstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 2-D gradient noise, C2-continuous, roughly in [-1, 1]. */
export function noise2(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const g = (ix: number, iy: number, dx: number, dy: number): number => { const v = GRADS[ihash(ix, iy, seed) & 15] as readonly [number, number]; return v[0] * dx + v[1] * dy; };
  const n00 = g(x0, y0, fx, fy), n10 = g(x0 + 1, y0, fx - 1, fy), n01 = g(x0, y0 + 1, fx, fy - 1), n11 = g(x0 + 1, y0 + 1, fx - 1, fy - 1);
  const u = fade(fx), v = fade(fy); const a = n00 + (n10 - n00) * u, b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.414;
}

/** Octave table for the street-level surface: wavelength (m), amplitude (m). Tuned so typical grades are 0-3 %, hilly districts up to ~6.5 %. */
const S_OCT: ReadonlyArray<readonly [number, number]> = [[420, 3.0], [190, 1.25], [85, 0.40]];
const BASE_GAIN = 1.25, HILL_GAIN = 2.05;
const D_OCT: ReadonlyArray<readonly [number, number]> = [[16, 0.10], [5.5, 0.035], [2.1, 0.012]];

export class Terrain {
  readonly cfg: TerrainConfig;
  constructor(cfg: Partial<TerrainConfig> = {}) { this.cfg = { ...DEFAULT_TERRAIN, ...cfg }; }

  /** 0..1: how hilly this district is. Very low frequency, 0 over most of the world. */
  hilliness(x: number, z: number): number {
    const m = 0.5 + 0.5 * noise2((x + this.cfg.ox) / 650 + 5.37, (z + this.cfg.oz) / 650 + 9.11, this.cfg.seed + 7);
    return smoothstep(0.52, 0.82, m);
  }

  /** Street-level surface S (metres). Roads and lot levels follow it. */
  street(x: number, z: number): number {
    const c = this.cfg; if (c.amplitude === 0) return 0;
    const px = x + c.ox, pz = z + c.oz; let s = 0;
    S_OCT.forEach(([lambda, a], i) => { s += a * noise2(px / lambda + 17.31 * (i + 1), pz / lambda + 43.77 * (i + 1), c.seed + 1 + i); });
    return s * lerp(BASE_GAIN, HILL_GAIN, this.hilliness(x, z)) * c.amplitude;
  }

  /** Small irregularity D: gently uneven grass and soil. Zero when the terrain is flat. */
  detail(x: number, z: number): number {
    const c = this.cfg; if (c.amplitude === 0) return 0;
    const px = x + c.ox, pz = z + c.oz; let d = 0;
    D_OCT.forEach(([lambda, a], i) => { d += a * noise2(px / lambda + 7.13 * (i + 1), pz / lambda + 3.91 * (i + 1), c.seed + 11 + i); });
    return d;
  }

  /** Natural ground (S + D) for places that no lot or road grading controls. */
  height(x: number, z: number): number { return this.street(x, z) + this.detail(x, z); }

  /** Hillside factor 1..4 beside the street at z (see StreetGrade): 1 over most of the world. */
  sideHill(z: number): number { const s = smoothstep(0.7, 1.0, this.hilliness(0, z)); return 1 + 3 * s * s; }

  /** Slope magnitude of S (rise / run), central difference over +-h metres. */
  grade(x: number, z: number, h = 2): number {
    const gx = (this.street(x + h, z) - this.street(x - h, z)) / (2 * h), gz = (this.street(x, z + h) - this.street(x, z - h)) / (2 * h);
    return Math.hypot(gx, gz);
  }
  /** Signed slope of S along the z axis (the Lab street direction). */
  gradeZ(x: number, z: number, h = 2): number { return (this.street(x, z + h) - this.street(x, z - h)) / (2 * h); }
}
