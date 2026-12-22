/**
 * Environment zones. A zone changes how much air there is and what is in it. Two kinds of effect:
 *  - `params`: scatter modifiers sampled at the CAMERA (dust, shaft visibility, light scatter, patchiness), blended smoothly as the player walks;
 *  - `fog`: a feathered volume that multiplies the fog extinction in the world (a mist pocket, a clear patch). The shader evaluates these per point,
 *    so far-away fog patches are where they are, not where the camera is.
 * Pure TypeScript: no Three, no GL, deterministic, unit tested. Streaming code adds/removes regions with a tag.
 */
export interface ZoneParams {
  /** airborne particulate for Tyndall beams (0..1) */
  dust: number;
  /** how visible key-light shafts are (0..1) */
  shafts: number;
  /** multiplier on every light source's air scatter */
  scatter: number;
  /** patchiness of the medium (0 = uniform, 1 = strongly clumped) */
  noise: number;
}
export const ZONE_DEFAULT: Readonly<ZoneParams> = { dust: 0.3, shafts: 0.3, scatter: 1, noise: 0.25 };

export type ZoneShape =
  | { kind: 'circle'; x: number; z: number; r: number; feather: number }
  | { kind: 'box'; x0: number; z0: number; x1: number; z1: number; feather: number };

/** Fog pocket in world units: y = vertical centre, height = half height, gain = extinction multiplier at the core (>1 mist, <1 clear patch). */
export interface FogSpec { gain: number; y: number; height: number }
export interface ZoneRegion { id: string; shape: ZoneShape; params?: Partial<ZoneParams>; fog?: FogSpec; tag?: string; /** 0..1, animated for events */ strength?: number }
export interface FogVolume { id: string; shape: 0 | 1; cx: number; cy: number; cz: number; hx: number; hy: number; hz: number; feather: number; gain: number }

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); };

/** 0..1: 1 well inside, 0 outside, smooth in the feather band just inside the border. */
export function shapeWeight(s: ZoneShape, x: number, z: number): number {
  if (s.kind === 'circle') { const d = Math.hypot(x - s.x, z - s.z); return 1 - smooth(s.r - Math.max(s.feather, 1e-6), s.r, d); }
  const e = Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
  return e <= 0 ? 0 : smooth(0, Math.max(s.feather, 1e-6), e);
}
/** Signed distance from (x, z) to the shape's border (negative inside), used to pick the nearest volumes. */
export function shapeDistance(s: ZoneShape, x: number, z: number): number {
  if (s.kind === 'circle') return Math.hypot(x - s.x, z - s.z) - s.r;
  const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1);
  if (dx > 0 || dz > 0) return Math.hypot(dx, dz);
  return -Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
}

export class ZoneField {
  base: ZoneParams = { ...ZONE_DEFAULT };
  readonly regions: ZoneRegion[] = [];
  add(r: ZoneRegion): ZoneRegion { this.regions.push(r); return r; }
  remove(id: string): boolean { const i = this.regions.findIndex((r) => r.id === id); if (i < 0) return false; this.regions.splice(i, 1); return true; }
  removeByTag(tag: string): number { let n = 0; for (let i = this.regions.length - 1; i >= 0; i--) if (this.regions[i]!.tag === tag) { this.regions.splice(i, 1); n++; } return n; }

  /** Blended scatter parameters at a world position: each region pulls the values toward its own by its weight, in list order. */
  sample(x: number, z: number, out: ZoneParams = { ...ZONE_DEFAULT }): ZoneParams {
    out.dust = this.base.dust; out.shafts = this.base.shafts; out.scatter = this.base.scatter; out.noise = this.base.noise;
    for (const r of this.regions) {
      if (!r.params) continue;
      const w = shapeWeight(r.shape, x, z) * (r.strength ?? 1); if (w <= 0) continue;
      const p = r.params;
      if (p.dust !== undefined) out.dust += (p.dust - out.dust) * w;
      if (p.shafts !== undefined) out.shafts += (p.shafts - out.shafts) * w;
      if (p.scatter !== undefined) out.scatter += (p.scatter - out.scatter) * w;
      if (p.noise !== undefined) out.noise += (p.noise - out.noise) * w;
    }
    return out;
  }

  /** The fog volumes (at most `max`) closest to (x, z), nearest first, ignoring those further than `cutoff` metres. */
  volumesNear(x: number, z: number, max: number, cutoff = 160): FogVolume[] {
    const cand: Array<{ d: number; r: ZoneRegion }> = [];
    for (const r of this.regions) { if (!r.fog) continue; const d = shapeDistance(r.shape, x, z); if (d <= cutoff) cand.push({ d, r }); }
    cand.sort((a, b) => a.d - b.d);
    return cand.slice(0, max).map(({ r }) => toVolume(r));
  }
}

export function toVolume(r: ZoneRegion): FogVolume {
  const f = r.fog!; const s = r.shape; const k = r.strength ?? 1; const gain = 1 + (f.gain - 1) * k;
  if (s.kind === 'circle') return { id: r.id, shape: 1, cx: s.x, cy: f.y, cz: s.z, hx: s.r, hy: f.height, hz: s.r, feather: s.feather, gain };
  return { id: r.id, shape: 0, cx: (s.x0 + s.x1) / 2, cy: f.y, cz: (s.z0 + s.z1) / 2, hx: (s.x1 - s.x0) / 2, hy: f.height, hz: (s.z1 - s.z0) / 2, feather: s.feather, gain };
}
