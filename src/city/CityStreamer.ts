/**
 * Streams the city around the player: street surfaces, junctions and lawn chunks (later also lots, houses, fences, trees, props) are built
 * as the player approaches and released behind. Everything is a pure function of (seed, position), so what you left is rebuilt identically
 * when you return. Builds are time-sliced (a few ms per frame); `preload` builds synchronously for the spawn area.
 */
import { Group, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D, type Sprite } from 'three';
import type { CollisionWorld, Collider } from '../physics/Collision2D';
import type { GroundMaterials } from '../world/GroundMesh';
import type { CityWorld } from './CityWorld';
import { LAWN_CHUNK, buildLawnChunk } from './LawnMesh';
import type { NetEdge, NetNode } from './Net';
import { buildEdgeFurniture } from './Furniture';
import { buildWoods } from './Woods';
import { buildEdgeLots, type CityAssets } from './LotBuild';
import { buildWarmGroup } from './WarmUp';
import { buildEdgeUnit, buildJunctionUnit, type Unit } from './RoadMesh';
import { TreeLod, TreePool } from './TreeLod';
import { CityBatch } from './CityBatch';

/** `?batch=0` draws every street and woods square on its own again, as before stage 8 (to compare the look and the frame times). */
export function batchingOn(): boolean { return typeof location === 'undefined' || new URLSearchParams(location.search).get('batch') !== '0'; }

interface Rec { unit: Unit; colliders: Collider[]; x: number; z: number }
const edgeOf = (k: string): string => k.slice(2);
/** A build is either a plain function or a generator that yields between steps (so it can be spread over frames). */
type BuildResult = Unit | Generator<void, Unit, void>;
interface Job { key: string; d: number; build: () => BuildResult; x: number; z: number }
const isGen = (r: BuildResult): r is Generator<void, Unit, void> => typeof (r as Generator).next === 'function';
function runToEnd(r: BuildResult): Unit { if (!isGen(r)) return r; let s = r.next(); while (!s.done) s = r.next(); return s.value; }

export class CityStreamer {
  readonly group = new Group();
  private readonly recs = new Map<string, Rec>(); private queue: Job[] = []; private lastX = Infinity; private lastZ = Infinity; private dirty = true;
  readonly stats = { edges: 0, lots: 0, junctions: 0, chunks: 0, woods: 0, triangles: 0, colliders: 0, queued: 0, lastBuildMs: 0, worstBuildMs: 0, /** the longest single slice of a build (what a frame actually waits for) */ worstSliceMs: 0, worstSliceKey: '' };
  /** Fired when a street's lots appear / go (the Lab hooks street lights and porch lights to it). */
  onLoad: ((key: string, unit: Unit) => void) | null = null; onUnload: ((key: string, unit: Unit) => void) | null = null;
  constructor(readonly world: CityWorld, private readonly mats: GroundMaterials, private readonly collision: CollisionWorld, private readonly assets: CityAssets | null = null, readonly radius = 170, private readonly margin = 45) { const on = batchingOn(); this.group.add(this.trees.group, this.houses.group); TreeLod.pool = on ? this.trees : null; CityBatch.current = on ? this.houses : null; this.group.name = 'city'; }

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

