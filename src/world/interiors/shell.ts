/**
 * A house you can walk into, as boxes and rectangles in the house's own frame (no three.js): the outer walls with their doorways and
 * ground-floor windows cut out, the plaster lining inside them, the interior walls, door casings, skirting boards, the floor and ceiling,
 * the collision pieces and the floor heights the feet stand on. InteriorMesh.ts turns it into geometry; LotBuild places it.
 */
import type { WindowRect } from '../House';
import { DOOR_H, FLOOR_Y, PART, WALL, interiorWalls, planFor, roomAt, type Opening, type Plan, type RoomKind } from './plans';
import type { HouseKind } from '../House';

/** A box: centre, size, what it is painted as ('ext' siding, a room's wall colour, trim, skirting, the floor or the ceiling). */
export interface ShellBox { cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; paint: 'ext' | RoomKind | 'trim' | 'base' }
/** A collision piece in the house frame. `tag` 'wall' blocks sight as well, 'window' (the part of a wall under and over a window) only blocks walking. */
export interface ShellCollider { cx: number; cz: number; hx: number; hz: number; tag: 'wall' | 'window' }
/** A floor patch the feet stand on (house frame): height and the surface it sounds like. */
export interface FloorPatch { x0: number; z0: number; x1: number; z1: number; y: number; surface: 'wood' | 'tile' | 'concrete' | 'carpet' }
export interface HouseShell {
  plan: Plan;
  boxes: ShellBox[];
  colliders: ShellCollider[];
  floors: FloorPatch[];
  /** ground-floor windows, which get real glass (the room behind is the real one) */ glass: WindowRect[];
  /** where the ceiling lights hang, one per room big enough */ lamps: Array<{ x: number; y: number; z: number; room: string }>;
}

interface Hole { u0: number; u1: number; v0: number; v1: number; door: boolean }
interface WallLine { /** along x (front/back) or z (sides) */ axis: 'x' | 'z'; at: number; u0: number; u1: number; /** which way is inside: +1 toward +z / +x */ inward: 1 | -1 }

/**
 * A rectangle of wall (u along the wall, v up) with holes taken out, as rectangles: full-height strips between the holes, and the pieces
 * under and over each hole. `cuts` force extra splits (where a room ends, so each piece takes one room's colour).
 */
export function wallPieces(u0: number, u1: number, h: number, holes: Array<{ u0: number; u1: number; v0: number; v1: number }>, cuts: number[] = []): Array<{ u0: number; u1: number; v0: number; v1: number }> {
  const hs = holes.filter((o) => o.u1 > u0 && o.u0 < u1).map((o) => ({ ...o, u0: Math.max(o.u0, u0), u1: Math.min(o.u1, u1) })).sort((a, b) => a.u0 - b.u0);
  const out: Array<{ u0: number; u1: number; v0: number; v1: number }> = [];
  const xs = new Set<number>([u0, u1, ...cuts.filter((c) => c > u0 && c < u1)]); for (const o of hs) { xs.add(o.u0); xs.add(o.u1); }
  const sorted = [...xs].sort((a, b) => a - b);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i]!, b = sorted[i + 1]!; if (b - a < 1e-4) continue; const mid = (a + b) / 2; const o = hs.find((q) => mid > q.u0 && mid < q.u1);
    if (!o) out.push({ u0: a, u1: b, v0: 0, v1: h });
    else { if (o.v0 > 1e-4) out.push({ u0: a, u1: b, v0: 0, v1: Math.min(o.v0, h) }); if (o.v1 < h - 1e-4) out.push({ u0: a, u1: b, v0: o.v1, v1: h }); }
  }
  return out;
}

/** a room's floor where it is not the house's boards: tiles in the kitchen and the bath, fitted carpet in the bedrooms (by the 1960s most American
 * bedrooms were carpeted wall to wall over the boards, and abandoned houses keep it, stained and flattened) */
export const FLOOR_OF: Partial<Record<RoomKind, 'wood' | 'tile' | 'carpet'>> = { kitchen: 'tile', bath: 'tile', bedroom: 'carpet' };

