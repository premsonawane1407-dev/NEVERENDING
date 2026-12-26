import { Frustum, Group, InstancedMesh, Matrix4, Sphere, Vector3, type BufferGeometry, type Camera, type Material } from 'three';

/** One drawable layer of a tree: shared geometry + material (+ the local transform of the model it came from). */
export interface TreeLayer { geo: BufferGeometry; mat: Material; local?: Matrix4; depth?: Material; cast: boolean }
/** One level of detail: its layers, the instance matrices to use (default: the tree's own) and the distance up to which it is used. */
export interface TreeTier { layers: TreeLayer[]; mats?: Matrix4[]; upTo: number }

/**
 * The trees, shrubs and ground cover of every street and woods square, drawn together (stage 8 of docs/EXPANSION/PLAN.md,
 * STAGE8_POLISH.md). Each unit used to own an InstancedMesh per tier and layer, so every street and every 48 m square of woods in view
 * cost its own draw calls for the same few models (about 250 on the street). Now all units' instances of one layer (the same geometry,
 * material, shadow material and shadow casting) go into one InstancedMesh, and the instances out of view are left out on the processor:
 * each frame the camera has moved or turned, every instance is tested against the view (a sphere around the tree) and only those inside,
 * or within `NEAR` of the camera (their shadows can fall into view), are drawn. So a kind of tree costs one draw call wherever it stands,
 * and no more triangles are drawn than before. Standing still costs nothing.
 */
const NEAR = 26;   // (within this, kept whatever the view: their shadows can fall into it)
type Slot = { buf: Float32Array; count: number };
class PoolMesh {
  readonly slots = new Map<object, Slot>();
  mesh: InstancedMesh;
  private readonly c: Vector3; private readonly r: number;   // the model's own bounding sphere: each instance is tested with it moved by its matrix
  constructor(private readonly pool: TreePool, readonly key: string, private readonly layer: TreeLayer) {
    if (!layer.geo.boundingSphere) layer.geo.computeBoundingSphere(); this.c = layer.geo.boundingSphere!.center.clone(); this.r = layer.geo.boundingSphere!.radius; this.mesh = this.make(256);
  }
  private make(cap: number): InstancedMesh {
    const l = this.layer, m = new InstancedMesh(l.geo, l.mat, cap); m.name = 'pool:' + this.key; m.castShadow = l.cast; m.receiveShadow = true; if (l.depth) m.customDepthMaterial = l.depth;
    m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; this.pool.group.add(m); return m;   // (culled per instance in pack)
  }
  pack(fr: Frustum, cx: number, cz: number): void {
    let n = 0; for (const s of this.slots.values()) n += s.count;
    if (n > this.mesh.instanceMatrix.count) { this.pool.group.remove(this.mesh); this.mesh.dispose(); this.mesh = this.make(Math.max(n, Math.ceil(this.mesh.instanceMatrix.count * 1.5))); }
    const arr = this.mesh.instanceMatrix.array as Float32Array, sp = TreePool.sphere, { x: lx, y: ly, z: lz } = this.c; let o = 0;
    for (const s of this.slots.values()) for (let i = 0; i < s.count; i++) {
      const b = i * 16, x = s.buf[b + 12]!, y = s.buf[b + 13]!, z = s.buf[b + 14]!, dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > NEAR * NEAR) {
        const e = s.buf, k = Math.max(Math.hypot(e[b]!, e[b + 1]!, e[b + 2]!), Math.hypot(e[b + 4]!, e[b + 5]!, e[b + 6]!), Math.hypot(e[b + 8]!, e[b + 9]!, e[b + 10]!));
        sp.center.set(e[b]! * lx + e[b + 4]! * ly + e[b + 8]! * lz + x, e[b + 1]! * lx + e[b + 5]! * ly + e[b + 9]! * lz + y, e[b + 2]! * lx + e[b + 6]! * ly + e[b + 10]! * lz + z); sp.radius = this.r * k;
        if (!fr.intersectsSphere(sp)) continue;
      }
      arr.set(s.buf.subarray(b, b + 16), o * 16); o++;
    }
    this.mesh.count = o; this.mesh.visible = o > 0; if (o > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { this.pool.group.remove(this.mesh); this.mesh.dispose(); }
}

export class TreePool {
  /** Added once to the city's group; holds every pooled mesh (identity transform: matrices are world). */
  readonly group = new Group();
  static readonly sphere = new Sphere(new Vector3(), 1);
  private readonly meshes = new Map<string, PoolMesh>();
  private dirty = false;
  private readonly fr = new Frustum(); private readonly pm = new Matrix4(); private readonly last = new Matrix4();
  private static ids = new WeakMap<object, number>(); private static next = 1;
  private static id(o: object | undefined): number { if (!o) return 0; let i = TreePool.ids.get(o); if (!i) { i = TreePool.next++; TreePool.ids.set(o, i); } return i; }
  constructor() { this.group.name = 'tree-pool'; this.group.matrixAutoUpdate = false; }
  /** The pooled mesh for this layer. */
  mesh(l: TreeLayer): PoolMesh {
    const key = `${TreePool.id(l.geo)}.${TreePool.id(l.mat)}.${TreePool.id(l.depth)}.${l.cast ? 1 : 0}`;
    let m = this.meshes.get(key); if (!m) { m = new PoolMesh(this, key, l); this.meshes.set(key, m); }
    return m;
  }
  mark(): void { this.dirty = true; }
  /** Re-pack every kind for this camera, when the trees changed or the camera moved or turned (once a frame). */
  cull(camera: Camera): void {
    camera.updateMatrixWorld(); this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.dirty && this.pm.equals(this.last)) return;
    this.last.copy(this.pm); this.dirty = false; this.fr.setFromProjectionMatrix(this.pm);
    const c = camera.matrixWorld.elements, cx = c[12]!, cz = c[14]!;
    for (const [k, m] of this.meshes) { if (m.slots.size === 0) { m.dispose(); this.meshes.delete(k); continue; } m.pack(this.fr, cx, cz); }
  }
  get size(): number { return this.meshes.size; }
  /** Things that never change tier (a street's bins and props): their world matrices go in once, culled like the trees. Returns the release. */
  addStatic(l: TreeLayer, world: Matrix4[]): () => void {
    const pm = this.mesh(l), slot: Slot = { buf: new Float32Array(world.length * 16), count: world.length };
    world.forEach((m, i) => m.toArray(slot.buf, i * 16)); pm.slots.set(slot, slot); this.mark();
    return () => { pm.slots.delete(slot); this.mark(); };
  }
}

