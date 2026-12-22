/**
 * Road geometry on top of the network (Stage 2/3): per-edge vertical profiles and per-node junction shapes. Pure TypeScript.
 *
 * Edge profile: the landform height sampled along the centreline every 2 m, smoothed (two box passes of +-20 m, so a road never follows
 * lawn-scale undulation) and softly pinned to the node heights (the profile has zero slope at the node and rejoins the smoothed land
 * within 26 m): neighbouring roads agree at every junction by construction. Camber and gutter fade to zero toward each junction.
 *
 * Junction shape: arms sorted by heading, a fillet between every pair of neighbouring arms (quadratic Bezier between the two kerb lines for inner
 * corners, cubic arc for outer corners and dead ends, a circular bulb with flares for cul-de-sacs). The ring is flat-fan triangulated; the
 * ribbon of each arm starts at its trim distance s0 where the ring meets it exactly.
 */
import { ROAD_HALF, SIDEWALK_OUT } from '../world/Layout';
import { lerp, smoothstep } from '../world/Terrain';
import { Land } from './Land';
import { pointAt, type Arm, type CityNet, type NetEdge, type NetNode } from './Net';

export const CURB_W_CITY = 0.18, CURB_OUT = ROAD_HALF + CURB_W_CITY;
export const BULB_R = 11.5, MAX_GRADE = 0.07;
const TWO_PI = Math.PI * 2;
const tmpPt = { x: 0, z: 0, tx: 0, tz: 0 };

export interface ArmGeom { arm: Arm; s0: number; /** +1: the increasing-heading side of the arm is the edge's right-hand (lat>0) side */ plusLat: 1 | -1 }

/** One junction shape. `pts` is a closed CCW (heading increasing) polygon; `corner[i]` marks the segment i -> i+1 as a kerb-bearing curve (0 = arm mouth). */
export interface Ring { pts: Float64Array; y: Float64Array; corner: Uint8Array; n: number; cx: number; cz: number; cy: number; maxR: number }

export class NodeGeom {
  readonly arms: ArmGeom[] = [];
  H = 0;
  private ringCache: Ring | null = null;
  constructor(readonly model: RoadModel, readonly node: NetNode) {
    const k = node.arms.length; const th = node.arms.map((a) => a.heading);
    const gap = (i: number): number => { if (k === 1) return TWO_PI; let g = th[(i + 1) % k]! - th[i]!; if (g <= 1e-9) g += TWO_PI; return g; };
    const tFor = (phi: number): number => (phi >= Math.PI - 0.14 ? 0 : Math.min(18, (ROAD_HALF + (phi < 1.4 ? 9 : 6.5)) / Math.tan(phi / 2)));
    node.arms.forEach((arm, i) => {
      let s0 = k === 1 ? (node.cap === 'culdesac' ? BULB_R + 4 : 0) : Math.max(tFor(gap((i - 1 + k) % k)), tFor(gap(i)));
      s0 = Math.min(s0, 0.3 * arm.edge.len);
      this.arms.push({ arm, s0, plusLat: arm.atStart ? 1 : -1 });
    });
    this.H = model.nodeHeight(node);
  }
  s0For(e: NetEdge, atStart: boolean): number { for (const a of this.arms) if (a.arm.edge === e && a.arm.atStart === atStart) return a.s0; return 0; }

