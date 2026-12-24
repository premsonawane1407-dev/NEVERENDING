/**
 * The city as one coherent, queryable surface: network + landforms + road profiles + per-street grading + lots.
 * `surfaceAt(x, z)` is THE ground truth: the road/lawn meshes are sampled from it and the player stands on it.
 * Pure TypeScript (no three.js objects), so it is unit-testable and the same code answers for any chunk of the infinite world.
 */
import { StreetGrade, WALK_H, CURB_H, type GroundSample, type SurfaceKind } from '../world/Grading';
import { SIDEWALK_OUT } from '../world/Layout';
import { EdgeField } from './EdgeField';
import { EdgeIndex, projectNear, type Cand, type Proj } from './EdgeIndex';
import { HouseLibrary } from './HouseLibrary';
import { Land } from './Land';
import { planLots, type CityLot } from './Lots';
import { CityNet, type NetEdge, type NetNode } from './Net';
import { RoadModel, type EdgeGeom } from './Roads';

export interface EdgeCtx { e: NetEdge; eg: EdgeGeom; field: EdgeField; grade: StreetGrade; lots: CityLot[] }
export interface SurfaceHit { y: number; surface: SurfaceKind; /** true on a driveway / walk / stair pad (lawn mesh must not hide under those) */ pad: boolean; /** true on road, curb, sidewalk or junction (lawn mesh hides under those) */ road: boolean }

const LAWN_R = 40;

export class CityWorld {
  readonly net: CityNet; readonly land: Land; readonly roads: RoadModel; readonly index = new EdgeIndex(); readonly lib: HouseLibrary;
  private readonly ctxs = new Map<string, EdgeCtx>();
  private readonly cand: Cand[] = []; private readonly nodesTmp: NetNode[] = []; private readonly pr: Proj = { s: 0, lat: 0, dist: 0 };
  private readonly ns = { y: 0, kind: 0 as 0 | 1 | 2 | 3 }; private readonly gs: GroundSample = { y: 0, surface: 'grass' };
  private readonly proj: Array<{ ctx: EdgeCtx; s: number; lat: number; dist: number }> = [];
  private loaded = 0;

  constructor(readonly seed = 7001, lib?: HouseLibrary) {
    this.net = new CityNet(seed); this.land = new Land(seed); this.roads = new RoadModel(this.net, this.land); this.lib = lib ?? new HouseLibrary(null);
  }

  /** Make every street touching the rectangle known (network, profiles, spatial index). Returns them. */
  ensure(x0: number, z0: number, x1: number, z1: number): NetEdge[] {
    const es = this.net.edgesIn(x0, z0, x1, z1); for (const e of es) if (this.index.add(e)) this.loaded++;
    return es;
  }
  get edgeCount(): number { return this.loaded; }

  /** Grade + lots of one street (built on first use; needs all streets within ~90 m to be loaded). */
  ctx(e: NetEdge): EdgeCtx {
    let c = this.ctxs.get(e.id); if (c) return c;
    this.ensure(e.x0 - 90, e.z0 - 90, e.x1 + 90, e.z1 + 90);
    const eg = this.roads.edge(e), field = new EdgeField(eg, this.land), grade = new StreetGrade(field, -eg.sA, -eg.sB);
    const { lots, specs } = planLots(this.seed, e, eg, this.index, this.lib);
    grade.setLots(specs); lots.forEach((l, i) => { l.houseY = grade.lots[i]!.houseY; });
    c = { e, eg, field, grade, lots }; this.ctxs.set(e.id, c); return c;
  }
  forget(e: NetEdge): void { this.ctxs.delete(e.id); }
  /** The streets whose grade can matter within `r` metres of (x, z): the lawn and the ground sampler build a street's context on first use, so a builder that is going to sample a whole area asks for these first (one per slice). */
  edgesNear(x: number, z: number, r: number): NetEdge[] { this.index.query(x, z, r + LAWN_R, this.cand); const seen = new Set<NetEdge>(); for (const c of this.cand) seen.add(c.e); return [...seen].filter((e) => !this.ctxs.has(e.id)); }