/**
 * Distance LOD for the trees of one street / chunk unit. Every tier decides which instance goes to which tier (by camera distance) when the
 * camera has moved a few metres, and writes them into its slots in the shared pool (or, with no pool, into InstancedMeshes of its own).
 */
export class TreeLod {
  private readonly meshes: InstancedMesh[][] = [];
  private readonly slots: Array<Array<{ pm: PoolMesh; slot: Slot }>> = [];
  private readonly tmp = new Matrix4(); private readonly at = new Matrix4(); private readonly world = new Matrix4();
  constructor(root: Group, private readonly ox: number, private readonly oz: number, private readonly pos: Array<[number, number]>, private readonly mats: Matrix4[], private readonly tiers: TreeTier[], label = 'tree', private readonly pool: TreePool | null = TreeLod.pool) {
    const n = mats.length;
    if (pool) {
      this.at.makeTranslation(ox, 0, oz);                                                // (a unit's root is placed at (ox, 0, oz) and never turned)
      for (const t of tiers) this.slots.push(t.layers.map((l) => { const pm = pool.mesh(l), slot: Slot = { buf: new Float32Array(n * 16), count: 0 }; pm.slots.set(slot, slot); return { pm, slot }; }));
      return;
    }
    for (const [ti, t] of tiers.entries()) this.meshes.push(t.layers.map((l) => {
      const m = new InstancedMesh(l.geo, l.mat, n); m.name = `${label}:${ti}`; m.castShadow = l.cast; m.receiveShadow = true; if (l.depth) m.customDepthMaterial = l.depth;
      for (let i = 0; i < n; i++) m.setMatrixAt(i, mats[i]!);
      m.computeBoundingSphere(); m.count = 0; m.visible = false; root.add(m); return m;       // the sphere covers every instance and stays valid
    }));
  }
  /** The pool every new TreeLod joins (CityStreamer sets it); null keeps the old per-unit meshes. */
  static pool: TreePool | null = null;
  refresh(camX: number, camZ: number): void {
    const n = this.mats.length, T = this.tiers.length, cnt = new Array<number>(T).fill(0), pooled = this.slots.length > 0;
    for (let i = 0; i < n; i++) {
      const dx = this.ox + this.pos[i]![0] - camX, dz = this.oz + this.pos[i]![1] - camZ, d2 = dx * dx + dz * dz;
      let t = 0; while (t < T - 1 && d2 >= this.tiers[t]!.upTo * this.tiers[t]!.upTo) t++;
      const tier = this.tiers[t]!, base = tier.mats?.[i] ?? this.mats[i]!, c = cnt[t]!++;
      for (let k = 0; k < tier.layers.length; k++) {
        const l = tier.layers[k]!, m = l.local ? this.tmp.multiplyMatrices(base, l.local) : base;
        if (pooled) this.world.multiplyMatrices(this.at, m).toArray(this.slots[t]![k]!.slot.buf, c * 16);
        else this.meshes[t]![k]!.setMatrixAt(c, m);
      }
    }
    if (pooled) { for (let t = 0; t < T; t++) for (const s of this.slots[t]!) { s.slot.count = cnt[t]!; this.pool!.mark(); } return; }
    for (let t = 0; t < T; t++) for (const m of this.meshes[t]!) { m.count = cnt[t]!; m.visible = cnt[t]! > 0; if (cnt[t]! > 0) m.instanceMatrix.needsUpdate = true; }
  }
  dispose(): void {
    for (const t of this.meshes) for (const m of t) m.dispose();
    for (const t of this.slots) for (const s of t) { s.pm.slots.delete(s.slot); this.pool!.mark(); }
  }
}
