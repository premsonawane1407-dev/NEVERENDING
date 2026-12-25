/**
 * Ground-floor plans of the procedural houses (House.ts), so that a house can be walked into (docs/EXPANSION/STAGE1_HOUSES.md).
 * Pure data and geometry rules, no three.js. Coordinates are the house's own frame: origin at the footprint centre, front wall at
 * z = +D/2, floor at y = 0.
 *
 * The three layouts follow the real American house types the exteriors already copy (references in the doc):
 *   - colonial: the centre-hall plan, a hall from the front door to the back with the living room on one side and the dining room and
 *     kitchen on the other (the stair hall of a two-storey colonial);
 *   - cottage (bungalow): the front door opens straight into a living room across the front, bedroom, bath and kitchen behind;
 *   - ranch: one long storey, the door into the living room, the kitchen at one end, a short hall to the bedrooms and bath at the other.
 * Rooms are rectangles inside the outer walls. Interior walls are the shared edges between rooms, cut where an opening (a doorway or a
 * wide cased opening) stands on them.
 */
import type { HouseKind } from '../House';

export type RoomKind = 'hall' | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bath' | 'study';
export interface Room { id: string; kind: RoomKind; x0: number; z0: number; x1: number; z1: number }
/** A gap in a wall. `axis`: the direction the wall runs ('x' = a wall along x, at a fixed z). `door`: a hinged door hangs in it. */
export interface Opening { x: number; z: number; axis: 'x' | 'z'; w: number; door?: boolean; /** which end of the gap the hinge is on (-1 the low end, +1 the high end) and which side it swings into (sign of the other axis) */ hinge?: -1 | 1; swing?: -1 | 1 }
export interface Plan {
  kind: HouseKind; W: number; D: number;
  /** inside faces of the outer walls */ inner: { x0: number; x1: number; z0: number; z1: number };
  /** ceiling height of the ground floor (the underside of the upstairs floor, or of the roof joists) */ ceiling: number;
  rooms: Room[];
  /** doorways and cased openings in the interior walls */ openings: Opening[];
  /** the front and back doors in the outer walls (`axis` 'x': in the front or back wall) */ exits: Opening[];
}

/** outer wall thickness, interior wall thickness, door height, floor surface height (on top of the slab) */
export const WALL = 0.2, PART = 0.12, DOOR_H = 2.05, FLOOR_Y = 0.06;

const r = (id: string, kind: RoomKind, x0: number, z0: number, x1: number, z1: number): Room => ({ id, kind, x0, z0, x1, z1 });

/** House sizes come from House.ts (W, D, the front door's x) and must agree with it. */
export const DIMS: Record<HouseKind, { W: number; D: number; doorX: number; ceiling: number }> = {
  colonial: { W: 10.5, D: 8.2, doorX: 0, ceiling: 2.7 },
  cottage: { W: 7.6, D: 7.6, doorX: 0, ceiling: 2.55 },
  ranch: { W: 12.6, D: 7.6, doorX: 2.4, ceiling: 2.5 },
};

export function planFor(kind: HouseKind): Plan {
  const { W, D, doorX, ceiling } = DIMS[kind]; const X = W / 2 - WALL, Z = D / 2 - WALL; const inner = { x0: -X, x1: X, z0: -Z, z1: Z };
  const front: Opening = { x: doorX, z: D / 2 - WALL / 2, axis: 'x', w: 0.92, door: true, hinge: -1, swing: -1 };
  if (kind === 'colonial') {
    return { kind, W, D, inner, ceiling, exits: [front, { x: 3.4, z: -D / 2 + WALL / 2, axis: 'x', w: 0.86, door: true, hinge: 1, swing: 1 }],
      rooms: [r('hall', 'hall', -1.1, -Z, 1.1, Z), r('living', 'living', -X, -0.9, -1.1, Z), r('study', 'study', -X, -Z, -1.1, -0.9), r('dining', 'dining', 1.1, 0.3, X, Z), r('kitchen', 'kitchen', 1.1, -Z, X, 0.3)],
      openings: [
        { x: -1.1, z: 1.6, axis: 'z', w: 1.5 },                                   // hall to living room: wide cased opening
        { x: 1.1, z: 2.1, axis: 'z', w: 1.4 },                                    // hall to dining room
        { x: -1.1, z: -2.5, axis: 'z', w: 0.82, door: true, hinge: -1, swing: -1 }, // hall to study (swings into the study)
        { x: 1.1, z: -2.0, axis: 'z', w: 0.82, door: true, hinge: 1, swing: 1 },  // hall to kitchen
        { x: 3.2, z: 0.3, axis: 'x', w: 1.0 },                                    // dining to kitchen
      ] };
  }
  if (kind === 'cottage') {
    return { kind, W, D, inner, ceiling, exits: [front, { x: 2.4, z: -D / 2 + WALL / 2, axis: 'x', w: 0.84, door: true, hinge: 1, swing: 1 }],
      rooms: [r('living', 'living', -X, 0.4, X, Z), r('bedroom', 'bedroom', -X, -Z, -0.6, 0.4), r('hall', 'hall', -0.6, -1.4, 1.2, 0.4), r('bath', 'bath', -0.6, -Z, 1.2, -1.4), r('kitchen', 'kitchen', 1.2, -Z, X, 0.4)],
      openings: [
        { x: 0.3, z: 0.4, axis: 'x', w: 1.0 },                                    // living room to the little hall
        { x: -0.6, z: -0.5, axis: 'z', w: 0.8, door: true, hinge: 1, swing: -1 }, // hall to bedroom
        { x: 0.3, z: -1.4, axis: 'x', w: 0.72, door: true, hinge: -1, swing: -1 },// hall to bath
        { x: 2.4, z: 0.4, axis: 'x', w: 1.1 },                                    // living room to kitchen
      ] };
  }
  return { kind, W, D, inner, ceiling, exits: [front, { x: 4.9, z: -D / 2 + WALL / 2, axis: 'x', w: 0.86, door: true, hinge: -1, swing: 1 }],
    rooms: [r('living', 'living', -2.6, 0, 3.6, Z), r('kitchen', 'kitchen', 3.6, -Z, X, Z), r('bed1', 'bedroom', -X, -0.4, -2.6, Z), r('bed2', 'bedroom', -X, -Z, -2.6, -0.4), r('hall', 'hall', -2.6, -1.6, 0.4, 0), r('bath', 'bath', -2.6, -Z, 0.4, -1.6), r('den', 'study', 0.4, -Z, 3.6, 0)],
    openings: [
      { x: 3.6, z: 1.6, axis: 'z', w: 1.5 },                                      // living room to kitchen
      { x: -1.0, z: 0, axis: 'x', w: 1.0 },                                       // living room to hall
      { x: -2.6, z: 1.4, axis: 'z', w: 0.82, door: true, hinge: 1, swing: -1 },   // living room to front bedroom
      { x: -2.6, z: -1.0, axis: 'z', w: 0.8, door: true, hinge: -1, swing: -1 },  // hall to back bedroom
      { x: -1.1, z: -1.6, axis: 'x', w: 0.72, door: true, hinge: 1, swing: -1 },  // hall to bath
      { x: 0.4, z: -0.8, axis: 'z', w: 0.8, door: true, hinge: -1, swing: 1 },    // hall to den
      { x: 3.6, z: -1.8, axis: 'z', w: 0.9 },                                     // den to kitchen
    ] };
}