  /** The junction polygon. Needs the edge profiles of all arms, so it is built on first use. */
  ring(): Ring {
    if (this.ringCache) return this.ringCache;
    const k = this.arms.length, w = ROAD_HALF; const pts: number[] = [], ys: number[] = [], cor: number[] = [];
    const nd = this.node; const P = { x: 0, z: 0, tx: 0, tz: 0 };
    interface Pt { x: number; z: number; y: number; dx: number; dz: number } // dx,dz = unit direction AWAY from the node along the arm at this point
    /** Point on the plus / minus kerb line of an arm, `d` metres from the node along the arm. */
    const armPtAt = (a: ArmGeom, plus: boolean, d: number): Pt => {
      const e = a.arm.edge, s = a.arm.atStart ? d : e.len - d, side = (plus ? 1 : -1) * a.plusLat;
      pointAt(e, s, side * w, P); const sg = a.arm.atStart ? 1 : -1;
      return { x: P.x, z: P.z, y: this.model.edge(e).y(s), dx: P.tx * sg, dz: P.tz * sg };
    };
    const armPt = (a: ArmGeom, plus: boolean): Pt => armPtAt(a, plus, a.s0);
    const push = (x: number, z: number, y: number, c: number): void => { pts.push(x, z); ys.push(y); cor.push(c); };
    const curve = (p1: Pt, p2: Pt, kind: 'quad' | 'cubic', handle = 0): void => {
      // leaves p1 heading toward the node (-d of arm), arrives at p2 heading away from the node (+d of arm 2)
      const d1x = -p1.dx, d1z = -p1.dz, d2x = p2.dx, d2z = p2.dz; const dist = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const steps = kind === 'quad' ? 9 : Math.max(5, Math.ceil(dist * 1.1));
      let cx = (p1.x + p2.x) / 2, cz = (p1.z + p2.z) / 2;
      if (kind === 'quad') {
        const det = d1x * d2z - d1z * d2x, ex = p2.x - p1.x, ez = p2.z - p1.z;
        if (Math.abs(det) > 1e-3) { const a = (ex * d2z - ez * d2x) / det, b = (ex * d1z - ez * d1x) / (d2x * d1z - d2z * d1x); if (a > 0 && b > 0 && a < 60 && b < 60) { cx = p1.x + a * d1x; cz = p1.z + a * d1z; } }
      }
      for (let i = 1; i < steps; i++) {
        const t = i / steps, u = 1 - t; let x: number, z: number;
        if (kind === 'quad') { x = u * u * p1.x + 2 * u * t * cx + t * t * p2.x; z = u * u * p1.z + 2 * u * t * cz + t * t * p2.z; }
        else { const b1x = p1.x + d1x * handle, b1z = p1.z + d1z * handle, b2x = p2.x - d2x * handle, b2z = p2.z - d2z * handle; x = u * u * u * p1.x + 3 * u * u * t * b1x + 3 * u * t * t * b2x + t * t * t * p2.x; z = u * u * u * p1.z + 3 * u * u * t * b1z + 3 * u * t * t * b2z + t * t * t * p2.z; }
        push(x, z, lerp(p1.y, p2.y, t), 1);
      }
    };
    const th = nd.arms.map((a) => a.heading);
    const gap = (i: number): number => { if (k === 1) return TWO_PI; let g = th[(i + 1) % k]! - th[i]!; if (g <= 1e-9) g += TWO_PI; return g; };
    if (k === 1 && nd.cap === 'culdesac') {
      const a = this.arms[0]!, P1 = armPt(a, true), M = armPt(a, false), th0 = nd.arms[0]!.heading, Rb = BULB_R, b = 1.08;
      const circ = (ang: number): Pt => ({ x: nd.x + Rb * Math.cos(ang), z: nd.z + Rb * Math.sin(ang), y: P1.y, dx: -Math.sin(ang), dz: Math.cos(ang) });   // dx,dz = travel direction of increasing heading
      const q1 = circ(th0 + b), q2 = circ(th0 + TWO_PI - b);
      push(M.x, M.z, M.y, 0); push(P1.x, P1.z, P1.y, 1);
      // flare in: P1 (heading toward the node) -> q1 (heading along increasing angle): reuse the quad fillet by presenting q1's direction as "away"
      curve(P1, { ...q1, dx: q1.dx, dz: q1.dz }, 'quad');
      push(q1.x, q1.z, q1.y, 1);
      for (let ang = th0 + b + 0.2; ang < th0 + TWO_PI - b - 0.1; ang += 0.2) push(nd.x + Rb * Math.cos(ang), nd.z + Rb * Math.sin(ang), P1.y, 1);
      push(q2.x, q2.z, q2.y, 1);
      curve({ ...q2, dx: -q2.dx, dz: -q2.dz }, M, 'quad');            // q2 leaves along increasing angle = "toward" its own d1 = -dx -> pass dx negated
    } else {
      for (let i = 0; i < k; i++) {
        const a = this.arms[i]!, nx = this.arms[(i + 1) % k]!; const M = armPt(a, false), Pp = armPt(a, true);
        push(M.x, M.z, M.y, 0); push(Pp.x, Pp.z, Pp.y, 1);
        const M2 = armPt(nx, false), phi = gap(i);
        if (phi < Math.PI - 0.14) curve(Pp, M2, 'quad');
        else {
          // outer corner (and dead end): the kerb runs on along the arm to the node, swings round it on a radius w, and leaves along the next arm
          for (let dd = a.s0 - 2; dd > 1; dd -= 2) { const q = armPtAt(a, true, dd); push(q.x, q.z, q.y, 1); }
          const q0 = armPtAt(a, true, 0), q1 = armPtAt(nx, false, 0), ta = nd.arms[i]!.heading; push(q0.x, q0.z, q0.y, 1);
          const sweep = phi - Math.PI;
          if (sweep > 0.03) {                                    // an almost straight pass-through has no arc (q0 and q1 coincide to within a few cm)
            const steps = Math.max(2, Math.ceil(sweep / 0.25));
            for (let k = 1; k < steps; k++) { const ang = ta + Math.PI / 2 + (sweep * k) / steps; push(nd.x + w * Math.cos(ang), nd.z + w * Math.sin(ang), lerp(q0.y, q1.y, k / steps), 1); }
            push(q1.x, q1.z, q1.y, 1);
          }
          for (let dd = 2; dd < nx.s0 - 1; dd += 2) { const q = armPtAt(nx, false, dd); push(q.x, q.z, q.y, 1); }
        }
      }
    }
    // fan centre = the node itself (every arm leaves it, so every boundary point is visible from there)
    const n = ys.length; const cx = nd.x, cz = nd.z; let cy = 0; for (let i = 0; i < n; i++) cy += ys[i]!; cy /= n;
    let maxR = 0; for (let i = 0; i < n; i++) maxR = Math.max(maxR, Math.hypot(pts[i * 2]! - cx, pts[i * 2 + 1]! - cz));
    this.ringCache = { pts: Float64Array.from(pts), y: Float64Array.from(ys), corner: Uint8Array.from(cor), n, cx, cz, cy, maxR };
    return this.ringCache;
  }

