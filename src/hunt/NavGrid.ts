/**
 * Path finding for a walking person over the game's 2-D collision (the same solids the player is stopped by): a small occupancy grid around the mover
 * and its goal, A* over it, then the path is pulled straight where nothing is in the way. Built on demand (a few times a second), no preprocessing,
 * so it works in the streamed city wherever she happens to be.
 */
import type { CollisionWorld, Collider } from '../physics/Collision2D';

export interface Point { x: number; z: number }
export interface Path { points: Point[]; /** false: the goal could not be reached; the points lead as near to it as possible */ reached: boolean }
export interface NavOptions { /** grid spacing, m */ cell?: number; /** half the window's side, m */ half?: number; /** the mover's radius, m */ radius?: number; /** colliders the mover can get through (a door she can open) */ pass?: (c: Collider) => boolean }

export class NavGrid {
  readonly n: number; readonly blocked: Uint8Array;
  constructor(readonly x0: number, readonly z0: number, readonly cell: number, half: number) { this.n = Math.ceil((half * 2) / cell); this.blocked = new Uint8Array(this.n * this.n); }
  col(x: number): number { return Math.floor((x - this.x0) / this.cell); }
  row(z: number): number { return Math.floor((z - this.z0) / this.cell); }
  inside(i: number, j: number): boolean { return i >= 0 && j >= 0 && i < this.n && j < this.n; }
  free(i: number, j: number): boolean { return this.inside(i, j) && this.blocked[j * this.n + i] === 0; }
  centre(i: number, j: number): Point { return { x: this.x0 + (i + 0.5) * this.cell, z: this.z0 + (j + 0.5) * this.cell }; }

  /** Mark every cell whose centre is closer than `radius` to the collider. */
  stamp(c: Collider, radius: number): void {
    let ex: number, ez: number, cx: number, cz: number;
    if (c.kind === 'circle') { cx = c.x; cz = c.z; ex = ez = c.r + radius; }
    else { cx = c.cx; cz = c.cz; ex = Math.abs(c.cos) * c.hx + Math.abs(c.sin) * c.hz + radius; ez = Math.abs(c.sin) * c.hx + Math.abs(c.cos) * c.hz + radius; }
    const i0 = Math.max(0, this.col(cx - ex)), i1 = Math.min(this.n - 1, this.col(cx + ex)), j0 = Math.max(0, this.row(cz - ez)), j1 = Math.min(this.n - 1, this.row(cz + ez));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.x0 + (i + 0.5) * this.cell, pz = this.z0 + (j + 0.5) * this.cell;
      if (distanceTo(c, px, pz) < radius) this.blocked[j * this.n + i] = 1;
    }
  }

  /** Nothing solid on the straight line between two points (sampled finer than a cell). */
  clear(a: Point, b: Point): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let k = 0; k <= steps; k++) { const t = k / steps; if (!this.free(this.col(a.x + (b.x - a.x) * t), this.row(a.z + (b.z - a.z) * t))) return false; }
    return true;
  }

  /** The nearest free cell to (i, j), searching outward ring by ring; null when there is none within `max` rings. */
  nearestFree(i: number, j: number, max = 8): [number, number] | null {
    if (this.free(i, j)) return [i, j];
    for (let r = 1; r <= max; r++) {
      let best: [number, number] | null = null, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !this.free(i + di, j + dj)) continue;
        const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i + di, j + dj]; }
      }
      if (best) return best;
    }
    return null;
  }
}

/** Distance from a point to a collider's surface (0 inside). */
export function distanceTo(c: Collider, x: number, z: number): number {
  if (c.kind === 'circle') return Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r);
  const dx = x - c.cx, dz = z - c.cz, lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;   // the same box frame as CollisionWorld.resolve
  return Math.hypot(Math.max(0, Math.abs(lx) - c.hx), Math.max(0, Math.abs(lz) - c.hz));
}

