/**
 * How much of the sky's light reaches each point inside a house, baked into the geometry as `aDay` (0..1). Indoors the light from the sky
 * comes only through the windows, and it falls off steeply into the room: the daylight factor of an ordinary side-lit room is several
 * per cent next to the window and under one per cent four to six metres back (CIBSE LG10 "Daylighting"; BRE 209), roughly as the inverse
 * square of the distance, times the cosine at the window and at the surface (a window is a lambertian area source). Rooms with no window
 * get only what bounces in through doorways. Interior walls block it (doorways were already cut out of them, so light goes through those).
 * This scales only the indirect light (materials.ts `daylight`): direct light, the torch, lamps, is untouched.
 */
import type { BufferGeometry } from 'three';
import { Float32BufferAttribute } from 'three';
import { interiorWalls, type Seg } from './plans';
import type { HouseShell } from './shell';

export const DAY_FLOOR = 0.07, DAY_GAIN = 2.2;

const crosses = (ax: number, az: number, bx: number, bz: number, s: Seg): boolean => {
  // the 2-D segment a-b against an axis-aligned wall segment
  if (s.axis === 'x') { const t = (s.at - az) / (bz - az); if (!(t > 0.02 && t < 0.98)) return false; const x = ax + (bx - ax) * t; return x > s.a && x < s.b; }
  const t = (s.at - ax) / (bx - ax); if (!(t > 0.02 && t < 0.98)) return false; const z = az + (bz - az) * t; return z > s.a && z < s.b;
};

/** Daylight at a point with a normal (house frame). */
export function daylightAt(sh: HouseShell, walls: Seg[], px: number, py: number, pz: number, nx: number, ny: number, nz: number): number {
  let e = 0;
  for (const w of sh.glass) {
    const wnx = Math.sin(w.ry), wnz = Math.cos(w.ry), cx = w.x - wnx * 0.1, cz = w.z - wnz * 0.1, vx = cx - px, vy = w.y - py, vz = cz - pz, d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2);
    const cosP = (vx * nx + vy * ny + vz * nz) / d, cosW = (vx * wnx + vz * wnz) / d; if (cosP <= 0 || cosW <= 0) continue;
    let t = (w.w * w.h * cosP * cosW) / (Math.PI * (d2 + 0.25));
    for (const s of walls) if (crosses(px, pz, cx, cz, s)) { t *= 0.12; break; }
    e += t;
  }
  return Math.max(DAY_FLOOR, Math.min(1, DAY_FLOOR + DAY_GAIN * e));
}

/** Write `aDay` onto a geometry in the house frame (before any placement transform). */
export function bakeDaylight(g: BufferGeometry, sh: HouseShell): void {
  const walls = interiorWalls(sh.plan), p = g.getAttribute('position'), n = g.getAttribute('normal'), a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = daylightAt(sh, walls, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
  g.setAttribute('aDay', new Float32BufferAttribute(a, 1));
}