  /**
   * A unit's own geometry (merged houses, fences, road and lawn meshes: megabytes) is uploaded to the GPU by the first draw that includes it; on the integrated GPU that is a
   * 40-100 ms stall. So a finished unit's big meshes are switched on a few megabytes per frame instead of all at once (they sit 100-170 m away in the fog; the whole unit is
   * complete within a few frames). `preload` (loading screen, stills) shows everything at once.
   */
  private reveals: Array<{ o: Object3D; bytes: number }> = [];
  static readonly REVEAL_BYTES_PER_FRAME = 1_200_000;
  private static bytesOf(root: Object3D): number { let b = 0; root.traverse((c) => { const g = (c as Mesh).geometry as BufferGeometry | undefined; if (!g || (c as InstancedMesh).isInstancedMesh || g.userData['shared']) return; for (const k in g.attributes) b += g.attributes[k]!.array.byteLength; if (g.index) b += g.index.array.byteLength; }); return b; }
  private revealAll(): void { for (const r of this.reveals) r.o.visible = true; this.reveals.length = 0; }
  /** The build that is being spread over frames (at most one at a time). */
  private active: { job: Job; gen: Generator<void, Unit, void>; ms: number; n: number } | null = null;
  private slice(key: string, ms: number): void { if (ms > this.stats.worstSliceMs) { this.stats.worstSliceMs = ms; this.stats.worstSliceKey = key; } }
  private finish(j: Job, unit: Unit, spent: number): void {
    const t0 = performance.now() - spent; const colliders: Collider[] = [];
    unit.group.name = j.key; this.group.add(unit.group);
    // nothing in a unit ever moves: compute the world matrices once and stop three recomposing and multiplying thousands of them every frame
    if (this.progressive) for (const c of unit.group.children) { if ((c as InstancedMesh).isInstancedMesh) continue; const bytes = CityStreamer.bytesOf(c); if (bytes < 150_000) continue; c.visible = false; this.reveals.push({ o: c, bytes }); }
    unit.group.updateMatrixWorld(true); unit.group.traverse((o) => { if ((o as Sprite).isSprite) return; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; });   // (an ancestor that does update forces every descendant to multiply, unless the descendant opts out as well; the lamp halos are sprites the Lab rescales every frame: they keep updating)
    for (const c of unit.colliders) { const b: Collider = this.collision.addBox(c.cx, c.cz, c.hx, c.hz, c.rot, c.tag); if (c.top !== undefined) b.top = c.top; colliders.push(b); }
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
  /** One of everything the streets can draw (see WarmUp.ts): render it once at load so no first-use compile or upload happens during a walk. Null without assets. */
  warmGroup(): Group | null { return this.assets ? buildWarmGroup(this.assets, this.world.lib) : null; }
  has(key: string): boolean { return this.recs.has(key); }
  get unitCount(): number { return this.recs.size; }

  /** Per frame: re-plan when the player has moved, then build queued units for up to `budgetMs`. */
  update(x: number, z: number, budgetMs = 5): void {
    this.camX = x; this.camZ = z;
    for (let budget = CityStreamer.REVEAL_BYTES_PER_FRAME; this.reveals.length && budget > 0;) { const r = this.reveals.shift()!; r.o.visible = true; budget -= r.bytes; }
    if (Math.hypot(x - this.tickX, z - this.tickZ) > 3) { this.tickX = x; this.tickZ = z; for (const r of this.recs.values()) r.unit.tick?.(x, z); }
    if (this.dirty || Math.hypot(x - this.lastX, z - this.lastZ) > 10) { this.lastX = x; this.lastZ = z; this.dirty = false; this.plan(x, z); }
    const t0 = performance.now();
    while (performance.now() - t0 < budgetMs) {
      if (!this.active) {
        let j: Job | undefined; do { j = this.queue.shift(); } while (j && this.recs.has(j.key)); if (!j) break;
        const b0 = performance.now(), r = j.build(); if (isGen(r)) { this.active = { job: j, gen: r, ms: 0, n: 0 }; this.slice(j.key + '#ctx', performance.now() - b0); } else { this.slice(j.key, performance.now() - b0); this.finish(j, r, performance.now() - b0); continue; }
      }
      const a = this.active!, s0 = performance.now(), step = a.gen.next(), ds = performance.now() - s0; a.ms += ds; this.slice(a.job.key + '#' + a.n++, ds);
      if (step.done) { this.active = null; this.finish(a.job, step.value, a.ms); }
    }
    this.houses.flush(this.progressive ? CityStreamer.REVEAL_BYTES_PER_FRAME : Infinity);
    this.stats.queued = this.queue.length + (this.active ? 1 : 0);
  }
  /** Every street's and woods square's trees and ground cover, drawn together by block (TreeLod.ts) */
  readonly trees = new TreePool();
  /** Every street's houses, one draw per material (CityBatch.ts) */
  readonly houses = new CityBatch();
  /** Spread the GPU upload of finished units over frames (see `reveals`). Off for tools that want everything at once. */
  progressive = true;
  /** Build everything around (x, z) now (loading screen / tests / stills). */
  preload(x: number, z: number): void { this.preloadAll(x, z); this.houses.flush(); }
  private preloadAll(x: number, z: number): void { this.camX = this.tickX = x; this.camZ = this.tickZ = z; this.lastX = x; this.lastZ = z; this.dirty = false; this.plan(x, z); while (this.queue.length) { const j = this.queue.shift()!; if (!this.recs.has(j.key)) { const t = performance.now(), u = runToEnd(j.build()); this.finish(j, u, performance.now() - t); } } this.revealAll(); }
  dispose(): void { for (const k of [...this.recs.keys()]) this.release(k); }
}
