import { InstancedMesh, Matrix4, type BufferGeometry, type Group, type Material } from 'three';

/** One drawable layer of a tree: shared geometry + material (+ the local transform of the model it came from). */
export interface TreeLayer { geo: BufferGeometry; mat: Material; local?: Matrix4; depth?: Material; cast: boolean }
/** One level of detail: its layers, the instance matrices to use (default: the tree's own) and the distance up to which it is used. */
export interface TreeTier { layers: TreeLayer[]; mats?: Matrix4[]; upTo: number }

/**
 * Distance LOD for the trees of one street / chunk unit. Every tier owns InstancedMeshes sized for all instances; a refresh only decides which
 * instance goes to which tier (by camera distance), copies matrices and sets `count`, so it creates nothing. The streamer calls `refresh` when the
 * camera has moved a few metres.
 */
export class TreeLod {
  private readonly meshes: InstancedMesh[][];
  private readonly tmp = new Matrix4();
  constructor(root: Group, private readonly ox: number, private readonly oz: number, private readonly pos: Array<[number, number]>, private readonly mats: Matrix4[], private readonly tiers: TreeTier[], label = 'tree') {
    const n = mats.length;
    this.meshes = tiers.map((t, ti) => t.layers.map((l) => {
      const m = new InstancedMesh(l.geo, l.mat, n); m.name = `${label}:${ti}`; m.castShadow = l.cast; m.receiveShadow = true; if (l.depth) m.customDepthMaterial = l.depth;
      for (let i = 0; i < n; i++) m.setMatrixAt(i, mats[i]!);
      m.computeBoundingSphere(); m.count = 0; m.visible = false; root.add(m); return m;       // the sphere covers every instance and stays valid
    }));
  }
  refresh(camX: number, camZ: number): void {
    const n = this.mats.length, T = this.tiers.length, cnt = new Array<number>(T).fill(0);
    for (let i = 0; i < n; i++) {
      const dx = this.ox + this.pos[i]![0] - camX, dz = this.oz + this.pos[i]![1] - camZ, d2 = dx * dx + dz * dz;
      let t = 0; while (t < T - 1 && d2 >= this.tiers[t]!.upTo * this.tiers[t]!.upTo) t++;
      const tier = this.tiers[t]!, base = tier.mats?.[i] ?? this.mats[i]!, c = cnt[t]!++;
      for (let k = 0; k < tier.layers.length; k++) { const l = tier.layers[k]!; this.meshes[t]![k]!.setMatrixAt(c, l.local ? this.tmp.multiplyMatrices(base, l.local) : base); }
    }
    for (let t = 0; t < T; t++) for (const m of this.meshes[t]!) { m.count = cnt[t]!; m.visible = cnt[t]! > 0; if (cnt[t]! > 0) m.instanceMatrix.needsUpdate = true; }
  }
  dispose(): void { for (const t of this.meshes) for (const m of t) m.dispose(); }
}