export interface Seg { axis: 'x' | 'z'; /** the fixed coordinate */ at: number; a: number; b: number }

/** Interior walls: every room edge not on the outer walls, merged where two rooms share it, with the openings cut out. */
export function interiorWalls(p: Plan): Seg[] {
  const E = 1e-6, lines = new Map<string, Seg[]>();
  const onOuter = (axis: 'x' | 'z', at: number): boolean => (axis === 'x' ? Math.abs(at - p.inner.z0) < E || Math.abs(at - p.inner.z1) < E : Math.abs(at - p.inner.x0) < E || Math.abs(at - p.inner.x1) < E);
  const add = (axis: 'x' | 'z', at: number, a: number, b: number): void => { if (onOuter(axis, at)) return; const k = `${axis}${at.toFixed(3)}`; const l = lines.get(k) ?? []; l.push({ axis, at, a: Math.min(a, b), b: Math.max(a, b) }); lines.set(k, l); };
  for (const q of p.rooms) { add('x', q.z0, q.x0, q.x1); add('x', q.z1, q.x0, q.x1); add('z', q.x0, q.z0, q.z1); add('z', q.x1, q.z0, q.z1); }
  const out: Seg[] = [];
  for (const l of lines.values()) {
    l.sort((s, t) => s.a - t.a); const merged: Seg[] = [];
    for (const s of l) { const last = merged.at(-1); if (last && s.a <= last.b + E) last.b = Math.max(last.b, s.b); else merged.push({ ...s }); }
    for (const s of merged) out.push(...cut(s, p.openings));
  }
  return out;
}

/** A wall segment with the openings standing on it taken out. */
export function cut(s: Seg, openings: Opening[]): Seg[] {
  const holes = openings.filter((o) => o.axis === s.axis && Math.abs((s.axis === 'x' ? o.z : o.x) - s.at) < 1e-3).map((o) => { const c = s.axis === 'x' ? o.x : o.z; return [c - o.w / 2, c + o.w / 2] as const; }).sort((u, v) => u[0] - v[0]);
  const out: Seg[] = []; let a = s.a;
  for (const [h0, h1] of holes) { if (h1 <= s.a || h0 >= s.b) continue; if (h0 - a > 0.02) out.push({ ...s, a, b: h0 }); a = Math.max(a, h1); }
  if (s.b - a > 0.02) out.push({ ...s, a, b: s.b }); return out;
}

/** The room that contains a point of the floor (or null in a wall or outside). */
export function roomAt(p: Plan, x: number, z: number): Room | null { for (const q of p.rooms) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) return q; return null; }

/** Every room can be reached from the front door through the openings (a plan rule the tests check). */
export function reachable(p: Plan): Set<string> {
  const start = roomAt(p, p.exits[0]!.x, p.inner.z1 - 0.1); const seen = new Set<string>(); if (!start) return seen; const todo = [start];
  const across = (o: Opening): [Room | null, Room | null] => (o.axis === 'x' ? [roomAt(p, o.x, o.z - 0.1), roomAt(p, o.x, o.z + 0.1)] : [roomAt(p, o.x - 0.1, o.z), roomAt(p, o.x + 0.1, o.z)]);
  seen.add(start.id);
  while (todo.length) { const q = todo.pop()!; for (const o of p.openings) { const [u, v] = across(o); for (const [m, n] of [[u, v], [v, u]] as const) if (m?.id === q.id && n && !seen.has(n.id)) { seen.add(n.id); todo.push(n); } } }
  return seen;
}
