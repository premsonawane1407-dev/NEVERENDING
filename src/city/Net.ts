/**
 * The neighbourhood road network (Stage 1 of the city build). Pure TypeScript, no three.js.
 *
 * Street-network-first generation (owner research, 3.txt): the graph exists before any lot, house or tree.
 * Everything is a LOCAL, DETERMINISTIC function of (seed, lattice cell), so any region of the infinite world can be generated
 * on its own and always agrees with its neighbours (same node positions, same edges, same curves => no seams, same place on revisit).
 *
 * Construction:
 *   1. Nodes sit on a lattice (pitch PITCH), pushed around by a smooth domain warp and per-node jitter. Some cells are voids (parks / woods).
 *   2. Base edges to the east and south neighbours (always present along a few irregularly spaced "main" rows/columns = the long streets).
 *   3. Occasional diagonal connectors (skewed T junctions), dead-end stubs and cul-de-sacs, and "crescent" loops cut into long edges.
 *   4. Each edge is a smooth Hermite curve with gentle lateral wander, resampled every ~2 m; the minimum radius is enforced.
 */
import { hash32 } from '../core/Rng';
import { noise2 } from '../world/Terrain';

export const PITCH = 110;
export type RoadClass = 'main' | 'street' | 'lane';
export type NodeKind = 'lattice' | 'stub' | 'loop';
export type CapKind = 'junction' | 'deadend' | 'culdesac';

export interface NetNode {
  id: string; x: number; z: number; kind: NodeKind; cap: CapKind;
  /** Edges meeting here, sorted by outward heading (counter-clockwise from +x toward +z). Filled by CityNet. */
  arms: Arm[];
}
export interface Arm { edge: NetEdge; atStart: boolean; /** outward heading in radians (atan2(dz, dx)) */ heading: number }
export interface NetEdge {
  id: string; a: NetNode; b: NetNode; cls: RoadClass;
  /** Arc length (m) and sample count; samples are uniformly spaced: s_k = k * ds. */
  len: number; n: number; ds: number;
  xs: Float64Array; zs: Float64Array;
  /** Unit tangent (direction of increasing s) at each sample. */
  tx: Float64Array; tz: Float64Array;
  minRadius: number;
  /** bounding box */ x0: number; x1: number; z0: number; z1: number;
}

const U32 = 4294967296;
const idx = (i: number, j: number): number => Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
const wrapAngle = (a: number): number => { while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; };
const DEG = Math.PI / 180;

/** One candidate node per lattice cell (blue-noise placement), and whether it survives. */
interface Cell { i: number; j: number; x: number; z: number; exists: boolean }
interface Link { other: Cell | { x: number; z: number; i?: undefined; j?: undefined }; eid: string; ang: number; stub: boolean }

const MIN_SEP = 64, MAX_LEN = 232;

export class CityNet {
  private readonly cells = new Map<string, Cell>();
  private readonly acc = new Map<string, Cell[]>();
  private readonly edgeCache = new Map<string, NetEdge[]>();
  private readonly nodeCache = new Map<string, NetNode>();
  private readonly linkCache = new Map<string, Link[]>();
  constructor(readonly seed = 7001) {}

