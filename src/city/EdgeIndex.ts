/** Spatial hash over the centreline samples of every loaded edge (and the junction nodes), for ground sampling and lot clearance. Pure TypeScript. */
import type { NetEdge, NetNode } from './Net';

export interface Cand { e: NetEdge; k: number; d2: number }
const CELL = 16, NCELL = 64;
const key = (ix: number, iz: number): number => (ix + 32768) * 65536 + (iz + 32768);

export interface Proj { s: number; lat: number; dist: number }

export class EdgeIndex {
  private readonly cells = new Map<number, Array<{ e: NetEdge; k: number }>>(); private readonly ncells = new Map<number, NetNode[]>();
  private readonly seen = new Set<string>(); private readonly nseen = new Set<string>();
  readonly edges = new Map<string, NetEdge>();

  add(e: NetEdge): boolean {
    if (this.seen.has(e.id)) return false; this.seen.add(e.id); this.edges.set(e.id, e);
    for (let k = 0; k <= e.n; k++) { const kk = key(Math.floor(e.xs[k]! / CELL), Math.floor(e.zs[k]! / CELL)); let a = this.cells.get(kk); if (!a) { a = []; this.cells.set(kk, a); } const last = a[a.length - 1]; if (last && last.e === e && k - last.k < 1) continue; a.push({ e, k }); }
    for (const n of [e.a, e.b]) if (!this.nseen.has(n.id)) { this.nseen.add(n.id); const kk = key(Math.floor(n.x / NCELL), Math.floor(n.z / NCELL)); let a = this.ncells.get(kk); if (!a) { a = []; this.ncells.set(kk, a); } a.push(n); }
    return true;
  }

  /** Closest sample of every edge that has one within r metres of (x, z). `out` is cleared and refilled. */
  query(x: number, z: number, r: number, out: Cand[]): Cand[] {
    out.length = 0; const r2 = r * r; const best = new Map<string, Cand>();
    for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++) for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++) {
      const a = this.cells.get(key(ix, iz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i]!; const dx = c.e.xs[c.k]! - x, dz = c.e.zs[c.k]! - z, d2 = dx * dx + dz * dz; if (d2 > r2) continue; const b = best.get(c.e.id); if (!b) { const cd = { e: c.e, k: c.k, d2 }; best.set(c.e.id, cd); out.push(cd); } else if (d2 < b.d2) { b.k = c.k; b.d2 = d2; } }
    }
    return out;
  }

  /** Distance from (x, z) to the nearest centreline sample of any edge except `ignore` (Infinity beyond `maxR`). */
  nearestOther(x: number, z: number, ignore: NetEdge, maxR = 60): number {
    let best = maxR * maxR;
    for (let ix = Math.floor((x - maxR) / CELL); ix <= Math.floor((x + maxR) / CELL); ix++) for (let iz = Math.floor((z - maxR) / CELL); iz <= Math.floor((z + maxR) / CELL); iz++) {
      const a = this.cells.get(key(ix, iz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i]!; if (c.e === ignore) continue; const dx = c.e.xs[c.k]! - x, dz = c.e.zs[c.k]! - z, d2 = dx * dx + dz * dz; if (d2 < best) best = d2; }
    }
    return best >= maxR * maxR ? Infinity : Math.sqrt(best);
  }

  /** Junction nodes within r of (x, z). */
  nodesNear(x: number, z: number, r: number, out: NetNode[]): NetNode[] {
    out.length = 0; const r2 = r * r;
    for (let ix = Math.floor((x - r) / NCELL); ix <= Math.floor((x + r) / NCELL); ix++) for (let iz = Math.floor((z - r) / NCELL); iz <= Math.floor((z + r) / NCELL); iz++) {
      const a = this.ncells.get(key(ix, iz)); if (!a) continue; for (const n of a) { const dx = n.x - x, dz = n.z - z; if (dx * dx + dz * dz <= r2) out.push(n); }
    }
    return out;
  }
}

/** Exact projection of (x, z) onto edge e near sample k0 (refines the closest-sample hint over +-3 segments). s clamps to [0, len]; dist is the true distance. */
export function projectNear(e: NetEdge, x: number, z: number, k0: number, out: Proj): void {
  let best = Infinity, bk = 0, bt = 0; const lo = Math.max(0, k0 - 3), hi = Math.min(e.n - 1, k0 + 2);
  for (let k = lo; k <= hi; k++) {
    const ax = e.xs[k]!, az = e.zs[k]!, dx = e.xs[k + 1]! - ax, dz = e.zs[k + 1]! - az, l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z, d2 = ex * ex + ez * ez; if (d2 < best) { best = d2; bk = k; bt = t; }
  }
  const k = bk, tx = e.tx[k]! + (e.tx[k + 1]! - e.tx[k]!) * bt, tz = e.tz[k]! + (e.tz[k + 1]! - e.tz[k]!) * bt, tl = Math.hypot(tx, tz) || 1;
  const cx = e.xs[k]! + (e.xs[k + 1]! - e.xs[k]!) * bt, cz = e.zs[k]! + (e.zs[k + 1]! - e.zs[k]!) * bt;
  out.s = (k + bt) * e.ds; out.dist = Math.sqrt(best); out.lat = (x - cx) * (-tz / tl) + (z - cz) * (tx / tl);
}
