/**
 * The downloaded vegetation turned into things the city can plant (names, sizes and credits: FloraSpecs.ts, assets/manifest.json):
 *  - a pine (two detail levels from the model, plus two cheap proxies for the distance) and five broadleaf trees from "Realistic Trees Collection", built exactly like the
 *    scanned trees of the lawns (bark + leaf cards with outward crown normals) so they can be mixed with them;
 *  - ground cover: a grass tuft, a daisy patch, a willow shrub and ferns, flattened to one geometry per material for instancing.
 * Leaf cards are cut-outs (alpha test, both faces, shared fog); nothing here casts light, only shadows when asked.
 */
import { BufferGeometry, CylinderGeometry, Matrix4, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, SphereGeometry, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ScannedTree } from '../world/ScannedTrees';
import { cardLeafMaterial } from '../world/TreeGen';
import { patchMaterial } from '../world/materials';
import { COLLECTION_TREES, GROUND, PINE, type GroundPiece, type TreeSource } from './FloraSpecs';
import { floatGeometry } from './GeoUtil';
import type { TreeLayer } from './TreeLod';
import { flatten, shadeNormals, type PackModel } from './StreetPack';

/** three's loader sanitises node names: whitespace -> '_', and  . : / [ ]  are removed. */
export const sanitizeName = (s: string): string => s.replace(/\s/g, '_').replace(/[[\].:/]/g, '');

export interface PineKit { near: TreeLayer[]; mid: TreeLayer[]; far1: TreeLayer[]; far2: TreeLayer[]; height: number; trunkR: number }
export interface Flora { pine: PineKit | null; /** broadleaf trees: appended to the scanned trees of the lawns */ trees: ScannedTree[]; ground: Map<GroundPiece, PackModel> }

const meshesNamed = (model: Object3D, names: string[]): Mesh[] => { const want = new Set(names.map(sanitizeName)); const out: Mesh[] = []; model.traverse((o) => { if ((o as Mesh).isMesh && want.has(o.name)) out.push(o as Mesh); }); return out; };

interface TreeGeo { bark: BufferGeometry; leaves: BufferGeometry; barkSrc: MeshStandardMaterial; leafMap: Texture; height: number }

/** Bakes the branches and the leaf cards of one tree into float geometry: trunk centre on the origin, ground at y = 0, scaled to metres; leaf normals point out of the crown. */
function bakeTree(model: Object3D, src: TreeSource, groundY?: number): TreeGeo | null {
  model.updateWorldMatrix(true, true); const bm = meshesNamed(model, src.branches), lm = meshesNamed(model, src.leaves); if (!bm.length || !lm.length) return null;
  const bake = (ms: Mesh[]): BufferGeometry => { const gs = ms.map((m) => { const g = floatGeometry(m.geometry); g.applyMatrix4(m.matrixWorld); return g; }); const g = gs.length > 1 ? mergeGeometries(gs, false)! : gs[0]!; if (gs.length > 1) for (const x of gs) x.dispose(); return g; };
  const bark = bake(bm), leaves = bake(lm); bark.computeBoundingBox(); const bb = bark.boundingBox!, h = bb.max.y - bb.min.y;
  const base = groundY ?? bb.min.y, top = bb.max.y, p = bark.getAttribute('position'); let sx = 0, sz = 0, n = 0;   // (`bb` is updated in place by the transforms below: its numbers are read first)
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > bb.min.y + 0.12 * h && y < bb.min.y + 0.25 * h) { sx += p.getX(i); sz += p.getZ(i); n++; } }
  const cx = n ? sx / n : (bb.min.x + bb.max.x) / 2, cz = n ? sz / n : (bb.min.z + bb.max.z) / 2;
  for (const g of [bark, leaves]) { g.translate(-cx, -base, -cz); g.scale(src.scale, src.scale, src.scale); }
  leaves.computeBoundingBox(); const lb = leaves.boundingBox!; shadeNormals(leaves, 'crown', [lb.min.x, lb.min.y, lb.min.z], [lb.max.x, lb.max.y, lb.max.z]);
  for (const g of [bark, leaves]) g.computeBoundingSphere();
  const ls = lm[0]!.material as MeshStandardMaterial;
  return { bark, leaves, barkSrc: bm[0]!.material as MeshStandardMaterial, leafMap: ls.map as Texture, height: (top - base) * src.scale };
}

const barkMaterial = (src: MeshStandardMaterial): MeshStandardMaterial => { const m = patchMaterial(src.clone(), { feature: 'none', fog: 'normal' }); m.roughness = 0.95; m.metalness = 0; m.normalScale.set(1.1, 1.1); return m; };