  private u(i: number, j: number, layer: number): number { return hash32(this.seed, idx(i, j), layer) / U32; }
  private pairU(a: Cell, b: Cell, layer: number): number { const lo = a.i < b.i || (a.i === b.i && a.j < b.j) ? [a, b] : [b, a]; return hash32(this.seed, idx(lo[0]!.i, lo[0]!.j) ^ Math.imul(idx(lo[1]!.i, lo[1]!.j), 0x9e3779b1), layer) / U32; }
  private rawPos(i: number, j: number): { x: number; z: number; ok: boolean } {
    const s = this.seed, bx = (i + 0.5) * PITCH, bz = (j + 0.5) * PITCH;
    const wx = 22 * noise2(bx / 330 + 1.7, bz / 330 + 8.3, s), wz = 22 * noise2(bx / 330 + 5.1, bz / 330 - 2.2, s + 1);
    return { x: bx + wx + (this.u(i, j, 11) - 0.5) * 0.62 * PITCH, z: bz + wz + (this.u(i, j, 12) - 0.5) * 0.62 * PITCH, ok: this.u(i, j, 1) < 0.93 };
  }
  /** The node of cell (i, j): thinned so no two nodes are closer than MIN_SEP; voids become parks / woods. */
  cell(i: number, j: number): Cell {
    const k = `${i},${j}`; const c = this.cells.get(k); if (c) return c;
    const p = this.rawPos(i, j); let ok = p.ok;
    if (ok) for (let a = i - 1; a <= i + 1 && ok; a++) for (let b = j - 1; b <= j + 1; b++) { if (a === i && b === j) continue; const q = this.rawPos(a, b); if (q.ok && Math.hypot(q.x - p.x, q.z - p.z) < MIN_SEP && this.u(a, b, 9) > this.u(i, j, 9)) { ok = false; break; } }
    const cell: Cell = { i, j, x: p.x, z: p.z, exists: ok }; this.cells.set(k, cell); return cell;
  }
  /** Existing nodes within `r` cells of (i, j), excluding itself. */
  private near(i: number, j: number, r: number): Cell[] { const out: Cell[] = []; for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) { if (a === i && b === j) continue; const c = this.cell(a, b); if (c.exists) out.push(c); } return out; }

  /** Gabriel neighbours of node p that survive dropout, the 52-degree rule and the degree-4 cap (decided at p; an edge needs both ends to accept). */
  private accepted(p: Cell): Cell[] {
    const k = `${p.i},${p.j}`; const c = this.acc.get(k); if (c) return c; const out: Cell[] = []; this.acc.set(k, out);
    if (!p.exists) return out;
    const pool = this.near(p.i, p.j, 3); const cand: Array<{ q: Cell; d: number; ang: number }> = [];
    for (const q of pool) {
      const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > MAX_LEN) continue; const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, rr = d / 2; let ok = true;
      for (const r of pool) { if (r === q) continue; if (Math.hypot(r.x - mx, r.z - mz) < rr * 0.98) { ok = false; break; } }
      if (ok && this.pairU(p, q, 2) < 0.78) cand.push({ q, d, ang: Math.atan2(q.z - p.z, q.x - p.x) });
    }
    cand.sort((a, b) => a.d - b.d); const kept: typeof cand = [];
    for (const e of cand) { if (kept.length >= 4) break; if (kept.every((o) => Math.abs(wrapAngle(o.ang - e.ang)) > 52 * DEG)) kept.push(e); }
    for (const e of kept) out.push(e.q); return out;
  }
  private linked(p: Cell, q: Cell): boolean { return this.accepted(p).includes(q) && this.accepted(q).includes(p); }
  private eidOf(a: Cell, b: Cell): string { const lo = a.i < b.i || (a.i === b.i && a.j < b.j) ? [a, b] : [b, a]; return `G:${lo[0]!.i},${lo[0]!.j}:${lo[1]!.i},${lo[1]!.j}`; }

  /** Dead-end stub for node p (or null): starts in the widest gap between its streets, must keep clear of other roads, nodes and stubs. */
  private stubOf(p: Cell): { tipX: number; tipZ: number; cap: CapKind } | null {
    if (!p.exists || this.u(p.i, p.j, 5) >= 0.36) return null;
    const lk = this.baseLinks(p); if (lk.length < 1 || lk.length > 3) return null;
    const angs = lk.map((l) => l.ang).sort((a, b) => a - b); let best = -1, mid = 0;
    for (let k = 0; k < angs.length; k++) { const a0 = angs[k]!, a1 = k + 1 < angs.length ? angs[k + 1]! : angs[0]! + 2 * Math.PI; if (a1 - a0 > best) { best = a1 - a0; mid = (a0 + a1) / 2; } }
    if (best < 105 * DEG) return null;
    const dir = mid + (this.u(p.i, p.j, 6) - 0.5) * 0.3, L = 52 + 40 * this.u(p.i, p.j, 7), tipX = p.x + Math.cos(dir) * L, tipZ = p.z + Math.sin(dir) * L;
    for (const q of this.near(p.i, p.j, 3)) {
      if (Math.hypot(q.x - tipX, q.z - tipZ) < 46) return null;
      for (const r of this.accepted(q)) if (this.linked(q, r) && !(q === p || r === p) && segDist(tipX, tipZ, q.x, q.z, r.x, r.z) < 38) return null;
    }
    return { tipX, tipZ, cap: this.u(p.i, p.j, 8) < 0.62 ? 'culdesac' : 'deadend' };
  }
  private stubValid(p: Cell): { tipX: number; tipZ: number; cap: CapKind } | null {
    const s = this.stubOf(p); if (!s) return null; const pr = this.u(p.i, p.j, 10);
    for (const q of this.near(p.i, p.j, 2)) { const o = this.stubOf(q); if (o && Math.hypot(o.tipX - s.tipX, o.tipZ - s.tipZ) < 80 && this.u(q.i, q.j, 10) > pr) return null; }
    return s;
  }
  private baseLinks(p: Cell): Link[] { const out: Link[] = []; for (const q of this.accepted(p)) if (this.linked(p, q)) out.push({ other: q, eid: this.eidOf(p, q), ang: Math.atan2(q.z - p.z, q.x - p.x), stub: false }); out.sort((a, b) => a.ang - b.ang); return out; }
  private links(p: Cell): Link[] {
    const k = `${p.i},${p.j}`; const c = this.linkCache.get(k); if (c) return c; const out = this.baseLinks(p);
    const st = this.stubValid(p); if (st) { out.push({ other: { x: st.tipX, z: st.tipZ }, eid: `T:${p.i},${p.j}`, ang: Math.atan2(st.tipZ - p.z, st.tipX - p.x), stub: true }); out.sort((a, b) => a.ang - b.ang); }
    this.linkCache.set(k, out); return out;
  }

  /** Tangent (unit, pointing away from node p) of link l. The straightest mutual pair of streets through a node continues smoothly; everything else leaves along its chord. */
  private tangentAt(p: Cell, l: Link): [number, number] {
    const lk = this.links(p); const chord = (): [number, number] => { const dx = l.other.x - p.x, dz = l.other.z - p.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };
    const best = (a: Link): Link | null => { let b: Link | null = null, bt = -1; for (const o of lk) { if (o === a) continue; const t = Math.abs(wrapAngle(o.ang - a.ang)); if (t > bt) { bt = t; b = o; } } return b && Math.PI - bt < 30 * DEG ? b : null; };
    const o = best(l); if (!o || best(o) !== l) return chord();
    const dx = l.other.x - o.other.x, dz = l.other.z - o.other.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d];
  }

  // ------------------------------------------------------------------ nodes and edges
  private node(key: string, make: () => NetNode): NetNode { let n = this.nodeCache.get(key); if (!n) { n = make(); this.nodeCache.set(key, n); } return n; }
  private cellNode(c: Cell): NetNode { return this.node(`N${c.i},${c.j}`, () => ({ id: `N${c.i},${c.j}`, x: c.x, z: c.z, kind: 'lattice', cap: 'junction', arms: [] })); }

  /** All edges owned by cell (i, j): the streets to greater-indexed neighbours (some with a crescent loop) and this node's stub. */
  private cellEdges(i: number, j: number): NetEdge[] {
    const key = `${i},${j}`; const c = this.edgeCache.get(key); if (c) return c; const out: NetEdge[] = []; this.edgeCache.set(key, out);
    const p = this.cell(i, j); if (!p.exists) return out;
    for (const q of this.accepted(p)) {
      if (!(p.i < q.i || (p.i === q.i && p.j < q.j)) || !this.linked(p, q)) continue;
      const A = this.cellNode(p), B = this.cellNode(q), eid = this.eidOf(p, q), lp = this.links(p).find((l) => l.eid === eid)!, lq = this.links(q).find((l) => l.eid === eid)!;
      const ta = this.tangentAt(p, lp), tb = this.tangentAt(q, lq), chord = Math.hypot(B.x - A.x, B.z - A.z), main = chord > 100 && this.pairU(p, q, 3) < 0.22;
      const wr = this.pairU(p, q, 4), wander = wr < 0.25 ? 0 : (this.pairU(p, q, 5) - 0.5) * 0.30 * chord;
      const full = buildEdge(eid, A, B, main ? 'main' : 'street', ta, [-tb[0], -tb[1]], hash32(this.seed, idx(p.i, p.j) ^ idx(q.i, q.j), 31), wander);
      const cres = chord > 150 && !main && this.pairU(p, q, 6) < 0.34;
      if (!cres) { out.push(full); continue; }
      const k0 = Math.round(full.n * 0.22), k1 = Math.round(full.n * 0.78);
      const J0 = this.node(`J${eid}a`, () => ({ id: `J${eid}a`, x: full.xs[k0]!, z: full.zs[k0]!, kind: 'loop', cap: 'junction', arms: [] }));
      const J1 = this.node(`J${eid}b`, () => ({ id: `J${eid}b`, x: full.xs[k1]!, z: full.zs[k1]!, kind: 'loop', cap: 'junction', arms: [] }));
      out.push(sliceEdge(full, `${eid}#0`, A, J0, 0, k0), sliceEdge(full, `${eid}#1`, J0, J1, k0, k1), sliceEdge(full, `${eid}#2`, J1, B, k1, full.n));
      // the crescent leaves the through street at 60 degrees on both ends and bulges to one side
      const side = this.pairU(p, q, 7) < 0.5 ? -1 : 1, ang = 60 * DEG * side, rot = (x: number, z: number, a2: number): [number, number] => [x * Math.cos(a2) - z * Math.sin(a2), x * Math.sin(a2) + z * Math.cos(a2)];
      const f0: [number, number] = [full.tx[k0]!, full.tz[k0]!], f1: [number, number] = [full.tx[k1]!, full.tz[k1]!];
      out.push(buildEdge(`${eid}~`, J0, J1, 'street', rot(f0[0], f0[1], ang), rot(f1[0], f1[1], -ang), hash32(this.seed, idx(p.i, p.j) ^ idx(q.i, q.j), 35), 0, 1.33));   // Hermite handle 4*tan(theta/4)*R = 1.33 x chord for a 120 degree circular arc
    }
    const st = this.stubValid(p);
    if (st) {
      const A = this.cellNode(p), tip = this.node(`T${i},${j}`, () => ({ id: `T${i},${j}`, x: st.tipX, z: st.tipZ, kind: 'stub', cap: st.cap, arms: [] }));
      const la = this.links(p).find((l) => l.eid === `T:${i},${j}`)!, ta = this.tangentAt(p, la), d = Math.hypot(tip.x - A.x, tip.z - A.z) || 1;
      out.push(buildEdge(`T:${i},${j}`, A, tip, 'lane', ta, [(tip.x - A.x) / d, (tip.z - A.z) / d], hash32(this.seed, idx(i, j), 34), (this.u(i, j, 28) - 0.5) * 0.26 * d));
    }
    return out;
  }

  /** Every edge touching the rectangle, each once. Nodes get their `arms` filled (all edges of the node, also those outside the rectangle) and sorted by heading. */
  edgesIn(x0: number, z0: number, x1: number, z1: number): NetEdge[] {
    const i0 = Math.floor(x0 / PITCH) - 2, i1 = Math.floor(x1 / PITCH) + 2, j0 = Math.floor(z0 / PITCH) - 2, j1 = Math.floor(z1 / PITCH) + 2; const seen = new Set<string>(), out: NetEdge[] = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const e of this.cellEdges(i, j)) { if (seen.has(e.id)) continue; seen.add(e.id); if (e.x1 < x0 || e.x0 > x1 || e.z1 < z0 || e.z0 > z1) continue; out.push(e); }
    for (const e of out) { this.completeArms(e.a); this.completeArms(e.b); }
    return out;
  }
  private completeArms(n: NetNode): void {
    if (n.arms.length) return; const ci = Math.floor(n.x / PITCH), cj = Math.floor(n.z / PITCH), edges: NetEdge[] = [];
    for (let a = ci - 3; a <= ci + 3; a++) for (let b = cj - 3; b <= cj + 3; b++) for (const e of this.cellEdges(a, b)) if (e.a === n || e.b === n) edges.push(e);
    n.arms = edges.map((e) => armOf(e, n)).sort((p, q) => p.heading - q.heading);
  }
  /** Nodes referenced by the edges (each once). */
  nodesOf(edges: NetEdge[]): NetNode[] { const s = new Set<NetNode>(); for (const e of edges) { s.add(e.a); s.add(e.b); } return [...s]; }
}

