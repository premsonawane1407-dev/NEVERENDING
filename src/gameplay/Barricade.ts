/**
 * Blocking a door with furniture (plan stage 4d; the owner's directive, part 6: "door barricading", "pushing movable objects"). A door that
 * opens toward the player can be blocked from their side by dragging a low piece of furniture close by (a chair, a small table, a bench, a
 * nightstand, a chest of drawers) against it: the piece stands in the door's swing, so the door opens only a crack against it. She has to
 * throw her shoulder into it, three or four times, each a bang heard all through the house (the sound record), until it gives and the
 * piece is shoved aside. A door that opens away from the player cannot be held this way (she would pull it open), and so is not offered.
 * The player can move the piece away again.
 *
 * References: Amnesia: The Dark Descent and The Bunker (Frictional; physics furniture pushed against doors, monsters bashing through),
 * Resident Evil 2 (2019, boards nailed over windows that the zombies break through over several blows), Outlast (Red Barrels, a cabinet
 * pushed across a door); a person can drag a 15 to 40 kg chest a metre in about a second.
 */
import type { LabApp } from '../lab/LabApp';
import type { Movable } from '../world/interiors/Furnisher';
import type { DoorRec } from './Gameplay';

export const BLOCK = {
  /** how near the door the player and the piece must be (m) */ near: 2.2, pieceFrom: 3.2,
  /** how long the drag takes (s), how far in front of the door the piece ends (m beyond its half size) */ drag: 0.85, gap: 0.42,
  /** shoves it takes her to get through: light pieces, heavy ones */ shoves: 3, heavyShoves: 4,
  heavy: new Set(['drawer_cabinet', 'ClassicConsole_01', 'painted_wooden_cabinet', 'WoodenTable_01', 'dining_table', 'vintage_wooden_drawer_01']),
};

export interface Barricade {
  /** for sound and the rest: a door blocked ('block'), cleared by the player ('clear'), forced by her ('shove', and 'gave' at the last) */
  onChange?: (what: 'block' | 'clear' | 'shove' | 'gave', doorId: string) => void;
  frame(dt: number): void;
}

interface Placed { piece: Movable; from: { x: number; z: number }; to: { x: number; z: number }; t: number }