function treeLayers(t: TreeGeo, tint: [number, number, number], cast: boolean): { layers: TreeLayer[]; bark: MeshStandardMaterial; leaf: MeshStandardMaterial; depth: MeshDepthMaterial } {
  for (const g of [t.bark, t.leaves]) g.userData['shared'] = true;
  const bark = barkMaterial(t.barkSrc), leaf = cardLeafMaterial(t.leafMap, false, 1),  depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: t.leafMap, alphaTest: 0.5 });
  leaf.color.setRGB(tint[0], tint[1], tint[2]); for (const m of [bark, leaf, depth]) m.userData['shared'] = true;
  return { layers: [{ geo: t.bark, mat: bark, cast }, { geo: t.leaves, mat: leaf, depth, cast }], bark, leaf, depth };
}

/** Two stand-ins for a pine seen from far away: a bare trunk with an oval crown on top (this pine is tall with its needles in the upper half). */
function pineProxy(height: number, detail: 1 | 2): TreeLayer[] {
  const seg = detail === 1 ? 6 : 4, trunk = new CylinderGeometry(0.16, 0.28, height * 0.82, seg, 1).translate(0, height * 0.41, 0);
  const crown = new SphereGeometry(1, detail === 1 ? 8 : 6, detail === 1 ? 5 : 4).scale(2.5, height * 0.27, 2.5).translate(0, height * 0.74, 0);
  trunk.userData['shared'] = true; crown.userData['shared'] = true;
  const tm = patchMaterial(new MeshStandardMaterial({ color: 0x4a3d33, roughness: 1, metalness: 0 }), { feature: 'none', fog: 'normal' });
  const cm = patchMaterial(new MeshStandardMaterial({ color: 0x2f3a21, roughness: 1, metalness: 0 }), { feature: 'none', fog: 'normal' });
  tm.userData['shared'] = true; cm.userData['shared'] = true;
  return [{ geo: trunk, mat: tm, cast: false }, { geo: crown, mat: cm, cast: false }];
}

/** Ground cover materials: leaf cards become alpha-tested double-sided cut-outs with the shared fog; opaque parts (stems, bark) get the same fog. */
function foliageMaterial(gain: number): (m: Material) => Material {
  const cache = new Map<Material, Material>();
  return (m) => {
    let r = cache.get(m); if (r) return r; const s = m as MeshStandardMaterial;
    if (s.map && (s.transparent || s.alphaTest > 0)) r = cardLeafMaterial(s.map, false, gain);
    else { const c = patchMaterial(s.clone(), { feature: 'none', fog: 'normal' }) as MeshStandardMaterial; c.roughness = Math.max(0.85, c.roughness); c.metalness = 0; r = c; }
    r.userData['shared'] = true; cache.set(m, r); return r;
  };
}

export interface FloraModels { pine?: Object3D | null; pineLod?: Object3D | null; collection?: Object3D | null; grass_tufts?: Object3D | null; daisies?: Object3D | null; willow_shrub?: Object3D | null; vegetation_pack?: Object3D | null }

export function prepareFlora(models: FloraModels): Flora {
  // ---- pine
  let pine: PineKit | null = null;
  const hi = models.pine ? bakeTree(models.pine, PINE, PINE.groundY) : null;
  if (hi) {
    const lo = models.pineLod ? bakeTree(models.pineLod, PINE, PINE.groundY) : null;
    pine = { near: treeLayers(hi, PINE.tint, true).layers, mid: lo ? treeLayers(lo, PINE.tint, false).layers : treeLayers(hi, PINE.tint, false).layers, far1: pineProxy(hi.height, 1), far2: pineProxy(hi.height, 2), height: hi.height, trunkR: PINE.trunkR };
  }
  // ---- broadleaf trees of the collection (same record as the lawn's scanned trees, so every placement rule for those works for these)
  const trees: ScannedTree[] = [];
  if (models.collection) for (const src of COLLECTION_TREES) {
    const t = bakeTree(models.collection, src); if (!t) continue; const L = treeLayers(t, src.tint, true), I = new Matrix4();
    trees.push({ bark: t.bark, leaves: t.leaves, barkLocal: I, leafLocal: I.clone(), barkMat: L.bark, leafMat: L.leaf, leafDepth: L.depth, height: t.height, trunkR: src.trunkR });
  }
  // ---- ground cover
  const ground = new Map<GroundPiece, PackModel>();
  for (const piece of Object.keys(GROUND) as GroundPiece[]) {
    const spec = GROUND[piece], model = models[spec.source]; if (!model) continue;
    const nodes = spec.nodes.length ? spec.nodes : leafNodeNames(model);
    const p = flatten(model, { nodes, yaw: 0, anchor: 'bbox', material: foliageMaterial(spec.gain), normals: spec.normals }); if (p) ground.set(piece, p);
  }
  return { pine, trees, ground };
}

/** every mesh node of a model that is used whole */
function leafNodeNames(model: Object3D): string[] { const out: string[] = []; model.traverse((o) => { if ((o as Mesh).isMesh) out.push(o.name); }); return out; }

