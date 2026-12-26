/**
 * Wild land: everything between the streets that is neither road, sidewalk nor part of a house lot (vacant lots, junction corners, the interior of
 * large blocks) is planted so there are no unexplained empty fields: woods deeper in, scattered trees and brush near the streets, now and then an
 * open meadow with brush only. One unit per 48 m chunk, aligned with the lawn chunks. Pure function of (seed, chunk).
 */
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { mulberry32, hash32 } from '../core/Rng';
import { noise2 } from '../world/Terrain';
import type { CityWorld } from './CityWorld';
import { LAWN_CHUNK } from './LawnMesh';
import { FERNS, GROUND, GROUND_SOLID, PINE, type GroundPiece } from './FloraSpecs';
import { TREES, type CityAssets } from './LotBuild';
import { posHash } from './PackSpecs';
import { zoneAt } from './Lots';
import { disposeGroup, type CircleCol, type Unit } from './RoadMesh';
import { TreeLod, type TreeLayer, type TreeTier } from './TreeLod';

const GRID = 6.0;
const info = { d: 0, lot: false, node: 0 };

/** A generator (see buildEdgeLots): the streets' grades it samples are computed first, one per slice. */
export function* buildWoods(world: CityWorld, ci: number, cj: number, assets: CityAssets): Generator<void, Unit, void> {
  for (const e of world.edgesNear(ci * LAWN_CHUNK + LAWN_CHUNK / 2, cj * LAWN_CHUNK + LAWN_CHUNK / 2, LAWN_CHUNK * 0.75)) { world.ctx(e); yield; }
  const x0 = ci * LAWN_CHUNK, z0 = cj * LAWN_CHUNK, rnd = mulberry32(hash32(world.seed, ci * 7919 + 13, cj * 104729 + 77));
  const root = new Group(); root.position.set(x0, 0, z0); const circles: CircleCol[] = [];
  const trees: Array<{ x: number; z: number; v: number; s: number; y: number }> = [], bushes: Array<{ x: number; z: number; v: number; s: number; y: number }> = [];
  const pines: Array<{ x: number; z: number; s: number; y: number }> = [], scans: Array<{ x: number; z: number; v: number; s: number; y: number }> = [], ground: Array<{ piece: GroundPiece; x: number; z: number; s: number; y: number }> = [];
  const n = Math.ceil(LAWN_CHUNK / GRID), f = assets.foliage, flora = assets.flora, nScan = assets.scanned.length - 3;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const x = x0 + (a + 0.5) * GRID + (rnd() - 0.5) * GRID * 0.8, z = z0 + (b + 0.5) * GRID + (rnd() - 0.5) * GRID * 0.8;
    if (x < x0 || x >= x0 + LAWN_CHUNK || z < z0 || z >= z0 + LAWN_CHUNK) continue;
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();                              // fixed draws per cell keep the layout stable when rules change
    world.wild(x, z, info); if (info.lot || info.d < 9.5 || info.node < 21) continue;
    if (world.onRoad(x, z)) continue;
    const zone = zoneAt(world.seed, x, z), wood = noise2(x / 46 + 3.1, z / 46 - 8.2, world.seed + 811);         // < -0.28: open meadow
    const depthK = Math.min(1, Math.max(0, (info.d - 9.5) / 24));                      // 0 at the verge … 1 deep inside a block
    const meadow = wood < -0.28 && info.d > 16;
    let pTree = meadow ? 0.04 : 0.30 + 0.50 * depthK; if (zone === 'quiet') pTree = Math.min(1, pTree * 1.25); else if (zone === 'established') pTree *= 0.82;
    const y = world.groundY(x, z);
    if (r1 < pTree) {
      // pines and the collection's broadleaf trees take a share of the woods (chosen by position, so the rest of the layout does not move)
      const hk = posHash(x * 1.7 + 11.3, z * 1.3 - 5.1), pPine = (zone === 'quiet' ? 0.30 : zone === 'neglected' ? 0.18 : 0.10) + 0.10 * depthK;
      if (flora?.pine && hk < pPine) { const ps = 0.7 + r3 * 0.5; pines.push({ x: x - x0, z: z - z0, s: ps, y }); circles.push({ x, z, r: Math.max(0.3, PINE.trunkR * ps * 1.8), tag: 'tree' }); }
      else if (nScan > 0 && hk < pPine + 0.30) { const v = 3 + Math.floor(posHash(x * 0.37, z * 0.91) * nScan), s = 0.75 + r3 * 0.6; scans.push({ x: x - x0, z: z - z0, v, s, y }); circles.push({ x, z, r: Math.max(0.3, assets.scanned[v]!.trunkR * s * 1.25), tag: 'tree' }); }
      else {
        const v = zone === 'neglected' && r2 < 0.30 ? 3 : r2 < 0.30 ? 0 : r2 < 0.58 ? 1 : r2 < 0.84 ? 4 : 3;
        const s = 0.75 + r3 * 0.6; trees.push({ x: x - x0, z: z - z0, v, s, y }); circles.push({ x, z, r: Math.max(0.3, TREES[v]!.trunkR * s * 1.25), tag: 'tree' });
      }
    } else {
      if (r4 < (meadow ? 0.55 : 0.28 + 0.3 * depthK)) bushes.push({ x: x - x0, z: z - z0, v: (r2 * 3) | 0, s: 0.7 + r3 * 0.9, y });
      if (flora) {   // ground cover: tufts in the open, ferns under the trees, daisies in the meadows, the odd willow shrub
        const gk = posHash(x * 2.3 + 1.1, z * 1.9 + 7.7), gs = posHash(x * 0.71 + 3.3, z * 1.13 - 2.2); let piece: GroundPiece | null = null, s = 1;
        if (gk < (meadow ? 0.30 : 0.10 + 0.04 * depthK)) { piece = 'tuft'; s = 1.3 + gs * 0.9; }
        else if (meadow && gk < 0.42) { piece = 'daisies'; s = 0.8 + gs * 0.6; }
        else if (!meadow && depthK > 0.25 && gk < 0.38) { piece = FERNS[Math.floor(gs * FERNS.length) % FERNS.length]!; s = 1.5 + gs * 0.9; }
        else if (!meadow && gk > 0.965) { piece = 'willow'; s = 1.2 + gs * 0.7; circles.push({ x, z, r: GROUND_SOLID.willow! * s, tag: 'bush' }); }
        if (piece) { const gx = Math.min(x0 + LAWN_CHUNK - 0.1, Math.max(x0 + 0.1, x + (gs - 0.5) * 4)), gz = Math.min(z0 + LAWN_CHUNK - 0.1, Math.max(z0 + 0.1, z + (gk * 7.3 % 1 - 0.5) * 4)); ground.push({ piece, x: gx - x0, z: gz - z0, s, y: world.groundY(gx, gz) }); }   // beside the cell's bush, not inside it
      }
    }
  }
  const q = new Quaternion(), up = new Vector3(0, 1, 0); let triangles = 0; const lods: TreeLod[] = []; const releases: Array<() => void> = [];
  const procLayers = (p: { bark: TreeLayer['geo']; leaves: TreeLayer['geo'] }, cast: boolean): TreeLayer[] => [{ geo: p.bark, mat: f.bark, cast }, { geo: p.leaves, mat: f.leaf, depth: f.leafDepth, cast }];
  TREES.forEach((_o, v) => {
    const list = trees.filter((t) => t.v === v); if (!list.length) return;
    const ms = list.map((t) => new Matrix4().compose(new Vector3(t.x, t.y - 0.02, t.z), q.setFromAxisAngle(up, rnd() * 6.283), new Vector3(t.s, t.s * (0.92 + rnd() * 0.16), t.s)));
    const tiers: TreeTier[] = [{ layers: procLayers(assets.trees[v]!, false), upTo: 24 }, { layers: procLayers(assets.treesFar[v]!, false), upTo: 62 }, { layers: procLayers(assets.treesFar2[v]!, false), upTo: Infinity }];
    lods.push(new TreeLod(root, x0, z0, list.map((t): [number, number] => [t.x, t.z]), ms, tiers)); triangles += list.length * 1500;
  });
  if (flora?.pine && pines.length) {
    const k = flora.pine, ms = pines.map((t) => new Matrix4().compose(new Vector3(t.x, t.y - 0.02, t.z), q.setFromAxisAngle(up, rnd() * 6.283), new Vector3(t.s, t.s, t.s)));
    lods.push(new TreeLod(root, x0, z0, pines.map((t): [number, number] => [t.x, t.z]), ms, [{ layers: k.near, upTo: 18 }, { layers: k.mid, upTo: 75 }, { layers: k.far1, upTo: 150 }, { layers: k.far2, upTo: Infinity }], 'pine')); triangles += pines.length * 4500;
  }
  for (let v = 3; v < assets.scanned.length; v++) {      // the collection's broadleaf trees: detailed near, the procedural crowns beyond (same silhouettes as on the lawns)
    const list = scans.filter((t) => t.v === v); if (!list.length) continue; const st = assets.scanned[v]!, fv = [1, 4, 0][v % 3]!, farK = st.height / Math.max(1, assets.treesFar[fv]!.height);
    const ms = list.map((t) => new Matrix4().compose(new Vector3(t.x, t.y - 0.02, t.z), q.setFromAxisAngle(up, rnd() * 6.283), new Vector3(t.s, t.s * (0.92 + rnd() * 0.16), t.s))), fs = ms.map((m) => m.clone().multiply(new Matrix4().makeScale(farK, farK, farK)));
    const near: TreeLayer[] = [{ geo: st.bark, mat: st.barkMat, local: st.barkLocal, cast: false }, { geo: st.leaves, mat: st.leafMat, local: st.leafLocal, depth: st.leafDepth, cast: false }];
    lods.push(new TreeLod(root, x0, z0, list.map((t): [number, number] => [t.x, t.z]), ms, [{ layers: near, upTo: 20 }, { layers: procLayers(assets.treesFar[fv]!, false), mats: fs, upTo: 62 }, { layers: procLayers(assets.treesFar2[fv]!, false), mats: fs, upTo: Infinity }], 'coll')); triangles += list.length * 15000;
  }
  if (flora && ground.length) {
    for (const piece of Object.keys(GROUND) as GroundPiece[]) {
      const list = ground.filter((g) => g.piece === piece), model = flora.ground.get(piece); if (!list.length || !model) continue;
      const ms = list.map((g) => new Matrix4().compose(new Vector3(g.x, g.y - 0.02, g.z), q.setFromAxisAngle(up, rnd() * 6.283), new Vector3(g.s, g.s, g.s)));
      lods.push(new TreeLod(root, x0, z0, list.map((g): [number, number] => [g.x, g.z]), ms, [{ layers: model.layers.map((l) => ({ geo: l.geo, mat: l.mat, cast: false })), upTo: GROUND[piece].reach }, { layers: [], upTo: Infinity }], 'g-' + piece)); triangles += list.length * model.triangles * 0.3;
    }
  }
  for (let v = 0; v < 3; v++) {
    const list = bushes.filter((b) => b.v === v); if (!list.length) continue; const parts = assets.bushes[v]!;
    const ms = list.map((t) => new Matrix4().compose(new Vector3(t.x, t.y - 0.03, t.z), q.setFromAxisAngle(up, rnd() * 6.283), new Vector3(t.s, t.s * (0.8 + rnd() * 0.4), t.s)));
    if (TreeLod.pool) { const at = new Matrix4().makeTranslation(x0, 0, z0), w = ms.map((m) => new Matrix4().multiplyMatrices(at, m)); releases.push(TreeLod.pool.addStatic({ geo: parts.bark, mat: f.bark, cast: false }, w), TreeLod.pool.addStatic({ geo: parts.leaves, mat: f.leaf, depth: f.leafDepth, cast: false }, w)); triangles += list.length * 420; continue; }   // (drawn with every other square's, TreeLod.ts)
    const bark = new InstancedMesh(parts.bark, f.bark, list.length), leaf = new InstancedMesh(parts.leaves, f.leaf, list.length);
    ms.forEach((m, i) => { bark.setMatrixAt(i, m); leaf.setMatrixAt(i, m); });
    for (const m of [bark, leaf]) { m.receiveShadow = true; m.computeBoundingSphere(); } leaf.customDepthMaterial = f.leafDepth; root.add(bark, leaf); triangles += list.length * 420;
  }
  return { group: root, colliders: [], circles, triangles, tick: (x, z) => { for (const l of lods) l.refresh(x, z); }, dispose: () => { for (const l of lods) l.dispose(); for (const r of releases) r(); disposeGroup(root); } };
}
