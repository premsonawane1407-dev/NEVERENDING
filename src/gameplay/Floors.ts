/**
 * Floors that are not the terrain: the boards inside a house, a doorstep, a porch. Patches are oriented rectangles in the world with a
 * height and the surface they sound like. The ground under the feet is the highest patch that is not far above them (so a raised floor
 * becomes the ground once stepped onto); with no patch the terrain is the ground. Streamed: houses add theirs when they load and take
 * them away when they go.
 */
export type FloorSurface = 'wood' | 'tile' | 'concrete' | 'carpet';
export interface FloorRect { cx: number; cz: number; hx: number; hz: number; /** rotation about Y (radians): the patch's own x axis is (cos, sin) */ rot: number; y: number; surface: FloorSurface }
interface Entry extends FloorRect { cos: number; sin: number; order: number }

export class Floors {
  private readonly cells = new Map<number, Entry[]>();
  private order = 0;
  constructor(private readonly cell = 8) {}
  private key(ix: number, iz: number): number { return (ix + 32768) * 65536 + (iz + 32768); }
  add(r: FloorRect): Entry {
    const e: Entry = { ...r, cos: Math.cos(r.rot), sin: Math.sin(r.rot), order: this.order++ }; const ex = Math.abs(e.cos) * r.hx + Math.abs(e.sin) * r.hz, ez = Math.abs(e.sin) * r.hx + Math.abs(e.cos) * r.hz, s = this.cell;
    for (let ix = Math.floor((r.cx - ex) / s); ix <= Math.floor((r.cx + ex) / s); ix++) for (let iz = Math.floor((r.cz - ez) / s); iz <= Math.floor((r.cz + ez) / s); iz++) { const k = this.key(ix, iz); const a = this.cells.get(k) ?? []; a.push(e); this.cells.set(k, a); }
    return e;
  }
  remove(e: FloorRect): void { for (const [k, a] of this.cells) { const i = a.indexOf(e as Entry); if (i >= 0) { a.splice(i, 1); if (!a.length) this.cells.delete(k); } } }
  /**
   * The floor at (x, z) for someone whose feet are near `below` (the terrain there): the highest patch no more than `reach` above it; on a tie
   * of height the one added last (a room's tiles over the house's boards). Null where there is no patch.
   */
  at(x: number, z: number, below: number, reach = 0.6): Entry | null {
    const a = this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))); if (!a) return null; let best: Entry | null = null;
    for (const e of a) {
      const dx = x - e.cx, dz = z - e.cz, lx = dx * e.cos + dz * e.sin, lz = -dx * e.sin + dz * e.cos; if (Math.abs(lx) > e.hx || Math.abs(lz) > e.hz) continue;
      if (e.y > below + reach) continue; if (!best || e.y > best.y + 1e-4 || (Math.abs(e.y - best.y) <= 1e-4 && e.order > best.order)) best = e;
    }
    return best;
  }
}