// ---------------------------------------------------------------------- geometry helpers
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
function armOf(e: NetEdge, n: NetNode): Arm {
  const atStart = e.a === n; const k = atStart ? 0 : e.n; const tx = atStart ? e.tx[0]! : -e.tx[e.n]!, tz = atStart ? e.tz[0]! : -e.tz[e.n]!; void k;
  return { edge: e, atStart, heading: Math.atan2(tz, tx) };
}

const DS = 2;
/** Resample a dense polyline to uniform spacing and derive tangents; returns the edge record. */
function finishEdge(id: string, a: NetNode, b: NetNode, cls: RoadClass, px: number[], pz: number[]): NetEdge {
  const cum: number[] = [0]; for (let k = 1; k < px.length; k++) cum.push(cum[k - 1]! + Math.hypot(px[k]! - px[k - 1]!, pz[k]! - pz[k - 1]!));
  const len = cum[cum.length - 1]!, n = Math.max(2, Math.round(len / DS)), ds = len / n;
  const xs = new Float64Array(n + 1), zs = new Float64Array(n + 1), tx = new Float64Array(n + 1), tz = new Float64Array(n + 1);
  let seg = 0; for (let k = 0; k <= n; k++) {
    const s = k * ds; while (seg < cum.length - 2 && cum[seg + 1]! < s) seg++;
    const f = (s - cum[seg]!) / Math.max(1e-9, cum[seg + 1]! - cum[seg]!); xs[k] = px[seg]! + (px[seg + 1]! - px[seg]!) * f; zs[k] = pz[seg]! + (pz[seg + 1]! - pz[seg]!) * f;
  }
  // endpoints are the node positions exactly
  xs[0] = a.x; zs[0] = a.z; xs[n] = b.x; zs[n] = b.z;
  let minR = Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k <= n; k++) {
    const k0 = Math.max(0, k - 1), k1 = Math.min(n, k + 1); let dx = xs[k1]! - xs[k0]!, dz = zs[k1]! - zs[k0]!; const d = Math.hypot(dx, dz) || 1; tx[k] = dx / d; tz[k] = dz / d;
    x0 = Math.min(x0, xs[k]!); x1 = Math.max(x1, xs[k]!); z0 = Math.min(z0, zs[k]!); z1 = Math.max(z1, zs[k]!);
    if (k > 0 && k < n) { const ax = xs[k]! - xs[k - 1]!, az = zs[k]! - zs[k - 1]!, bx = xs[k + 1]! - xs[k]!, bz = zs[k + 1]! - zs[k]!; const da = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); if (da > 1e-4) minR = Math.min(minR, ds / da); }
  }
  return { id, a, b, cls, len, n, ds, xs, zs, tx, tz, minRadius: minR, x0, x1, z0, z1 };
}

