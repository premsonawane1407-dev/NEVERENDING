/**
 * Lot planning (Stage 3/4): along both sides of every street, in the street's own frame (x = lateral, z = -arc length).
 * A lot only exists where it is closer to its own street than to any other street (Voronoi rule, minus a 1.5 m margin), so lots of
 * different streets can never overlap and corner conflicts resolve themselves; what is left over between streets becomes woods / parks.
 * Everything is a pure function of (seed, edge): revisiting a street rebuilds exactly the same lots.
 */
import { hash32, mulberry32 } from '../core/Rng';
import { HOUSE_FRONT_X, SIDEWALK_OUT } from '../world/Layout';
import { noise2 } from '../world/Terrain';
import type { LotSpec } from '../world/Grading';
import type { EdgeIndex } from './EdgeIndex';
import { frameToWorld } from './EdgeField';
import type { HouseLibrary } from './HouseLibrary';
import type { NetEdge } from './Net';
import type { EdgeGeom } from './Roads';

export type Zone = 'established' | 'quiet' | 'neglected';
export interface CityLot {
  key: number; side: -1 | 1; zNear: number; zFar: number; zc: number; z0: number; doorZ: number; driveZ: number | null;
  variant: number; zone: Zone; /** lateral distance of the back property line */ backD: number; stoop: number;
  /** filled from the grade after setLots */ houseY: number;
}

export function zoneAt(seed: number, x: number, z: number): Zone {
  if (noise2(x / 330 + 11.3, z / 330 + 4.1, seed + 501) < -0.30) return 'neglected';
  return noise2(x / 420 + 2.7, z / 420 + 19.5, seed + 502) > 0.22 ? 'quiet' : 'established';
}
export const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Signed radius limit for lots on `side` between arc positions s0..s1: houses on the inside of a tight bend need less depth. */
function curveLimit(e: NetEdge, side: number, s0: number, s1: number): number {
  let lim = 36; const k0 = Math.max(1, Math.floor(s0 / e.ds)), k1 = Math.min(e.n - 1, Math.ceil(s1 / e.ds));
  for (let k = k0; k <= k1; k += 2) {
    const a0 = Math.atan2(e.tz[k - 1]!, e.tx[k - 1]!), a1 = Math.atan2(e.tz[k + 1]!, e.tx[k + 1]!); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const kappa = da / (2 * e.ds);                                                // > 0: the centre of curvature is on the right-hand side
    if (kappa * side > 1e-4) lim = Math.min(lim, 0.62 / Math.abs(kappa));
  }
  return lim;
}

export function planLots(seed: number, e: NetEdge, eg: EdgeGeom, index: EdgeIndex, lib: HouseLibrary): { lots: CityLot[]; specs: LotSpec[] } {
  const rnd = mulberry32(hash32(seed, hashStr(e.id), 77)); const lots: CityLot[] = [], specs: LotSpec[] = []; const P = { x: 0, z: 0, tx: 0, tz: 0 };
  const sA = eg.sA, sB = eg.sB;
  for (const side of [-1, 1] as const) {
    let s = sA + 3.5 + rnd() * 4; const m = side < 0 ? -1 : 1;
    while (s < sB - 16) {
      frameToWorld(e, s, side * 14, P); const zone = zoneAt(seed, P.x, P.z);
      // pick a house; where the lot is squeezed by a nearby street (junction corners, bends) try shallower houses before giving up
      const trial = (): { variant: number; v: ReturnType<typeof lib.variants.at> & object; ext: { min: number; max: number }; width: number; s1: number; depth: number; D: number; need: number } => {
        const g = lib.glbFor(zone, rnd()), variant = g >= 0 ? g : lib.pick(rnd(), zone !== 'neglected' && rnd() < 0.2), v = lib.variants[variant]!, ext = v.parts.extent;
        let width = Math.max(ext.max - ext.min + 5.2 + rnd() * 3.2, 15.5);
        if (zone === 'quiet') width *= 1.35 + rnd() * 0.7; else if (zone === 'neglected') width += rnd() * 3;
        const s1 = s + width;
        // how deep can this lot be before it runs into another street (or curls into itself on the inside of a bend)?
        let depth = Math.min(36, curveLimit(e, side, s, s1)); const sm = [s + 1, (s + s1) / 2, s1 - 1];
        for (let ell = 6; ell <= depth && depth > 0; ell += 1.5) { let hit = false; for (const si of sm) { frameToWorld(e, si, side * ell, P); if (index.nearestOther(P.x, P.z, e, 70) - 1.5 < ell) { hit = true; break; } } if (hit) { depth = ell - 1.5; break; } }
        const D = v.parts.footprint.d; return { variant, v, ext, width, s1, depth, D, need: HOUSE_FRONT_X + D + 4.5 };
      };
      let t = trial(); if (t.s1 > sB - 3) break;
      for (let k = 0; k < 7 && t.depth < t.need - 2.0; k++) { const alt = trial(); if (alt.s1 > sB - 3) break; if (alt.depth - alt.need > t.depth - t.need) t = alt; }
      const { variant, v, ext, width, s1, depth, D } = t;
      if (depth < HOUSE_FRONT_X + D + 2.5) { s += 6; continue; }                    // too tight for a house even with a short back yard: leave a gap (woods, a vacant corner)
      const vacancy = zone === 'quiet' ? 0.2 : zone === 'neglected' ? 0.16 : 0.03;
      if (rnd() < vacancy) { s = s1; continue; }
      const zNear = -s, zFar = -s1, zc = zNear - width / 2, cLocal = (ext.min + ext.max) / 2, z0 = zc - m * cLocal;
      const driveZ = v.garageX === null ? null : z0 + m * v.garageX, doorZ = z0 + m * v.doorX, stoop = v.spec.kind === 'cottage' ? 2.3 : 1.9;
      const key = hash32(seed, hashStr(e.id), 1000 + lots.length * 2 + (side > 0 ? 1 : 0));
      lots.push({ key, side, zNear, zFar, zc, z0, doorZ, driveZ, variant, zone, backD: Math.min(34, depth + 0.5), stoop, houseY: 0 });
      specs.push({ side, zNear, zFar, zPlateau: zc, halfPlateau: (ext.max - ext.min) / 2 + 1.0, zDoor: doorZ, zDrive: driveZ, stoop, footD: D, key });
      s = s1;
    }
  }
  void SIDEWALK_OUT; return { lots, specs };
}
