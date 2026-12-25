/**
 * Everything the streets will ever draw, once, before the game starts. A material's shader is compiled and its textures and geometry are uploaded to the GPU the first
 * time it is drawn: in the middle of a walk that is a stall of 50-700 ms (worst on the integrated GPU). This builds one copy of every shared mesh / material combination
 * (house variants, trees at every level of detail, pines, collection trees, ground cover, bushes, props, cars) so the loading screen can render them once with the flashlight
 * on and off (both light setups compile their own shader variants) and the walk never meets a new material. Unit-specific meshes (roads, lawns, fences ...) are covered by
 * the units around the spawn that are built before this runs.
 */
import { Group, InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three';
import type { CityAssets } from './LotBuild';
import type { HouseLibrary } from './HouseLibrary';

export function buildWarmGroup(assets: CityAssets, lib: HouseLibrary): Group {
  const g = new Group(); g.name = 'warmup'; let slot = 0; const m4 = new Matrix4();
  const put = (geo: BufferGeometry, mat: Material, opt: { depth?: Material; local?: Matrix4 } = {}): void => {
    const im = new InstancedMesh(geo, mat, 1); const i = slot++; m4.makeTranslation(((i % 12) - 6) * 2.2, 0, -(6 + Math.floor(i / 12) * 2.2)); if (opt.local) m4.multiply(opt.local); im.setMatrixAt(0, m4);
    im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; if (opt.depth) im.customDepthMaterial = opt.depth; g.add(im);
  };
  const f = assets.foliage;
  // generated trees (every variant, every level of detail) and bushes
  for (const set of [assets.trees, assets.treesFar, assets.treesFar2]) for (const p of set) { put(p.bark, f.bark); put(p.leaves, f.leaf, { depth: f.leafDepth }); }
  for (const p of assets.bushes) { put(p.bark, f.bark); put(p.leaves, f.leaf, { depth: f.leafDepth }); }
  // the lawn's detailed trees and the collection's broadleaf trees
  for (const st of assets.scanned) { put(st.bark, st.barkMat, { local: st.barkLocal }); put(st.leaves, st.leafMat, { depth: st.leafDepth, local: st.leafLocal }); }
  // pines (four levels), ground cover
  const fl = assets.flora; if (fl) {
    if (fl.pine) for (const tier of [fl.pine.near, fl.pine.mid, fl.pine.far1, fl.pine.far2]) for (const l of tier) put(l.geo, l.mat, { depth: l.depth });
    for (const piece of fl.ground.values()) for (const l of piece.layers) put(l.geo, l.mat);
  }
  // props, wrecks / classics, the tarped car
  if (assets.pack) for (const piece of assets.pack.pieces.values()) for (const l of piece.layers) put(l.geo, l.mat);
  for (const car of Object.values(assets.cars)) if (car) for (const l of car.layers) put(l.geo, l.mat);
  if (assets.car) { const c = assets.car.clone(true); c.position.set(0, 0, -4); c.traverse((o) => { o.frustumCulled = false; }); g.add(c); }
  // houses: the downloaded models' layers, and one merged house of each generated variant (all siding / roof / trim / door / window-card materials; the first three walk-in, so the plaster, floor, tile, ceiling and glass compile here too)
  for (const v of lib.variants) if (v.glb) for (const l of v.glb.layers) put(l.geo, l.mat);
  const procs = lib.variants.filter((v) => !v.glb);
  if (procs.length) { const h = lib.build(procs.map((v, i) => ({ variant: v.index, x: ((i % 8) - 4) * 14, y: 0, z: -40 - Math.floor(i / 8) * 14, yaw: 0, neglect: i % 3 === 0 ? 0.8 : 0.1, open: i < 3 }))); h.traverse((o) => { o.frustumCulled = false; o.castShadow = true; }); g.add(h); }
  return g;
}
