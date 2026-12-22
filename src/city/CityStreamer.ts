/**
 * Streams the city around the player: street surfaces, junctions and lawn chunks (later also lots, houses, fences, trees, props) are built
 * as the player approaches and released behind. Everything is a pure function of (seed, position), so what you left is rebuilt identically
 * when you return. Builds are time-sliced (a few ms per frame); `preload` builds synchronously for the spawn area.
 */
import { Group } from 'three';
import type { CollisionWorld, Collider } from '../physics/Collision2D';
import type { GroundMaterials } from '../world/GroundMesh';
import type { CityWorld } from './CityWorld';
import { LAWN_CHUNK, buildLawnChunk } from './LawnMesh';
import type { NetEdge, NetNode } from './Net';
import { buildEdgeFurniture } from './Furniture';
import { buildWoods } from './Woods';
import { buildEdgeLots, type CityAssets } from './LotBuild';
import { buildEdgeUnit, buildJunctionUnit, type Unit } from './RoadMesh';

interface Rec { unit: Unit; colliders: Collider[]; x: number; z: number }
const edgeOf = (k: string): string => k.slice(2);
interface Job { key: string; d: number; build: () => Unit; x: number; z: number }

export class CityStreamer {
  readonly group = new Group();
  private readonly recs = new Map<string, Rec>(); private queue: Job[] = []; private lastX = Infinity; private lastZ = Infinity; private dirty = true;
  readonly stats = { edges: 0, lots: 0, junctions: 0, chunks: 0, woods: 0, triangles: 0, colliders: 0, queued: 0, lastBuildMs: 0, worstBuildMs: 0 };
  /** Fired when a street's lots appear / go (the Lab hooks street lights and porch lights to it). */
  onLoad: ((key: string, unit: Unit) => void) | null = null; onUnload: ((key: string, unit: Unit) => void) | null = null;
  constructor(readonly world: CityWorld, private readonly mats: GroundMaterials, private readonly collision: CollisionWorld, private readonly assets: CityAssets | null = null, readonly radius = 170, private readonly margin = 45) { this.group.name = 'city'; }

  /** How far from the player each kind of unit is built: ground and roads out to the full radius, houses / poles / woods a little less (the fog has taken them by then). */
  private reach(kind: string): number { return kind === 'l' ? this.radius - 30 : kind === 'f' ? this.radius - 50 : kind === 'w' ? this.radius - 40 : this.radius; }
  private static rectDist(e: NetEdge, x: number, z: number): number { const dx = Math.max(e.x0 - x, 0, x - e.x1), dz = Math.max(e.z0 - z, 0, z - e.z1); return Math.hypot(dx, dz); }

  /** Work out which units should exist around (x, z), queue the missing ones nearest-first, release the ones that are too far. */
  private plan(x: number, z: number): void {
    const R = this.radius, w = this.world;
    const es = w.ensure(x - R - 70, z - R - 70, x + R + 70, z + R + 70);
    const want = new Map<string, Job>(); const nodes = new Map<string, NetNode>();
    for (const e of es) {
      const d = CityStreamer.rectDist(e, x, z); if (d > R) continue;
      want.set(`e:${e.id}`, { key: `e:${e.id}`, d, x: (e.x0 + e.x1) / 2, z: (e.z0 + e.z1) / 2, build: () => buildEdgeUnit(w.ctx(e), this.mats) });
      if (this.assets && d <= this.reach('l')) { const a = this.assets; want.set(`l:${e.id}`, { key: `l:${e.id}`, d: d + 14, x: (e.x0 + e.x1) / 2, z: (e.z0 + e.z1) / 2, build: () => buildEdgeLots(w, w.ctx(e), a) }); want.set(`f:${e.id}`, { key: `f:${e.id}`, d: d + 6, x: (e.x0 + e.x1) / 2, z: (e.z0 + e.z1) / 2, build: () => buildEdgeFurniture(w, w.ctx(e), a.poles) }); }
      nodes.set(e.a.id, e.a); nodes.set(e.b.id, e.b);
    }
    for (const n of nodes.values()) { const d = Math.hypot(n.x - x, n.z - z); if (d > R + 20) continue; want.set(`n:${n.id}`, { key: `n:${n.id}`, d: d - 8, x: n.x, z: n.z, build: () => buildJunctionUnit(w.roads.node(n), this.mats) }); }
    const c0 = Math.floor((x - R - LAWN_CHUNK) / LAWN_CHUNK), c1 = Math.floor((x + R + LAWN_CHUNK) / LAWN_CHUNK), r0 = Math.floor((z - R - LAWN_CHUNK) / LAWN_CHUNK), r1 = Math.floor((z + R + LAWN_CHUNK) / LAWN_CHUNK);
    for (let ci = c0; ci <= c1; ci++) for (let cj = r0; cj <= r1; cj++) {
      const cx = (ci + 0.5) * LAWN_CHUNK, cz = (cj + 0.5) * LAWN_CHUNK, d = Math.hypot(cx - x, cz - z) - LAWN_CHUNK * 0.5; if (d > R) continue;
      want.set(`c:${ci},${cj}`, { key: `c:${ci},${cj}`, d: d + 4, x: cx, z: cz, build: () => buildLawnChunk(w, ci, cj, this.mats.grass) });
      if (this.assets && d <= this.reach('w')) { const a = this.assets; want.set(`w:${ci},${cj}`, { key: `w:${ci},${cj}`, d: d + 16, x: cx, z: cz, build: () => buildWoods(w, ci, cj, a) }); }
    }
    // release what has drifted out (with hysteresis so walking back and forth at the edge does not thrash)
    for (const [k, rec] of [...this.recs]) {
      if (want.has(k)) continue; const d = (k.startsWith('e:') || k.startsWith('l:') || k.startsWith('f:')) ? CityStreamer.rectDist(w.index.edges.get(edgeOf(k))!, x, z) : Math.hypot(rec.x - x, rec.z - z) - (k.startsWith('c:') || k.startsWith('w:') ? LAWN_CHUNK * 0.5 : 0);
      if (d > this.reach(k[0]!) + this.margin) this.release(k);
    }
    this.queue = [...want.values()].filter((j) => !this.recs.has(j.key)).sort((a, b) => a.d - b.d); this.stats.queued = this.queue.length;
  }