/** Hermite curve from a to b with unit tangents ta (leaving a) and tb (arriving at b); `wander` is the peak lateral bulge (m). The minimum radius is enforced. */
function buildEdge(id: string, a: NetNode, b: NetNode, cls: RoadClass, ta: [number, number], tb: [number, number], seed: number, wander: number, tangentScale = 0.95): NetEdge {
  const chord = Math.hypot(b.x - a.x, b.z - a.z) || 1, cx = (b.x - a.x) / chord, cz = (b.z - a.z) / chord, nx = -cz, nz = cx;
  const style = (seed >>> 5) % 3;                                   // 0 = one-sided bend, 1 = S bend, 2 = plain
  const make = (amp: number): NetEdge => {
    const px: number[] = [], pz: number[] = []; const m = chord * tangentScale;
    for (let k = 0; k <= 96; k++) {
      const t = k / 96, t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      let x = h00 * a.x + h10 * ta[0] * m + h01 * b.x + h11 * tb[0] * m, z = h00 * a.z + h10 * ta[1] * m + h01 * b.z + h11 * tb[1] * m;
      const sn = Math.sin(Math.PI * t), w = style === 1 ? amp * sn * sn * Math.cos(Math.PI * t) * 2 : style === 0 ? amp * sn * sn : 0; x += nx * w; z += nz * w; px.push(x); pz.push(z);
    }
    return finishEdge(id, a, b, cls, px, pz);
  };
  let amp = wander, e = make(amp);
  for (let tries = 0; tries < 4 && e.minRadius < 42; tries++) { amp *= 0.55; e = make(amp); }
  return e;
}
function sliceEdge(full: NetEdge, id: string, a: NetNode, b: NetNode, k0: number, k1: number): NetEdge {
  const px: number[] = [], pz: number[] = []; for (let k = k0; k <= k1; k++) { px.push(full.xs[k]!); pz.push(full.zs[k]!); } px[0] = a.x; pz[0] = a.z; px[px.length - 1] = b.x; pz[pz.length - 1] = b.z; return finishEdge(id, a, b, full.cls, px, pz);
}