/** Build the walk-in version of a procedural house. `wallTop` is the height of the siding walls (House.ts), `windows` its window list. */
export function houseShell(kind: HouseKind, wallTop: number, windows: WindowRect[]): HouseShell {
  const p = planFor(kind), { W, D, ceiling } = p, inr = p.inner, boxes: ShellBox[] = [], colliders: ShellCollider[] = [], floors: FloorPatch[] = [];
  const glass = windows.filter((w) => w.y - w.h / 2 < ceiling);
  const lines: Record<'front' | 'back' | 'left' | 'right', WallLine> = {
    front: { axis: 'x', at: D / 2 - WALL / 2, u0: -W / 2, u1: W / 2, inward: -1 }, back: { axis: 'x', at: -D / 2 + WALL / 2, u0: -W / 2, u1: W / 2, inward: 1 },
    left: { axis: 'z', at: -W / 2 + WALL / 2, u0: -D / 2 + WALL, u1: D / 2 - WALL, inward: 1 }, right: { axis: 'z', at: W / 2 - WALL / 2, u0: -D / 2 + WALL, u1: D / 2 - WALL, inward: -1 },
  };
  const sideOf = (ry: number): keyof typeof lines => (Math.abs(ry) < 0.1 ? 'front' : Math.abs(Math.abs(ry) - Math.PI) < 0.1 ? 'back' : ry < 0 ? 'left' : 'right');
  const holes: Record<keyof typeof lines, Hole[]> = { front: [], back: [], left: [], right: [] };
  for (const w of glass) { const s = sideOf(w.ry), u = lines[s].axis === 'x' ? w.x : w.z; holes[s].push({ u0: u - w.w / 2, u1: u + w.w / 2, v0: w.y - w.h / 2, v1: w.y + w.h / 2, door: false }); }
  for (const e of p.exits) { const s = e.z > 0 ? 'front' : 'back'; holes[s].push({ u0: e.x - e.w / 2, u1: e.x + e.w / 2, v0: 0, v1: DOOR_H, door: true }); }
  // room edges along each outer wall: the lining changes colour there
  const cutsAlong = (s: keyof typeof lines): number[] => { const l = lines[s], out: number[] = []; for (const q of p.rooms) { if (l.axis === 'x') out.push(q.x0, q.x1); else out.push(q.z0, q.z1); } return out; };

  for (const s of Object.keys(lines) as Array<keyof typeof lines>) {
    const l = lines[s];
    const put = (u0: number, u1: number, v0: number, v1: number, off: number, thick: number, paint: ShellBox['paint']): void => {
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, len = u1 - u0, at = l.at + off * l.inward;
      boxes.push(l.axis === 'x' ? { cx: uc, cy: vc, cz: at, sx: len, sy: v1 - v0, sz: thick, paint } : { cx: at, cy: vc, cz: uc, sx: thick, sy: v1 - v0, sz: len, paint });
    };
    // the siding wall, full height
    for (const q of wallPieces(l.u0, l.u1, wallTop, holes[s])) put(q.u0, q.u1, q.v0, q.v1, 0, WALL, 'ext');
    // plaster on its inside face, ground floor only, one colour per room; skirting along the bottom
    const iu0 = l.axis === 'x' ? inr.x0 : inr.z0, iu1 = l.axis === 'x' ? inr.x1 : inr.z1, face = WALL / 2 + 0.006;
    for (const q of wallPieces(iu0, iu1, ceiling, holes[s], cutsAlong(s))) {
      const mu = (q.u0 + q.u1) / 2, probe = l.at + (WALL / 2 + 0.3) * l.inward; const room = l.axis === 'x' ? roomAt(p, mu, probe) : roomAt(p, probe, mu);
      put(q.u0, q.u1, q.v0, q.v1, face, 0.012, room?.kind ?? 'hall');
      if (q.v0 < 1e-4) put(q.u0, q.u1, FLOOR_Y, FLOOR_Y + 0.09, face + 0.012, 0.016, 'base');
    }
    // collision: the wall less its doorways; the stretch under a window walks like a wall but does not block sight
    const doorHoles = holes[s].filter((h) => h.door).map((h) => ({ ...h, v0: 0, v1: 1 }));
    for (const q of wallPieces(l.u0, l.u1, 1, doorHoles, holes[s].filter((h) => !h.door).flatMap((h) => [h.u0, h.u1]))) {
      if (q.v1 - q.v0 < 0.99) continue; const mu = (q.u0 + q.u1) / 2, win = holes[s].some((h) => !h.door && mu > h.u0 && mu < h.u1), hl = (q.u1 - q.u0) / 2;
      colliders.push(l.axis === 'x' ? { cx: mu, cz: l.at, hx: hl, hz: WALL / 2, tag: win ? 'window' : 'wall' } : { cx: l.at, cz: mu, hx: WALL / 2, hz: hl, tag: win ? 'window' : 'wall' });
    }
  }

  // interior walls: two half-thickness skins, each in the colour of the room on its side; skirting both sides
  for (const s of interiorWalls(p)) {
    for (const side of [-1, 1] as const) {
      const off = (side * PART) / 4, probe = s.at + side * 0.3, mu = (s.a + s.b) / 2; const room = s.axis === 'x' ? roomAt(p, mu, probe) : roomAt(p, probe, mu), paint = room?.kind ?? 'hall';
      const len = s.b - s.a;
      boxes.push(s.axis === 'x' ? { cx: mu, cy: ceiling / 2, cz: s.at + off, sx: len, sy: ceiling, sz: PART / 2, paint } : { cx: s.at + off, cy: ceiling / 2, cz: mu, sx: PART / 2, sy: ceiling, sz: len, paint });
      const bo = side * (PART / 2 + 0.008);
      boxes.push(s.axis === 'x' ? { cx: mu, cy: FLOOR_Y + 0.045, cz: s.at + bo, sx: len, sy: 0.09, sz: 0.016, paint: 'base' } : { cx: s.at + bo, cy: FLOOR_Y + 0.045, cz: mu, sx: 0.016, sy: 0.09, sz: len, paint: 'base' });
    }
    colliders.push(s.axis === 'x' ? { cx: (s.a + s.b) / 2, cz: s.at, hx: (s.b - s.a) / 2, hz: PART / 2, tag: 'wall' } : { cx: s.at, cz: (s.a + s.b) / 2, hx: PART / 2, hz: (s.b - s.a) / 2, tag: 'wall' });
  }
  // over each interior opening, the wall above the head; and a painted casing round it on both faces
  const casing = (o: Opening, thick: number, top: number): void => {
    const c = o.axis === 'x' ? o.x : o.z, at = o.axis === 'x' ? o.z : o.x, jw = 0.07;
    const put = (u: number, v: number, du: number, dv: number, dn: number, off: number, paint: ShellBox['paint']): void => { boxes.push(o.axis === 'x' ? { cx: u, cy: v, cz: at + off, sx: du, sy: dv, sz: dn, paint } : { cx: at + off, cy: v, cz: u, sx: dn, sy: dv, sz: du, paint }); };
    for (const side of [-1, 1]) { const off = side * (thick / 2 + 0.008);
      put(c - o.w / 2 - jw / 2, top / 2, jw, top, 0.018, off, 'trim'); put(c + o.w / 2 + jw / 2, top / 2, jw, top, 0.018, off, 'trim'); put(c, top + jw / 2, o.w + jw * 2, jw, 0.018, off, 'trim'); }
    put(c - o.w / 2 + 0.01, top / 2, 0.02, top, thick, 0, 'trim'); put(c + o.w / 2 - 0.01, top / 2, 0.02, top, thick, 0, 'trim'); put(c, top - 0.01, o.w, 0.02, thick, 0, 'trim');   // the jamb lining
  };
  for (const o of p.openings) {
    const top = o.door ? DOOR_H : 2.2, c = o.axis === 'x' ? o.x : o.z, at = o.axis === 'x' ? o.z : o.x, h = ceiling - top;
    if (h > 0.01) boxes.push(o.axis === 'x' ? { cx: c, cy: top + h / 2, cz: at, sx: o.w, sy: h, sz: PART, paint: 'hall' } : { cx: at, cy: top + h / 2, cz: c, sx: PART, sy: h, sz: o.w, paint: 'hall' });
    casing(o, PART, top);
  }
  for (const e of p.exits) { const at = e.z, top = DOOR_H; const jw = 0.08;
    // inside casing of the outer doors (the outside already has the house's trim)
    const off = -Math.sign(at) * (WALL / 2 + 0.014);
    boxes.push({ cx: e.x - e.w / 2 - jw / 2, cy: top / 2, cz: at + off, sx: jw, sy: top, sz: 0.02, paint: 'trim' }, { cx: e.x + e.w / 2 + jw / 2, cy: top / 2, cz: at + off, sx: jw, sy: top, sz: 0.02, paint: 'trim' }, { cx: e.x, cy: top + jw / 2, cz: at + off, sx: e.w + jw * 2, sy: jw, sz: 0.02, paint: 'trim' });
    boxes.push({ cx: e.x - e.w / 2 + 0.01, cy: top / 2, cz: at, sx: 0.02, sy: top, sz: WALL, paint: 'trim' }, { cx: e.x + e.w / 2 - 0.01, cy: top / 2, cz: at, sx: 0.02, sy: top, sz: WALL, paint: 'trim' }, { cx: e.x, cy: top - 0.01, cz: at, sx: e.w, sy: 0.02, sz: WALL, paint: 'trim' });
    floors.push({ x0: e.x - e.w / 2, x1: e.x + e.w / 2, z0: at - WALL / 2 - 0.02, z1: at + WALL / 2 + 0.02, y: FLOOR_Y, surface: 'wood' });
  }
  // floor patches: one per room (its surface), the slab under the walls at the same height
  floors.push({ x0: inr.x0, x1: inr.x1, z0: inr.z0, z1: inr.z1, y: FLOOR_Y, surface: 'wood' });
  for (const q of p.rooms) { const s = FLOOR_OF[q.kind]; if (s) floors.push({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, y: FLOOR_Y, surface: s }); }
  const lamps = p.rooms.filter((q) => (q.x1 - q.x0) * (q.z1 - q.z0) > 5).map((q) => ({ x: (q.x0 + q.x1) / 2, y: ceiling - 0.05, z: (q.z0 + q.z1) / 2, room: q.id }));
  return { plan: p, boxes, colliders, floors, glass, lamps };
}