export function createBarricade(app: LabApp): Barricade | null {
  const lab = app.lab, gp = lab.gameplay, furnisher = lab.furnisher; if (!furnisher) return null;
  const placed = new Map<string, Placed>(), offered = new Set<string>();
  let scan = 0;
  /** the closed door's middle, its normal, and which side (+1/-1 along the normal) it swings into */
  const geom = (r: DoorRec): { mx: number; mz: number; nx: number; nz: number; swing: number } => {
    const s = r.door.spec, mx = s.hx + Math.cos(s.closedAt) * s.width / 2, mz = s.hz + Math.sin(s.closedAt) * s.width / 2, nx = -Math.sin(s.closedAt), nz = Math.cos(s.closedAt);
    const a = s.closedAt + s.swing * 0.8, ox = s.hx + Math.cos(a) * s.width / 2 - mx, oz = s.hz + Math.sin(a) * s.width / 2 - mz;
    return { mx, mz, nx, nz, swing: Math.sign(ox * nx + oz * nz) || 1 };
  };
  const extent = (m: Movable, nx: number, nz: number): number => { const b = m.col; if (b.kind !== 'box') return 0.4; return Math.abs(nx * b.cos + nz * b.sin) * b.hx + Math.abs(-nx * b.sin + nz * b.cos) * b.hz; };
  /** the pieces on the side the door opens to, near enough to drag over, nearest the player first */
  const pieces = (g: ReturnType<typeof geom>): Movable[] => {
    const p = app.play.player, box = (m: Movable): { cx: number; cz: number } => m.col as unknown as { cx: number; cz: number };
    return furnisher.movables(g.mx, g.mz, BLOCK.pieceFrom).filter((m) => m.col.kind === 'box' && ((box(m).cx - g.mx) * g.nx + (box(m).cz - g.mz) * g.nz) * g.swing > 0.2 && ![...placed.values()].some((q) => q.piece === m))
      .sort((a, b) => Math.hypot(box(a).cx - p.x, box(a).cz - p.z) - Math.hypot(box(b).cx - p.x, box(b).cz - p.z));
  };
  const block = (r: DoorRec): void => {
    const id = r.door.spec.id; if (gp.blocks.has(id) || r.door.open || r.door.locked) return;
    const g = geom(r), side = g.swing, piece = pieces(g)[0];
    if (!piece || piece.col.kind !== 'box') { gp.onNote?.('Nothing here to push against it'); return; }
    const e = extent(piece, g.nx, g.nz) + BLOCK.gap, to = { x: g.mx + g.nx * side * e, z: g.mz + g.nz * side * e };
    placed.set(id, { piece, from: { x: piece.col.cx, z: piece.col.cz }, to, t: 0 });
    gp.blocks.set(id, { body: { x: g.mx + g.nx * side * 0.45, z: g.mz + g.nz * side * 0.45, r: 0.3 }, shoves: BLOCK.heavy.has(piece.model) ? BLOCK.heavyShoves : BLOCK.shoves, nx: g.nx * side, nz: g.nz * side });
    gp.sounds.emit('disturb', g.mx, g.mz, 0.45, true, 0.8); api.onChange?.('block', id);
  };
  const clear = (r: DoorRec): void => {
    const id = r.door.spec.id, q = placed.get(id); if (!q) return; gp.blocks.delete(id);
    placed.set(id, { piece: q.piece, from: { ...q.to }, to: q.from, t: 0 }); clearing.add(id);
    gp.sounds.emit('disturb', q.to.x, q.to.z, 0.4, true, 0.7); api.onChange?.('clear', id);
  };
  const clearing = new Set<string>();
  gp.onForced = (id, gave) => {
    api.onChange?.(gave ? 'gave' : 'shove', id); const q = placed.get(id); if (!q) return;
    const b = gp.blocks.get(id), nx = b?.nx ?? 0, nz = b?.nz ?? 0;
    if (gave) {                                                                                 // it gives: the piece goes skidding aside, toward the hinge, out of the doorway
      const r = gp.doors.get(id), g = r ? geom(r) : null, ax = g ? g.nx * g.swing : 0, az = g ? g.nz * g.swing : 0, sp = r?.door.spec, tx = sp ? Math.cos(sp.closedAt) : 0, tz = sp ? Math.sin(sp.closedAt) : 0;
      placed.set(id, { piece: q.piece, from: { ...q.to }, to: { x: q.to.x + ax * 1.1 - tx * 0.45, z: q.to.z + az * 1.1 - tz * 0.45 }, t: 0 }); clearing.add(id);
    }
    else furnisher.slide(q.piece, q.to.x += nx * 0.12, q.to.z += nz * 0.12);                       // shoved a hand's breadth into the room each time
  };
  const api: Barricade = {
    frame(dt) {
      for (const [id, q] of placed) {                                                         // dragging: eased, a person's pull
        if (q.t >= 1) continue; q.t = Math.min(1, q.t + dt / BLOCK.drag); const k = q.t * q.t * (3 - 2 * q.t);
        furnisher.slide(q.piece, q.from.x + (q.to.x - q.from.x) * k, q.from.z + (q.to.z - q.from.z) * k);
        if (q.t >= 1 && clearing.has(id)) { placed.delete(id); clearing.delete(id); }
      }
      scan -= dt; if (scan > 0) return; scan = 0.4;
      const p = app.play.player, keep = new Set<string>();
      for (const r of gp.doors.values()) {
        const g = geom(r), d = Math.hypot(g.mx - p.x, g.mz - p.z); if (d > BLOCK.near || r.door.locked) continue;
        const side = Math.sign((p.x - g.mx) * g.nx + (p.z - g.mz) * g.nz); if (side !== g.swing) continue;   // it must open toward the player to be held from their side
        const id = r.door.spec.id, item = `block:${id}`; keep.add(item); if (offered.has(item)) continue; offered.add(item);
        gp.interactions.add({ id: item, x: g.mx + g.nx * side * 0.3, y: r.door.spec.y + 0.55, z: g.mz + g.nz * side * 0.3, reach: 1.7,
          label: () => (gp.blocks.has(id) && placed.has(id) ? 'Unblock' : !r.door.open && !placed.has(id) && pieces(g).length ? 'Block the door' : null),
          use: () => (gp.blocks.has(id) ? clear(r) : block(r)) });
      }
      for (const id of [...offered]) if (!keep.has(id)) { gp.interactions.remove(id); offered.delete(id); }
    },
  };
  return api;
}
