import { BatchedMesh, Group, Matrix4, type BufferGeometry, type Material, type Mesh } from 'three';

/**
 * The houses of every street, drawn together (stage 8 of docs/EXPANSION/PLAN.md, STAGE8_POLISH.md). A street's houses were already one
 * mesh per material, but every street in view still drew its own copy of each (siding, roof, trim, the rooms of the walk-in houses): about
 * 130 draw calls and 100 more for the shadows on the street. Here each material's meshes from all the streets go into one BatchedMesh, which
 * draws them in one call (WEBGL_multi_draw) and still culls each street's piece against the view and the shadow cameras on its own, so
 * nothing more is drawn than before. A street that goes away frees its space for the next one of the same size or smaller, so walking
 * the town does not grow the buffers or re-upload them; new pieces are copied in over several frames like the streamer's other uploads.
 * Only opaque standard materials are batched (their shaders take three's batching chunk; see VERT_BODY in materials.ts).
 */
type Piece = { set: BatchSet; geo: BufferGeometry | null; world: Matrix4; gid: number; iid: number; dead: boolean; bytes: number };
const sig = (g: BufferGeometry): string => (g.index ? 'i' : 'n') + Object.keys(g.attributes).sort().map((k) => k + g.getAttribute(k).itemSize + (g.getAttribute(k).normalized ? 'n' : '')).join(',');
const vCount = (g: BufferGeometry): number => g.getAttribute('position').count;
const iCount = (g: BufferGeometry): number => g.index?.count ?? 0;
/** Space is reserved in powers of two (from 1,024): a freed space then fits any later piece of its size class, so a walk that keeps loading
 *  streets of every size reuses the same few spaces instead of leaving gaps that nothing fits (a size-class allocator, as in jemalloc). */
const sizeClass = (n: number): number => 2 ** Math.ceil(Math.log2(Math.max(n, 1024)));

class BatchSet {
  bm: BatchedMesh | null = null;
  readonly free: Array<{ gid: number; v: number; i: number }> = [];
  constructor(private readonly owner: CityBatch, readonly key: string, readonly mat: Material, readonly cast: boolean, readonly recv: boolean, readonly signature: string) {}
  private make(inst: number, v: number, i: number): BatchedMesh {
    const b = new BatchedMesh(inst, v, i, this.mat); b.name = 'batch:' + this.key.slice(0, 8); b.castShadow = this.cast; b.receiveShadow = this.recv; b.frustumCulled = false; b.perObjectFrustumCulled = true; b.sortObjects = false;
    b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; this.owner.group.add(b); return b;
  }
  place(p: Piece): void {
    const g = p.geo!, v = vCount(g), i = iCount(g);
    if (!this.bm) this.bm = this.make(32, Math.max(v * 12, 200_000), Math.max(i * 12, 400_000));
    const bm = this.bm;
    const rv = sizeClass(v), ri = g.index ? sizeClass(i) : 0;
    let best = -1; for (let k = 0; k < this.free.length; k++) { const f = this.free[k]!; if (f.v >= rv && f.i >= ri && f.v <= rv * 2 && (best < 0 || f.v + f.i < this.free[best]!.v + this.free[best]!.i)) best = k; }
    if (best >= 0) { const f = this.free.splice(best, 1)[0]!; bm.setGeometryAt(f.gid, g); p.gid = f.gid; this.owner.stats.reused++; }
    else {
      const B = bm as unknown as { _maxVertexCount: number; _maxIndexCount: number };
      if (rv > bm.unusedVertexCount || (g.index && ri > bm.unusedIndexCount)) bm.setGeometrySize(Math.max(B._maxVertexCount + rv, Math.ceil(B._maxVertexCount * 1.5)), Math.max(B._maxIndexCount + ri, Math.ceil(B._maxIndexCount * 1.5)));
      p.gid = bm.addGeometry(g, rv, g.index ? ri : -1); this.owner.stats.added++;
    }
    if (bm.instanceCount >= bm.maxInstanceCount) bm.setInstanceCount(Math.ceil(bm.maxInstanceCount * 1.5) + 1);
    p.iid = bm.addInstance(p.gid); bm.setMatrixAt(p.iid, p.world);
    g.dispose(); p.geo = null;
  }
  remove(p: Piece): void {
    const bm = this.bm!; bm.deleteInstance(p.iid);
    const info = bm.getGeometryRangeAt(p.gid) as { reservedVertexCount?: number; reservedIndexCount?: number; vertexCount: number; indexCount: number };
    this.free.push({ gid: p.gid, v: info.reservedVertexCount ?? info.vertexCount, i: Math.max(0, info.reservedIndexCount ?? info.indexCount) });   // (-1 when not indexed)   // (kept: the next piece that fits reuses it)
  }
}

export class CityBatch {
  /** Added once to the city's group (identity transform: the matrices are world). */
  readonly group = new Group();
  /** The batch every street joins as it is built (CityStreamer sets it); null keeps each street's own meshes. */
  static current: CityBatch | null = null;
  private readonly sets = new Map<string, BatchSet>();
  private readonly queue: Piece[] = [];
  /** pieces copied into new space / into the space of one that went */
  readonly stats = { added: 0, reused: 0 };
  constructor() { this.group.name = 'house-batch'; this.group.matrixAutoUpdate = false; }
  /** Whether this mesh can go in a batch: an opaque standard material, one material, a plain mesh. */
  static batchable(m: Mesh): boolean {
    const mat = m.material as Material & { isMeshStandardMaterial?: boolean };
    return !Array.isArray(m.material) && !!mat.isMeshStandardMaterial && !mat.transparent && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && !m.geometry.groups.length;
  }
  /** Take a static mesh out of its unit (the caller removes it) and draw it with the others of its material; `world` is its world matrix. Returns its release, or null when it can't join. */
  take(mesh: Mesh, world: Matrix4): (() => void) | null {
    if (!CityBatch.batchable(mesh)) return null;
    const mat = mesh.material as Material, g = mesh.geometry, s = sig(g), key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}|${s}`;
    let set = this.sets.get(key); if (!set) { set = new BatchSet(this, key, mat, mesh.castShadow, mesh.receiveShadow, s); this.sets.set(key, set); }
    let bytes = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) bytes += (g.getAttribute(k).array as ArrayLike<number> & { byteLength: number }).byteLength;
    const p: Piece = { set, geo: g, world: world.clone(), gid: -1, iid: -1, dead: false, bytes }; this.queue.push(p);
    return () => { if (p.dead) return; p.dead = true; if (p.iid >= 0) p.set.remove(p); else { p.geo?.dispose(); p.geo = null; } };
  }
  /** Copy queued pieces in, up to `bytes` this frame (Infinity for all). */
  flush(bytes = Infinity): void {
    while (this.queue.length && bytes > 0) { const p = this.queue.shift()!; if (p.dead) continue; p.set.place(p); bytes -= p.bytes; }
  }
  get pending(): number { return this.queue.length; }
  get size(): number { return this.sets.size; }
}
