import { BufferGeometry, Float32BufferAttribute, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, Vector3, type Group, type Mesh, type Material, type Matrix4, type Texture } from 'three';
import { cardLeafMaterial } from './TreeGen';
import { patchMaterial } from './materials';

/**
 * The three detailed broadleaf trees from the owner-supplied "Small Trees" model (CC BY 4.0, see assets/CREDITS.md), prepared for instancing:
 *  - geometry is used as decoded (quantised, with the dequantisation scale kept in `*Local`, so nothing is re-rounded),
 *  - leaf cards get outward "crown" normals so a canopy shades like a volume (the card normals in the file point straight up/down, which is
 *    what produced the black patches), and a leaf material that keeps them on both faces,
 *  - bark/leaf materials use the shared fog.
 */
export interface ScannedTree { bark: BufferGeometry; leaves: BufferGeometry; barkLocal: Matrix4; leafLocal: Matrix4; barkMat: MeshStandardMaterial; leafMat: MeshStandardMaterial; leafDepth: MeshDepthMaterial; height: number; trunkR: number }

export function prepareScannedTrees(model: Group, names = ['tree_a', 'tree_b', 'tree_c']): ScannedTree[] {
  const out: ScannedTree[] = [];
  const barkMats = new Map<Material, MeshStandardMaterial>(); const leafMats = new Map<Texture, MeshStandardMaterial>(); const depthMats = new Map<Texture, MeshDepthMaterial>();
  for (const n of names) {
    const g = model.getObjectByName(n); if (!g) continue;
    g.updateMatrixWorld(true);
    const meshes: Mesh[] = []; g.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
    const leafMesh = meshes.find((m) => /leaf|leaves/i.test(m.name) || /leaf/i.test((m.material as Material).name)); const barkMesh = meshes.find((m) => m !== leafMesh);
    if (!leafMesh || !barkMesh) continue;
    const src = barkMesh.material as MeshStandardMaterial;
    let barkMat = barkMats.get(src);
    if (!barkMat) { barkMat = patchMaterial(src.clone(), { feature: 'none', fog: 'normal' }); barkMat.roughness = 0.95; barkMat.metalness = 0; barkMat.normalScale.set(1.1, 1.1); barkMats.set(src, barkMat); }
    const lsrc = leafMesh.material as MeshStandardMaterial; const lmap = lsrc.map as Texture;
    let leafMat = leafMats.get(lmap); if (!leafMat) { leafMat = cardLeafMaterial(lmap, false, 1.35); leafMats.set(lmap, leafMat); }
    let leafDepth = depthMats.get(lmap); if (!leafDepth) { leafDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: lmap, alphaTest: 0.5 }); depthMats.set(lmap, leafDepth); }
    // crown normals: from the centre of the leaf cloud (in the geometry's own space), biased upward a little like sky-lit foliage
    const geo = leafMesh.geometry.clone(); const pos = geo.getAttribute('position'); const c = new Vector3(); const p = new Vector3();
    let ymin = Infinity, ymax = -Infinity;
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); c.add(p); ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y); }
    c.multiplyScalar(1 / pos.count); c.y = ymin + (ymax - ymin) * 0.45;
    const nrm = new Float32Array(pos.count * 3); const up = (ymax - ymin) * 0.25;
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).sub(c); p.y += up * 0.6; p.normalize(); nrm[i * 3] = p.x; nrm[i * 3 + 1] = p.y; nrm[i * 3 + 2] = p.z; }
    geo.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
    geo.computeBoundingSphere();
    // height / trunk radius for placement + collision (world units, from the dequantised bark bounds)
    barkMesh.geometry.computeBoundingBox(); const bb = barkMesh.geometry.boundingBox!.clone().applyMatrix4(barkMesh.matrix);
    out.push({ bark: barkMesh.geometry, leaves: geo, barkLocal: barkMesh.matrix.clone(), leafLocal: leafMesh.matrix.clone(), barkMat, leafMat, leafDepth, height: bb.max.y - bb.min.y, trunkR: 0.17 });
  }
  return out;
}
