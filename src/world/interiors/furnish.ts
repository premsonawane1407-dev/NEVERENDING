/**
 * Where the furniture goes in a walk-in house (pure: plan in, placed items out, house frame, seeded per house so a house is furnished the
 * same every visit). The rules are those of ordinary American rooms (references in docs/EXPANSION/STAGE1_HOUSES.md, "Furniture"):
 *   - big pieces stand with their backs to a wall, never across a doorway or in a door's swing, and only low pieces go under a window;
 *   - a living room is a sofa against the longest free wall, a coffee table about 45 cm in front of it (the usual 14 to 18 in), an armchair
 *     or rocker at its end, the television across from the sofa, a bookshelf;
 *   - a dining room is a table in the middle with chairs round it (about 90 cm clear behind each chair) and a sideboard on a wall;
 *   - a kitchen is the stove and cabinets in a run along one wall, a tall cupboard, a chair;
 *   - a bedroom is the bed with its head to the wall facing the door, a nightstand by the head, a chest of drawers;
 *   - a study is a desk with its chair, a bookshelf; a hall a bench or a tall clock; a bath shelves and a mirror.
 * Abandoned houses (high neglect) have pieces missing, pushed askew or knocked over, and rubbish on the floor.
 * Model sizes come from furniture.data.ts (written by tools/assets/furniture.mjs). Every model's front faces its own +z.
 */
import { mulberry32 } from '../../core/Rng';
import { FURNITURE_SIZE } from './furniture.data';
import { PART, type Plan, type Room } from './plans';
import type { WindowRect } from '../House';

export interface Placed {
  model: string; x: number; y: number; z: number; /** rotation about Y (model +z turned to (sin, cos)) */ ry: number;
  /** tipped over (radians about the model's own x axis) */ tip?: number;
  /** a collision box (house frame) for pieces big enough to walk into; `tall` ones also block sight */ box?: { cx: number; cz: number; hx: number; hz: number; rot: number; tall: boolean };
  room: string;
}
interface Rect { x0: number; z0: number; x1: number; z1: number }
interface Edge { room: Room; /** fixed coordinate of the wall face */ at: number; axis: 'x' | 'z'; a: number; b: number; /** unit vector into the room */ ix: number; iz: number; len: number }

/** Story objects (src/story) placed with the furniture: their sizes, by model name ('evidence:<id>'). */
const STORY_SIZE = new Map<string, { w: number; h: number; d: number; y0: number }>();
const size = (m: string): { w: number; h: number; d: number; y0: number } => STORY_SIZE.get(m) ?? FURNITURE_SIZE[m] ?? { w: 0.5, h: 0.5, d: 0.5, y0: 0 };
/** Something the story leaves in a house (src/story/evidence.ts): its size, the rooms it belongs in (first is likeliest), on a surface or a wall. */
export interface StoryItem { model: string; w: number; h: number; d: number; rooms: string[]; on: 'surface' | 'wall' }
/** Pieces whose tops things are left on (tables, chests, desks, counters). */
export const SURFACES = new Set(['round_wooden_table_02', 'CoffeeTable_01', 'coffee_table_round_01', 'side_table_01', 'dining_table', 'WoodenTable_01', 'ClassicConsole_01', 'ClassicNightstand_01', 'painted_wooden_nightstand', 'metal_office_desk', 'painted_wooden_cabinet', 'painted_wooden_bench']);
const overlap = (p: Rect, q: Rect, m = 0): boolean => p.x0 < q.x1 + m && p.x1 > q.x0 - m && p.z0 < q.z1 + m && p.z1 > q.z0 - m;