export function buildNav(world: CollisionWorld, from: Point, to: Point, o: NavOptions = {}): NavGrid {
  const cell = o.cell ?? 0.4, half = o.half ?? 28, radius = o.radius ?? 0.32;
  // the window sits between the two, but never so far toward the goal that the mover falls outside it
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), k = d < 1e-6 ? 0 : Math.min(d / 2, half * 0.8) / d;
  const cx = from.x + dx * k, cz = from.z + dz * k;
  const g = new NavGrid(cx - half, cz - half, cell, half);
  for (const c of world.query(cx, cz, half * 1.42)) if (!o.pass?.(c)) g.stamp(c, radius);
  return g;
}

/** A* (8 directions, no corner cutting), then string-pulled. */
export function findPath(g: NavGrid, from: Point, to: Point): Path {
  const n = g.n, start = g.nearestFree(clampCell(g.col(from.x), n), clampCell(g.row(from.z), n));
  const inWindow = g.inside(g.col(to.x), g.row(to.z));
  const goal = g.nearestFree(clampCell(g.col(to.x), n), clampCell(g.row(to.z), n), 12);
  if (!start || !goal) return { points: [], reached: false };
  const S = start[1] * n + start[0], T = goal[1] * n + goal[0];
  const cost = new Float32Array(n * n).fill(Infinity), came = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
  const heap: number[] = [], prio: number[] = [];
  const push = (id: number, p: number): void => { let i = heap.length; heap.push(id); prio.push(p); while (i > 0) { const up = (i - 1) >> 1; if (prio[up]! <= p) break; heap[i] = heap[up]!; prio[i] = prio[up]!; i = up; } heap[i] = id; prio[i] = p; };
  const pop = (): number => {
    const top = heap[0]!, id = heap.pop()!, p = prio.pop()!; const len = heap.length;
    if (len) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= len) break; if (c + 1 < len && prio[c + 1]! < prio[c]!) c++; if (prio[c]! >= p) break; heap[i] = heap[c]!; prio[i] = prio[c]!; i = c; } heap[i] = id; prio[i] = p; }
    return top;
  };
  const h = (id: number): number => { const a = Math.abs((id % n) - goal[0]), b = Math.abs(((id / n) | 0) - goal[1]); return Math.max(a, b) + 0.41421 * Math.min(a, b); };
  cost[S] = 0; push(S, h(S)); let best = S, bestH = h(S), found = false;
  while (heap.length) {
    const u = pop(); if (done[u]) continue; done[u] = 1; const hu = h(u); if (hu < bestH) { bestH = hu; best = u; }
    if (u === T) { found = true; best = u; break; }
    const ui = u % n, uj = (u / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const i = ui + di, j = uj + dj; if (!g.free(i, j)) continue;
      if (di && dj && (!g.free(ui + di, uj) || !g.free(ui, uj + dj))) continue;                    // no squeezing through a corner
      const v = j * n + i, c = cost[u]! + (di && dj ? 1.41421 : 1); if (c < cost[v]!) { cost[v] = c; came[v] = u; push(v, c + h(v)); }
    }
  }
  const cells: Point[] = []; for (let id = best; id >= 0; id = came[id]!) { cells.push(g.centre(id % n, (id / n) | 0)); if (id === S) break; }
  cells.reverse();
  const reached = found && inWindow && Math.hypot(cells[cells.length - 1]!.x - to.x, cells[cells.length - 1]!.z - to.z) < 1.0;
  if (reached && g.free(g.col(to.x), g.row(to.z))) cells[cells.length - 1] = { x: to.x, z: to.z };
  // string pulling: from each kept point jump to the furthest one in a straight clear line
  const out: Point[] = []; let a = 0;
  while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !g.clear(cells[a]!, cells[b]!)) b--; out.push(cells[b]!); a = b; }
  return { points: out, reached };
}
const clampCell = (i: number, n: number): number => Math.min(n - 1, Math.max(0, i));