  /** Surface under (x, z) if it lies on this junction: 'road' inside the polygon (fan-interpolated height), 'curb' / 'walk' on the kerb strip outside a fillet. */
  sample(x: number, z: number, out: { y: number; kind: 0 | 1 | 2 | 3 }): boolean {
    const r = this.ring(), dx0 = x - r.cx, dz0 = z - r.cz; if (dx0 * dx0 + dz0 * dz0 > (r.maxR + SIDEWALK_OUT - ROAD_HALF + 0.5) ** 2) return false;
    const { pts, y, n, corner } = r; let best = Infinity, bi = -1, bt = 0, inside = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = pts[i * 2]!, az = pts[i * 2 + 1]!, bx = pts[j * 2]!, bz = pts[j * 2 + 1]!;
      // fan triangle (centre, a, b): barycentric test
      const cx = r.cx, cz = r.cz; const d = (az - bz) * (cx - bx) + (bx - bz) * (cz - bz + 0) - 0; void d;
      const v0x = ax - cx, v0z = az - cz, v1x = bx - cx, v1z = bz - cz, det = v0x * v1z - v0z * v1x;
      if (Math.abs(det) > 1e-9) { const px = x - cx, pz = z - cz, u = (px * v1z - pz * v1x) / det, v = (v0x * pz - v0z * px) / det; if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) { out.y = (1 - u - v) * r.cy + u * y[i]! + v * y[j]!; out.kind = 0; inside = true; } }
      if (corner[i]) { const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez; let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = ax + ex * t - x, qz = az + ez * t - z, dd = qx * qx + qz * qz; if (dd < best) { best = dd; bi = i; bt = t; } }
    }
    if (inside) return true;
    if (bi < 0) return false;
    const dist = Math.sqrt(best); if (dist > SIDEWALK_OUT - ROAD_HALF) return false;
    const i = bi, j = (i + 1) % n, ex = pts[j * 2]! - pts[i * 2]!, ez = pts[j * 2 + 1]! - pts[i * 2 + 1]!, qx = x - pts[i * 2]!, qz = z - pts[i * 2 + 1]!;
    if (ex * qz - ez * qx > 0) return false;                       // on the interior side of the kerb line (handled by the fan)
    out.y = lerp(y[i]!, y[j]!, bt); out.kind = dist < CURB_W_CITY ? 2 : 3; return true;
  }
}