  // ------------------------------------------------------------------------------------------------ ground
  /** Road / curb / sidewalk / driveway surface under (x, z), or null on lawn. */
  private hard(x: number, z: number, out: SurfaceHit): boolean {
    this.index.nodesNear(x, z, 34, this.nodesTmp);
    for (const n of this.nodesTmp) {
      if (!this.roads.node(n).sample(x, z, this.ns)) continue;
      const k = this.ns.kind; out.y = this.ns.y + (k === 2 ? CURB_H : k === 3 ? WALK_H : 0); out.surface = k === 0 ? 'asphalt' : 'concrete'; out.pad = false; out.road = true; return true;
    }
    this.index.query(x, z, 15, this.cand);
    let best: Cand | null = null; for (const c of this.cand) if (!best || c.d2 < best.d2) best = c;
    if (!best) return false;
    projectNear(best.e, x, z, best.k, this.pr);
    const ctx = this.ctx(best.e); if (this.pr.s < ctx.eg.sA - 1e-6 || this.pr.s > ctx.eg.sB + 1e-6) return false;
    ctx.grade.surfaceAt(this.pr.lat, -this.pr.s, this.gs);
    if (this.gs.surface === 'grass') return false;
    out.y = this.gs.y; out.surface = this.gs.surface; out.road = Math.abs(this.pr.lat) < SIDEWALK_OUT + 1e-6; out.pad = !out.road; return true;
  }

  /** The natural ground beside the streets (lawn, verge, yards): distance-weighted blend of every nearby street's own lot ground. */
  lawn(x: number, z: number): number {
    this.index.query(x, z, LAWN_R, this.cand); const arr = this.proj; arr.length = 0; let ws = 0, ys = 0;
    for (const c of this.cand) {
      projectNear(c.e, x, z, c.k, this.pr); if (this.pr.dist >= LAWN_R) continue;
      const ctx = this.ctx(c.e), d = Math.max(this.pr.dist, 1.5), w = ((LAWN_R - d) / (LAWN_R * d)) ** 2;
      // ends of a street: the corridor frame is only meaningful inside the ribbon; beyond it use the end cross-section
      const s = Math.min(ctx.eg.sB + 2, Math.max(ctx.eg.sA - 2, this.pr.s));
      ws += w; ys += w * ctx.grade.height(this.pr.lat, -s);
    }
    if (ws > 0) return ys / ws;
    return this.land.height(x, z);
  }

  /** Ground height + surface kind under (x, z): what the player stands on. */
  surfaceAt(x: number, z: number, out: GroundSample): void {
    const h = this._hit; if (this.hard(x, z, h)) { out.y = h.y; out.surface = h.surface; return; }
    out.y = this.lawn(x, z); out.surface = 'grass';
  }
  private readonly _hit: SurfaceHit = { y: 0, surface: 'grass', pad: false, road: false };
  private readonly _g: GroundSample = { y: 0, surface: 'grass' };
  groundY(x: number, z: number): number { this.surfaceAt(x, z, this._g); return this._g.y; }

  /** Height used for the lawn MESH: the lawn everywhere, but sunk under roads, kerbs and sidewalks so they cover it. */
  lawnMeshY(x: number, z: number): number {
    const y = this.lawn(x, z), h = this._hit;
    if (this.hard(x, z, h) && h.road) return Math.min(y, h.y - 0.1);
    return y;
  }
  /**
   * What is at (x, z) for the wild-land fill: distance to the nearest street centre line, whether the spot belongs to a house lot (the lot's own
   * dressing places its trees) and how far it is from the nearest junction centre.
   */
  wild(x: number, z: number, out: { d: number; lot: boolean; node: number }): void {
    const cs = this.wildCand; this.index.query(x, z, 70, cs); out.d = 1e9; out.lot = false; out.node = 1e9;
    for (const c of cs) {
      projectNear(c.e, x, z, c.k, this.pr2); if (this.pr2.dist < out.d) out.d = this.pr2.dist;
      if (out.lot || this.pr2.dist > 60) continue; const ctx = this.ctx(c.e); if (this.pr2.s < ctx.eg.sA - 2 || this.pr2.s > ctx.eg.sB + 2) continue;
      const side = this.pr2.lat < 0 ? -1 : 1, zf = -this.pr2.s, al = Math.abs(this.pr2.lat);
      for (const l of ctx.lots) if (l.side === side && zf <= l.zNear + 0.5 && zf >= l.zFar - 0.5 && al < l.backD + 1.5) { out.lot = true; break; }
    }
    this.index.nodesNear(x, z, 40, this.nodesTmp); for (const n of this.nodesTmp) out.node = Math.min(out.node, Math.hypot(n.x - x, n.z - z));
  }
  private readonly wildCand: Cand[] = []; private readonly pr2: Proj = { s: 0, lat: 0, dist: 0 };

  /** Is (x, z) on a road / kerb / sidewalk / junction? */
  onRoad(x: number, z: number): boolean { return this.hard(x, z, this._hit) && this._hit.road; }
  hit(x: number, z: number, out: SurfaceHit): void { if (!this.hard(x, z, out)) { out.y = this.lawn(x, z); out.surface = 'grass'; out.pad = false; out.road = false; } }
}