// ---------------------------------------------------------------------- queries on one edge
/** Nearest point on an edge's centreline: arc position s, signed lateral offset (+ = right of travel when looking along +s with +z toward the viewer), distance. */
export function project(e: NetEdge, x: number, z: number, out: { s: number; lat: number; dist: number; k: number }): void {
  let best = Infinity, bk = 0, bt = 0;
  for (let k = 0; k < e.n; k++) {
    const ax = e.xs[k]!, az = e.zs[k]!, dx = e.xs[k + 1]! - ax, dz = e.zs[k + 1]! - az, l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z, d2 = ex * ex + ez * ez; if (d2 < best) { best = d2; bk = k; bt = t; }
  }
  const k = bk; const tx = e.tx[k]! + (e.tx[k + 1]! - e.tx[k]!) * bt, tz = e.tz[k]! + (e.tz[k + 1]! - e.tz[k]!) * bt, tl = Math.hypot(tx, tz) || 1;
  const cx = e.xs[k]! + (e.xs[k + 1]! - e.xs[k]!) * bt, cz = e.zs[k]! + (e.zs[k + 1]! - e.zs[k]!) * bt;
  out.s = (k + bt) * e.ds; out.dist = Math.sqrt(best); out.k = k;
  // right-hand normal (-tz, tx): travelling along -z (z toward the viewer) it points to +x
  out.lat = ((x - cx) * (-tz / tl) + (z - cz) * (tx / tl));
}
/** World position of (s, lat) on an edge (inverse of `project` away from the centreline's centre of curvature). */
export function pointAt(e: NetEdge, s: number, lat: number, out: { x: number; z: number; tx: number; tz: number }): void {
  const f = Math.min(e.n, Math.max(0, s / e.ds)), k = Math.min(e.n - 1, Math.floor(f)), t = f - k;
  const tx = e.tx[k]! + (e.tx[k + 1]! - e.tx[k]!) * t, tz = e.tz[k]! + (e.tz[k + 1]! - e.tz[k]!) * t, tl = Math.hypot(tx, tz) || 1;
  out.tx = tx / tl; out.tz = tz / tl; out.x = e.xs[k]! + (e.xs[k + 1]! - e.xs[k]!) * t + (-out.tz) * lat; out.z = e.zs[k]! + (e.zs[k + 1]! - e.zs[k]!) * t + out.tx * lat;
}
