/**
 * Geometry of a walk-in house (shell.ts) in the house's own frame, grouped by material: the siding walls with their openings, the plaster
 * (one colour per room, baked into vertex colours), trim and skirting, the floorboards, tiled floors, the ceiling and the window glass.
 * Built once per house variant; HouseLibrary bakes each placed house's transform in, like the rest of the house.
 * UVs carry the house's own coordinates (metres): walls (along the wall, height above the floor), floors and ceiling (x, z). The interior
 * shaders (materials.ts: plaster, floorboards, tile, ceiling) draw from them, so every house's boards and stains run with its own walls.
 */
import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HouseShell, ShellBox } from './shell';
import { FLOOR_Y, type RoomKind } from './plans';
import { bakeDaylight } from './daylight';

/** Wall colours by room (linear, already aged: faded paint and old wallpaper as seen in abandoned American houses). */
export const ROOM_PAINT: Record<RoomKind, Color> = {
  hall: new Color(0.40, 0.35, 0.27), living: new Color(0.30, 0.33, 0.27), dining: new Color(0.37, 0.27, 0.25), kitchen: new Color(0.44, 0.40, 0.28),
  bedroom: new Color(0.27, 0.31, 0.36), bath: new Color(0.47, 0.47, 0.44), study: new Color(0.24, 0.25, 0.18),
};
const TRIM_C = new Color(0.52, 0.50, 0.45), BASE_C = new Color(0.17, 0.11, 0.07);

export interface InteriorGeo { siding: BufferGeometry | null; plaster: BufferGeometry | null; trim: BufferGeometry | null; floor: BufferGeometry | null; tile: BufferGeometry | null; carpet: BufferGeometry | null; ceiling: BufferGeometry | null; glass: BufferGeometry | null }

/** `cell`: subdivide faces to about this size (m), so the baked daylight (daylight.ts) has vertices to vary across */
function boxGeo(b: ShellBox, uvMode: 'wall' | 'flat', color: Color | null, cell = 0): BufferGeometry {
  const seg = (v: number): number => (cell > 0 ? Math.max(1, Math.min(40, Math.ceil(v / cell))) : 1);
  const g = new BoxGeometry(b.sx, b.sy, b.sz, seg(b.sx), seg(b.sy), seg(b.sz)).toNonIndexed(); g.translate(b.cx, b.cy, b.cz);
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (uvMode === 'flat') { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else { const alongX = Math.abs(n.getZ(i)) > 0.5; uv[i * 2] = alongX ? x : Math.abs(n.getX(i)) > 0.5 ? z : x + z; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  if (color) { const c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; } g.setAttribute('color', new Float32BufferAttribute(c, 3)); }
  return g;
}
const merge = (a: BufferGeometry[], day: HouseShell | null = null): BufferGeometry | null => { if (!a.length) return null; const g = mergeGeometries(a, false) as BufferGeometry; for (const x of a) x.dispose(); if (day) bakeDaylight(g, day); g.computeBoundingSphere(); return g; };

export function buildInteriorGeo(s: HouseShell): InteriorGeo {
  const siding: BufferGeometry[] = [], plaster: BufferGeometry[] = [], trim: BufferGeometry[] = [], floor: BufferGeometry[] = [], tile: BufferGeometry[] = [], carpet: BufferGeometry[] = [], ceiling: BufferGeometry[] = [], glass: BufferGeometry[] = [];
  for (const b of s.boxes) {
    if (b.paint === 'ext') siding.push(boxGeo(b, 'wall', null));
    else if (b.paint === 'trim') trim.push(boxGeo(b, 'wall', TRIM_C));
    else if (b.paint === 'base') trim.push(boxGeo(b, 'wall', BASE_C));
    else plaster.push(boxGeo(b, 'wall', ROOM_PAINT[b.paint], 0.6));
  }
  const i = s.plan.inner, w = i.x1 - i.x0, d = i.z1 - i.z0;
  floor.push(boxGeo({ cx: (i.x0 + i.x1) / 2, cy: FLOOR_Y / 2, cz: (i.z0 + i.z1) / 2, sx: w + 0.02, sy: FLOOR_Y, sz: d + 0.02, paint: 'hall' }, 'flat', null, 0.5));
  for (const q of s.plan.rooms) if (q.kind === 'kitchen' || q.kind === 'bath') tile.push(boxGeo({ cx: (q.x0 + q.x1) / 2, cy: FLOOR_Y + 0.002, cz: (q.z0 + q.z1) / 2, sx: q.x1 - q.x0, sy: 0.004, sz: q.z1 - q.z0, paint: q.kind }, 'flat', null, 0.5));
  // fitted carpet in the bedrooms, wall to wall, a little thicker than tile (it hides the boards under it)
  for (const q of s.plan.rooms) if (q.kind === 'bedroom') carpet.push(boxGeo({ cx: (q.x0 + q.x1) / 2, cy: FLOOR_Y + 0.004, cz: (q.z0 + q.z1) / 2, sx: q.x1 - q.x0, sy: 0.008, sz: q.z1 - q.z0, paint: q.kind }, 'flat', null, 0.5));
  ceiling.push(boxGeo({ cx: (i.x0 + i.x1) / 2, cy: s.plan.ceiling + 0.03, cz: (i.z0 + i.z1) / 2, sx: w + 0.02, sy: 0.06, sz: d + 0.02, paint: 'hall' }, 'flat', null, 0.5));
  // ceiling roses: a small flat fitting where each room's light hangs (powered or not)
  for (const l of s.lamps) trim.push(boxGeo({ cx: l.x, cy: l.y + 0.01, cz: l.z, sx: 0.32, sy: 0.05, sz: 0.32, paint: 'trim' }, 'wall', TRIM_C));
  // glass in the ground-floor windows, a little inside the opening
  for (const win of s.glass) {
    const g = new PlaneGeometry(win.w, win.h); g.rotateY(win.ry); const inset = 0.07, nx = Math.sin(win.ry), nz = Math.cos(win.ry);
    g.translate(win.x - nx * inset, win.y, win.z - nz * inset); glass.push(g.toNonIndexed());
  }
  return { siding: merge(siding), plaster: merge(plaster, s), trim: merge(trim, s), floor: merge(floor, s), tile: merge(tile, s), carpet: merge(carpet, s), ceiling: merge(ceiling, s), glass: merge(glass) };
}