export class EdgeGeom {
  readonly h: Float64Array; readonly side: Float64Array; readonly s0a: number; readonly s0b: number; readonly Ha: number; readonly Hb: number; readonly maxGrade: number;
  constructor(readonly model: RoadModel, readonly e: NetEdge) {
    const A = model.node(e.a), B = model.node(e.b), n = e.n; this.s0a = A.s0For(e, true); this.s0b = B.s0For(e, false); this.Ha = A.H; this.Hb = B.H;
    const raw = new Float64Array(n + 1); for (let k = 0; k <= n; k++) raw[k] = model.land.height(e.xs[k]!, e.zs[k]!);
    let sm = raw; const half = Math.max(1, Math.round(20 / e.ds));
    for (let pass = 0; pass < 2; pass++) { const out = new Float64Array(n + 1); for (let k = 0; k <= n; k++) { let s = 0, c = 0; for (let j = -half; j <= half; j++) { const q = Math.min(n, Math.max(0, k + j)); s += sm[q]!; c++; } out[k] = s / c; } sm = out; }
    this.h = new Float64Array(n + 1); this.side = new Float64Array(n + 1); let mg = 0;
    for (let k = 0; k <= n; k++) {
      const s = k * e.ds, ga = 1 - smoothstep(0, 26, s), gb = 1 - smoothstep(0, 26, e.len - s);
      this.h[k] = (1 - ga) * (1 - gb) * sm[k]! + ga * (1 - gb) * this.Ha + gb * (1 - ga) * this.Hb + ga * gb * lerp(this.Ha, this.Hb, s / e.len);
      this.side[k] = 1 + 2 * smoothstep(0.012, 0.035, model.land.formSlope(e.xs[k]!, e.zs[k]!));
      if (k > 0) mg = Math.max(mg, Math.abs(this.h[k]! - this.h[k - 1]!) / e.ds);
    }
    this.maxGrade = mg;
  }
  /** Road crown height at arc position s (linear between 2 m samples). */
  y(s: number): number { const f = Math.min(this.e.n, Math.max(0, s / this.e.ds)), k = Math.min(this.e.n - 1, Math.floor(f)); return this.h[k]! + (this.h[k + 1]! - this.h[k]!) * (f - k); }
  /** dy/ds */
  dy(s: number): number { const f = Math.min(this.e.n, Math.max(0, s / this.e.ds)), k = Math.min(this.e.n - 1, Math.floor(f)); return (this.h[k + 1]! - this.h[k]!) / this.e.ds; }
  sideHill(s: number): number { const f = Math.min(this.e.n, Math.max(0, s / this.e.ds)), k = Math.min(this.e.n - 1, Math.floor(f)); return this.side[k]! + (this.side[k + 1]! - this.side[k]!) * (f - k); }
  /** 0 at the ends of the ribbon (camber, gutter and slab offsets fade out), 1 on open road. */
  fade(s: number): number { return smoothstep(this.s0a, this.s0a + 10, s) * smoothstep(this.s0b, this.s0b + 10, this.e.len - s); }
  /** The ribbon (the part of the edge outside the two junctions). */
  get sA(): number { return this.s0a; }
  get sB(): number { return this.e.len - this.s0b; }
}

export class RoadModel {
  private readonly nodes = new Map<string, NodeGeom>(); private readonly edges = new Map<string, EdgeGeom>(); private readonly heights = new Map<string, number>();
  constructor(readonly net: CityNet, readonly land: Land = new Land(net.seed)) {}
  /** Node height: weighted mean of the landform around the junction (the road network sits on the smoothed land). */
  nodeHeight(n: NetNode): number {
    let h = this.heights.get(n.id); if (h !== undefined) return h;
    let s = 0.3 * this.land.height(n.x, n.z);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TWO_PI + 0.4; s += 0.35 / 6 * this.land.height(n.x + 14 * Math.cos(a), n.z + 14 * Math.sin(a)); s += 0.35 / 6 * this.land.height(n.x + 28 * Math.cos(a + 0.5), n.z + 28 * Math.sin(a + 0.5)); }
    this.heights.set(n.id, s); return s;
  }
  node(n: NetNode): NodeGeom {
    let g = this.nodes.get(n.id); if (g) return g;
    if (!n.arms.length) this.net.edgesIn(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
    g = new NodeGeom(this, n); this.nodes.set(n.id, g); return g;
  }
  edge(e: NetEdge): EdgeGeom { let g = this.edges.get(e.id); if (!g) { g = new EdgeGeom(this, e); this.edges.set(e.id, g); } return g; }
}
void tmpPt;