/** The footprint of a model placed at (x, z) turned by ry (only quarter turns are used for wall pieces; others use the bounding square). */
function foot(m: string, x: number, z: number, ry: number): Rect {
  const s = size(m), q = Math.abs(Math.sin(ry)) > 0.7, hw = (q ? s.d : s.w) / 2, hd = (q ? s.w : s.d) / 2; const off = Math.abs(Math.sin(ry * 2)) > 0.2 ? Math.max(s.w, s.d) / 2 : 0;
  return off ? { x0: x - off, x1: x + off, z0: z - off, z1: z + off } : { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
}

/**
 * `use` 'restaurant': the house is Marlowe's (src/story, place B), a restaurant in a converted house as small towns have them: its front rooms
 * are a dining room of tables for two (80 cm rounds, the usual two-top, about 1.2 m between them for the waiters, a candle on each), the hall
 * has the host stand with the reservation book and the wine, the kitchen and the back rooms are as they were.
 * `use` 'final': his house (src/story/FinalRoom.ts, place E): its dining room (else its living room) holds only a table for two laid with a
 * candle, the chairs facing across it, and a console against the wall; the story's 'final' pieces are left on that table.
 */
export function furnish(p: Plan, windows: WindowRect[], key: number, neglect: number, story: readonly StoryItem[] = [], use: 'home' | 'restaurant' | 'final' = 'home'): Placed[] {
  const rnd = mulberry32((key ^ 0x5bd1e995) >>> 0), out: Placed[] = [], taken: Rect[] = [], half = PART / 2 + 0.01;
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]!;
  // keep-out: in front of and behind every doorway (a metre deep, a door's width plus a hand each side), so no piece blocks a way through or a swing
  const keep: Rect[] = [];
  for (const o of [...p.openings, ...p.exits]) { const w = o.w / 2 + 0.25, d = o.door ? Math.max(1.0, o.w + 0.1) : 0.7; keep.push(o.axis === 'x' ? { x0: o.x - w, x1: o.x + w, z0: o.z - d, z1: o.z + d } : { x0: o.x - d, x1: o.x + d, z0: o.z - w, z1: o.z + w }); }
  const windowSpans = windows.filter((w) => w.y - w.h / 2 < p.ceiling).map((w) => ({ w, side: Math.abs(w.ry) < 0.1 ? 'front' : Math.abs(Math.abs(w.ry) - Math.PI) < 0.1 ? 'back' : w.ry < 0 ? 'left' : 'right', sill: w.y - w.h / 2 }));
  const edgesOf = (q: Room): Edge[] => {
    const inset = (_v: number, outer: boolean): number => (outer ? 0 : half);
    const ox0 = Math.abs(q.x0 - p.inner.x0) < 1e-6, ox1 = Math.abs(q.x1 - p.inner.x1) < 1e-6, oz0 = Math.abs(q.z0 - p.inner.z0) < 1e-6, oz1 = Math.abs(q.z1 - p.inner.z1) < 1e-6;
    const x0 = q.x0 + inset(q.x0, ox0), x1 = q.x1 - inset(q.x1, ox1), z0 = q.z0 + inset(q.z0, oz0), z1 = q.z1 - inset(q.z1, oz1);
    return [
      { room: q, at: z1, axis: 'x', a: x0, b: x1, ix: 0, iz: -1, len: x1 - x0 }, { room: q, at: z0, axis: 'x', a: x0, b: x1, ix: 0, iz: 1, len: x1 - x0 },
      { room: q, at: x1, axis: 'z', a: z0, b: z1, ix: -1, iz: 0, len: z1 - z0 }, { room: q, at: x0, axis: 'z', a: z0, b: z1, ix: 1, iz: 0, len: z1 - z0 },
    ];
  };
  const inner = (q: Room): Rect => ({ x0: q.x0 + half, x1: q.x1 - half, z0: q.z0 + half, z1: q.z1 - half });
  /** under a window on this wall at u? (only pieces lower than its sill may stand there) */
  const underWindow = (e: Edge, u0: number, u1: number, h: number): boolean => {
    for (const s of windowSpans) {
      const onWall = e.axis === 'x' ? (s.side === 'front' && Math.abs(e.at - p.inner.z1) < 0.05) || (s.side === 'back' && Math.abs(e.at - p.inner.z0) < 0.05) : (s.side === 'right' && Math.abs(e.at - p.inner.x1) < 0.05) || (s.side === 'left' && Math.abs(e.at - p.inner.x0) < 0.05);
      if (!onWall) continue; const c = e.axis === 'x' ? s.w.x : s.w.z; if (u1 > c - s.w.w / 2 - 0.05 && u0 < c + s.w.w / 2 + 0.05 && h > s.sill - 0.05) return true;
    }
    return false;
  };
  const fits = (r: Rect, room: Room): boolean => { const b = inner(room); if (r.x0 < b.x0 - 1e-6 || r.x1 > b.x1 + 1e-6 || r.z0 < b.z0 - 1e-6 || r.z1 > b.z1 + 1e-6) return false; return !keep.some((k) => overlap(r, k)) && !taken.some((t) => overlap(r, t, 0.04)); };
  const put = (model: string, x: number, z: number, ry: number, room: Room, opts: { y?: number; collide?: boolean; tip?: number } = {}): Placed => {
    const s = size(model), r = foot(model, x, z, ry); taken.push(r);
    const it: Placed = { model, x, y: (opts.y ?? 0) - s.y0, z, ry, room: room.id, ...(opts.tip ? { tip: opts.tip } : {}) };
    if (opts.collide !== false && s.h > 0.35 && Math.max(s.w, s.d) > 0.35) it.box = { cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, hx: (r.x1 - r.x0) / 2, hz: (r.z1 - r.z0) / 2, rot: 0, tall: s.h > 1.6 };
    out.push(it); return it;
  };
  /** Stand `model` with its back to one of the room's walls, the wall chosen by `rank` (longest free first by default). */
  const againstWall = (model: string, room: Room, opts: { prefer?: (e: Edge) => number; gap?: number; tries?: number } = {}): Placed | null => {
    const s = size(model), es = edgesOf(room).sort((e, f) => (opts.prefer ? opts.prefer(f) - opts.prefer(e) : f.len - e.len));
    for (const e of es) {
      if (e.len < s.w + 0.1) continue; const ry = Math.atan2(e.ix, e.iz), n = Math.max(1, opts.tries ?? 9);
      const order = Array.from({ length: n }, (_, i) => (n === 1 ? 0.5 : i / (n - 1))).sort(() => rnd() - 0.5);
      for (const t of order) {
        const u = e.a + s.w / 2 + 0.03 + t * (e.len - s.w - 0.06), back = s.d / 2 + (opts.gap ?? 0.05);
        const x = e.axis === 'x' ? u : e.at + e.ix * back, z = e.axis === 'x' ? e.at + e.iz * back : u;
        if (underWindow(e, u - s.w / 2, u + s.w / 2, s.h)) continue;
        if (!fits(foot(model, x, z, ry), room)) continue;
        return put(model, x, z, ry, room);
      }
    }
    return null;
  };
  /** A piece in front of another (a coffee table before a sofa), `dist` metres from its front edge. */
  const inFront = (model: string, of: Placed, dist: number, room: Room): Placed | null => {
    const so = size(of.model), s = size(model), fx = Math.sin(of.ry), fz = Math.cos(of.ry), k = so.d / 2 + dist + s.d / 2, x = of.x + fx * k, z = of.z + fz * k;
    return fits(foot(model, x, z, of.ry), room) ? put(model, x, z, of.ry, room) : null;
  };
  /** Beside another, along its wall (a nightstand by a bed's head, an armchair at a sofa's end), turned `turn` from its facing. */
  const beside = (model: string, of: Placed, room: Room, turn = 0, along = 0): Placed | null => {
    const so = size(of.model), s = size(model), rx = Math.cos(of.ry), rz = -Math.sin(of.ry), fx = Math.sin(of.ry), fz = Math.cos(of.ry);
    for (const side of rnd() < 0.5 ? [1, -1] : [-1, 1]) {
      const k = so.w / 2 + 0.08 + s.w / 2, x = of.x + rx * k * side + fx * (along + (s.d - so.d) / 2), z = of.z + rz * k * side + fz * (along + (s.d - so.d) / 2), ry = of.ry + turn * side;
      if (fits(foot(model, x, z, ry), room)) return put(model, x, z, ry, room);
    }
    return null;
  };
  const onTop = (model: string, of: Placed, room: Room, dx = 0): Placed => { const so = size(of.model), rx = Math.cos(of.ry), rz = -Math.sin(of.ry); const it: Placed = { model, x: of.x + rx * dx, y: of.y + size(of.model).y0 + so.h - size(model).y0, z: of.z + rz * dx, ry: of.ry + (rnd() - 0.5) * 0.6, room: room.id }; out.push(it); return it; };
  const onWall = (model: string, room: Room, y: number): Placed | null => {
    const s = size(model), es = edgesOf(room).sort(() => rnd() - 0.5);
    for (const e of es) { if (e.len < s.w + 0.4) continue; const u = e.a + 0.2 + s.w / 2 + rnd() * (e.len - s.w - 0.4); if (underWindow(e, u - s.w / 2 - 0.1, u + s.w / 2 + 0.1, 3)) continue;
      const nearDoor = keep.some((k) => (e.axis === 'x' ? u > k.x0 - s.w / 2 && u < k.x1 + s.w / 2 && e.at > k.z0 && e.at < k.z1 : u > k.z0 - s.w / 2 && u < k.z1 + s.w / 2 && e.at > k.x0 && e.at < k.x1)); if (nearDoor) continue;
      const back = s.d / 2 + 0.01, x = e.axis === 'x' ? u : e.at + e.ix * back, z = e.axis === 'x' ? e.at + e.iz * back : u; const it: Placed = { model, x, y: y - s.y0 - s.h / 2, z, ry: Math.atan2(e.ix, e.iz), room: room.id }; out.push(it); return it; }
    return null;
  };
  const doorFacing = (room: Room) => (e: Edge): number => { // walls the room's doorway looks at score higher (a bed faces the door)
    let best = 0; for (const o of [...p.openings, ...p.exits]) { const inRoom = o.x >= room.x0 - 0.2 && o.x <= room.x1 + 0.2 && o.z >= room.z0 - 0.2 && o.z <= room.z1 + 0.2; if (!inRoom) continue; const d = e.axis === 'x' ? Math.abs(e.at - o.z) : Math.abs(e.at - o.x); best = Math.max(best, d); }
    return best + e.len * 0.1;
  };
  const skip = (base: number): boolean => rnd() < base + neglect * 0.35;      // abandoned houses: things gone

  /** A table for two with its two chairs facing across it and a candle on it; false if the set does not fit at (x, z). */
  const twoTop = (x: number, z: number, ry: number, room: Room): boolean => {
    const t = 'round_wooden_table_02', ch = 'dining_chair_02', ts = size(t), cs = size(ch), off = ts.d / 2 + cs.d / 2 - 0.14, fx = Math.sin(ry), fz = Math.cos(ry);
    const set = { x0: x - Math.abs(fx) * (off + cs.d / 2) - Math.abs(fz) * ts.w / 2, x1: x + Math.abs(fx) * (off + cs.d / 2) + Math.abs(fz) * ts.w / 2, z0: z - Math.abs(fz) * (off + cs.d / 2) - Math.abs(fx) * ts.w / 2, z1: z + Math.abs(fz) * (off + cs.d / 2) + Math.abs(fx) * ts.w / 2 };
    if (!fits(set, room)) return false;
    const table = put(t, x, z, ry, room); taken.pop(); taken.push(set);
    for (const side of [-1, 1]) put(ch, x + fx * off * side, z + fz * off * side, ry + (side > 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.12, room, { collide: true });
    for (let i = 0; i < 2; i++) taken.pop();                                         // (the chairs are inside the set's footprint, already taken)
    onTop('wooden_candlestick', table, room, (rnd() - 0.5) * 0.1); return true;
  };
  const area = (q: Room): number => (q.x1 - q.x0) * (q.z1 - q.z0);
  const finalRoom = use !== 'final' ? null : p.rooms.find((q) => q.kind === 'dining') ?? p.rooms.find((q) => q.kind === 'living') ?? [...p.rooms].filter((q) => q.kind !== 'hall').sort((a, b) => area(b) - area(a))[0] ?? null;
  for (const room of p.rooms) {
    const r = inner(room), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    if (room === finalRoom) {
      const long = r.x1 - r.x0 >= r.z1 - r.z0, ry = long ? Math.PI / 2 : 0;          // the chairs along the room's long way, the table in its middle
      for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.5, 0.5], [-0.5, -0.5]] as const) if (twoTop(cx + dx, cz + dz, ry, room) || twoTop(cx + dx, cz + dz, ry + Math.PI / 2, room)) break;
      againstWall('ClassicConsole_01', room);
      continue;
    }
    if (use === 'restaurant' && (room.kind === 'living' || room.kind === 'dining')) {
      // tables for two in rows, 1.2 m apart (a waiter passes between the chairs), the chairs across the room's short way
      const long = r.x1 - r.x0 >= r.z1 - r.z0, ry = long ? 0 : Math.PI / 2, stepA = 1.95, stepB = 2.1;
      const nA = Math.max(1, Math.floor(((long ? r.x1 - r.x0 : r.z1 - r.z0) - 0.6) / stepA)), nB = Math.max(1, Math.floor(((long ? r.z1 - r.z0 : r.x1 - r.x0) - 0.4) / stepB));
      for (let a = 0; a < nA; a++) for (let b = 0; b < nB; b++) {
        const ua = (a - (nA - 1) / 2) * stepA, ub = (b - (nB - 1) / 2) * stepB, x = cx + (long ? ua : ub), z = cz + (long ? ub : ua);
        twoTop(x, z, ry + Math.PI / 2, room) || twoTop(x, z, ry, room);
      }
      if (!skip(0.3)) onWall(pick(['hanging_picture_frame_01', 'hanging_picture_frame_02']), room, 1.6);
      continue;
    }
    if (use === 'restaurant' && room.kind === 'hall') {
      const stand = againstWall('ClassicConsole_01', room, { tries: 7 }); if (stand) onTop('wine_bottles_01', stand, room, 0.42);   // the host stand: the book on it, the wine at one end
      onWall(pick(['hanging_picture_frame_01', 'hanging_picture_frame_02']), room, 1.6);
      continue;
    }
    if (room.kind === 'living') {
      const sofa = againstWall(pick(['Sofa_01', 'sofa_02']), room);
      if (sofa) { inFront(pick(['CoffeeTable_01', 'coffee_table_round_01']), sofa, 0.42, room); if (!skip(0.1)) { const ch = pick(['ArmChair_01', 'Rockingchair_01']); beside(ch, sofa, room, -0.5, 0.35) ?? beside(ch, sofa, room, 0, 0) ?? againstWall(ch, room); } if (!skip(0.3)) beside('side_table_01', sofa, room); }
      const tv = againstWall(rnd() < 0.5 ? 'ClassicConsole_01' : 'side_table_01', room, { prefer: (e) => (sofa ? -Math.abs((e.ix * Math.sin(sofa.ry) + e.iz * Math.cos(sofa.ry)) + 1) : 0) });
      if (tv && !skip(0.15)) onTop(pick(['Television_01', 'television_02']), tv, room);
      if (!skip(0.2)) againstWall('wooden_bookshelf_worn', room);
      if (!skip(0.3)) onWall(pick(['hanging_picture_frame_01', 'hanging_picture_frame_02']), room, 1.55);
      if (!skip(0.4)) onWall('wall_clock', room, 1.9);
    } else if (room.kind === 'dining') {
      const t = 'dining_table', s = size(t), along = r.x1 - r.x0 >= r.z1 - r.z0, ry = along ? 0 : Math.PI / 2;
      const spots = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]].map(([dx, dz]) => [cx + dx!, cz + dz!] as const).filter(([x, z]) => fits(foot(t, x, z, ry), room));
      if ((along ? r.x1 - r.x0 : r.z1 - r.z0) > s.w + 0.9 && (along ? r.z1 - r.z0 : r.x1 - r.x0) > s.d + 1.0 && spots.length) {
        const [tx, tz] = spots[0]!; const table = put(t, tx, tz, ry, room); const cx = tx, cz = tz; const rx = Math.cos(ry), rz = -Math.sin(ry), fx = Math.sin(ry), fz = Math.cos(ry), cs = size('dining_chair_02');
        for (const side of [-1, 1]) for (const k of [-0.5, 0.5]) { if (skip(0.05)) continue; const off = s.d / 2 + cs.d / 2 - 0.12, x = cx + rx * k * s.w * 0.55 + fx * off * side, z = cz + rz * k * s.w * 0.55 + fz * off * side;
          const knocked = rnd() < neglect * 0.25; put('dining_chair_02', x, z, ry + (side > 0 ? Math.PI : 0) + (rnd() - 0.5) * (0.15 + neglect * 0.6), room, knocked ? { tip: Math.PI / 2 * (rnd() < 0.5 ? 1 : -1), collide: true } : {}); }
        void table;
      }
      if (!skip(0.1)) againstWall('ClassicConsole_01', room);
      if (!skip(0.3)) onWall(pick(['hanging_picture_frame_01', 'hanging_picture_frame_02']), room, 1.6);
    } else if (room.kind === 'kitchen') {
      const stove = againstWall('electric_stove', room); if (stove) { if (!skip(0.3)) onTop(pick(['pot_enamel_01', 'vintage_electric_kettle']), stove, room, (rnd() - 0.5) * 0.2); const cab = beside('painted_wooden_cabinet', stove, room); if (cab && !skip(0.4)) onTop('vintage_electric_kettle', cab, room, 0.3); }
      if (!skip(0.15)) againstWall('painted_wooden_cabinet_02', room);
      if (!skip(0.35)) againstWall('painted_wooden_shelves', room);
      if (!skip(0.3)) { const x = cx + (rnd() - 0.5) * 0.6, z = cz + (rnd() - 0.5) * 0.6, knocked = rnd() < neglect * 0.4; if (fits(foot('painted_wooden_chair_01', x, z, 0), room)) put('painted_wooden_chair_01', x, z, rnd() * 6.28, room, knocked ? { tip: Math.PI / 2 } : {}); }
    } else if (room.kind === 'bedroom') {
      const bed = againstWall(pick(['old_bed_frame', 'old_bed_frame', 'vintage_day_bed']), room, { prefer: doorFacing(room), gap: 0.05 });
      if (bed) { const ns = beside(pick(['ClassicNightstand_01', 'painted_wooden_nightstand']), bed, room, 0, -(size(bed.model).d / 2 - 0.3)); if (ns && !skip(0.3)) onTop('alarm_clock_01', ns, room); }
      if (!skip(0.1)) { const dr = againstWall('drawer_cabinet', room); if (dr && !skip(0.5)) onTop('standing_picture_frame_01', dr, room, 0.3); }
      if (!skip(0.4)) onWall('ornate_mirror_01', room, 1.5);
    } else if (room.kind === 'study') {
      const desk = againstWall('metal_office_desk', room) ?? againstWall('WoodenTable_01', room);
      if (desk && !skip(0.15)) { const f = size(desk.model).d / 2 + 0.12, x = desk.x + Math.sin(desk.ry) * f, z = desk.z + Math.cos(desk.ry) * f; put('GreenChair_01', x, z, desk.ry + Math.PI + (rnd() - 0.5) * 0.5, room, { collide: false }); }   // (pulled up to the desk: it stands partly under it)
      if (!skip(0.2)) againstWall('wooden_bookshelf_worn', room);
      if (!skip(0.5)) againstWall('vintage_day_bed', room);
    } else if (room.kind === 'hall') {
      if (!skip(0.3)) againstWall(pick(['vintage_grandfather_clock_01', 'painted_wooden_bench']), room, { tries: 5 });
      if (!skip(0.4)) onWall(pick(['hanging_picture_frame_01', 'hanging_picture_frame_02']), room, 1.6);
    } else if (room.kind === 'bath') {
      if (!skip(0.2)) againstWall('painted_wooden_shelves', room);
      if (!skip(0.3)) onWall('ornate_mirror_01', room, 1.5);
    }
    // rubbish on the floor of an abandoned house: boxes, bags, cans
    const junk = Math.round(neglect * 4 * (0.5 + rnd()));
    for (let i = 0; i < junk; i++) { const m = pick(['cardboard_box_01', 'trashbag', 'can_rusted', 'can_rusted']), x = r.x0 + 0.3 + rnd() * (r.x1 - r.x0 - 0.6), z = r.z0 + 0.3 + rnd() * (r.z1 - r.z0 - 0.6), ry = rnd() * 6.28;
      if (fits(foot(m, x, z, ry), room)) put(m, x, z, ry, room, { collide: m !== 'can_rusted', ...(m === 'can_rusted' && rnd() < 0.6 ? { tip: Math.PI / 2 } : {}) }); }
  }
  // the story's objects: left on a table, a chest or a desk in the room they belong to (not on top of what is already there), or hung on a wall
  const tops: Rect[] = [];
  const topOf = (it: Placed): number => it.y + size(it.model).y0 + size(it.model).h;
  for (const it of out) if (!SURFACES.has(it.model) && out.some((sf) => SURFACES.has(sf.model) && Math.abs(it.y + size(it.model).y0 - topOf(sf)) < 0.03)) tops.push(foot(it.model, it.x, it.z, it.ry));
  const roomKind = (id: string): string => (finalRoom && id === finalRoom.id ? 'final' : p.rooms.find((q) => q.id === id)?.kind ?? '');   // (the story's 'final' pieces go on the table for two)
  for (const s of story) {
    STORY_SIZE.set(s.model, { w: s.w, h: s.h, d: s.d, y0: 0 });
    const rooms = [...s.rooms, ...p.rooms.map((q) => q.kind)];
    if (s.on === 'wall') { for (const k of rooms) { const room = p.rooms.find((q) => q.kind === k); if (room && onWall(s.model, room, 1.45)) break; } continue; }
    let done = false;
    for (const k of rooms) {
      if (done) break;
      for (const sf of out.filter((it) => SURFACES.has(it.model) && !it.tip && roomKind(it.room) === k)) {
        const so = size(sf.model), rx = Math.cos(sf.ry), rz = -Math.sin(sf.ry), fx = Math.sin(sf.ry), fz = Math.cos(sf.ry);
        for (const [a, b] of [[0, 0.05], [-0.28, 0.05], [0.28, 0.05], [-0.15, -0.1], [0.15, -0.1]] as const) {
          const x = sf.x + rx * a * so.w + fx * b * so.d, z = sf.z + rz * a * so.w + fz * b * so.d, ry = sf.ry + (rnd() - 0.5) * 0.9, r = foot(s.model, x, z, ry);
          const inside = Math.abs((x - sf.x) * rx + (z - sf.z) * rz) + Math.max(s.w, s.d) / 2 < so.w / 2 && Math.abs((x - sf.x) * fx + (z - sf.z) * fz) + Math.max(s.w, s.d) / 2 < so.d / 2 + 0.02;
          if (!inside || tops.some((t) => overlap(r, t, 0.02))) continue;
          tops.push(r); out.push({ model: s.model, x, y: topOf(sf), z, ry, room: sf.room }); done = true; break;
        }
        if (done) break;
      }
    }
    if (!done) for (const k of rooms) { const room = p.rooms.find((q) => q.kind === k); if (room && againstWall(s.model, room, { gap: 0.2 })) break; }   // no free surface: on the floor by a wall, as if dropped
  }
  return out;
}