  private build(j: Job): void {
    const t0 = performance.now(); const unit = j.build(); const colliders: Collider[] = [];
    unit.group.name = j.key; this.group.add(unit.group);
    for (const c of unit.colliders) colliders.push(this.collision.addBox(c.cx, c.cz, c.hx, c.hz, c.rot, c.tag));
    for (const c of unit.circles ?? []) colliders.push(this.collision.addCircle(c.x, c.z, c.r, c.tag));
    this.recs.set(j.key, { unit, colliders, x: j.x, z: j.z });
    const k = j.key[0]; if (k === 'e') this.stats.edges++; else if (k === 'l' || k === 'f') this.stats.lots++; else if (k === 'n') this.stats.junctions++; else if (k === 'w') this.stats.woods++; else this.stats.chunks++;
    unit.tick?.(this.camX, this.camZ);
    this.onLoad?.(j.key, unit);
    this.stats.triangles += unit.triangles; this.stats.colliders += colliders.length;
    const ms = performance.now() - t0; this.stats.lastBuildMs = ms; this.stats.worstBuildMs = Math.max(this.stats.worstBuildMs, ms);
  }
  private release(k: string): void {
    const rec = this.recs.get(k); if (!rec) return; this.recs.delete(k);
    this.group.remove(rec.unit.group); rec.unit.dispose(); for (const c of rec.colliders) this.collision.remove(c);
    this.onUnload?.(k, rec.unit);
    const t = k[0]; if (t === 'e') { this.stats.edges--; this.world.forget(this.world.index.edges.get(edgeOf(k))!); } else if (t === 'l' || t === 'f') this.stats.lots--; else if (t === 'n') this.stats.junctions--; else if (t === 'w') this.stats.woods--; else this.stats.chunks--;
    this.stats.triangles -= rec.unit.triangles; this.stats.colliders -= rec.colliders.length;
  }
  private camX = 0; private camZ = 0; private tickX = 1e9; private tickZ = 1e9;
  has(key: string): boolean { return this.recs.has(key); }
  get unitCount(): number { return this.recs.size; }

  /** Per frame: re-plan when the player has moved, then build queued units for up to `budgetMs`. */
  update(x: number, z: number, budgetMs = 5): void {
    this.camX = x; this.camZ = z;
    if (Math.hypot(x - this.tickX, z - this.tickZ) > 3) { this.tickX = x; this.tickZ = z; for (const r of this.recs.values()) r.unit.tick?.(x, z); }
    if (this.dirty || Math.hypot(x - this.lastX, z - this.lastZ) > 10) { this.lastX = x; this.lastZ = z; this.dirty = false; this.plan(x, z); }
    const t0 = performance.now();
    while (this.queue.length && (performance.now() - t0 < budgetMs)) { const j = this.queue.shift()!; if (!this.recs.has(j.key)) this.build(j); }
    this.stats.queued = this.queue.length;
  }
  /** Build everything around (x, z) now (loading screen / tests / stills). */
  preload(x: number, z: number): void { this.camX = this.tickX = x; this.camZ = this.tickZ = z; this.lastX = x; this.lastZ = z; this.dirty = false; this.plan(x, z); while (this.queue.length) { const j = this.queue.shift()!; if (!this.recs.has(j.key)) this.build(j); } }
  dispose(): void { for (const k of [...this.recs.keys()]) this.release(k); }
}
