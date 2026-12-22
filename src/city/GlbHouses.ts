/**
 * Buildings from the owner's downloaded models (CC-BY or owner-approved, credits generated from assets/manifest.json). Each model is flattened once
 * into one merged geometry per material, centred on its footprint, so a street instances them like any other house: a handful of draw calls per
 * variant. The model's front faces +z (the same convention as the procedural houses). Enterable buildings also carry the doorway cut out of
 * the walls, wall colliders generated from the geometry (tools/city/colliders.mjs), ceiling / roof slabs and the props lying around inside.
 */
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, MeshStandardMaterial, type Material, type Mesh, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchMaterial } from '../world/materials';
import type { PropKind } from '../world/Yard';
import { floatGeometry } from './GeoUtil';
import { darkGlass, gradeMaterial, isPlainGlass, type GradeOpts } from './GlbGrade';
import type { Zone } from './Lots';

type Box6 = [number, number, number, number, number, number];
export interface GlbHouseSpec {
  /** file name in public/assets/models (without .glb) */ name: string;
  /** uniform scale from the model's own units to metres */ scale: number;
  /** door position along the house's local x (centred footprint) */ doorX: number;
  /** wall-light positions: x, height, and distance from the FRONT face (negative = in front of it) */ lights: Array<[number, number, number]>;
  /** chance of being picked for a new lot, per zone */ weight: Record<Zone, number>;
  /** the walls' rectangle x0, x1, z0, z1 relative to the model's bounding-box centre: becomes the footprint and the origin (default: the bounding box) */ shell?: [number, number, number, number];
  /** the model's lowest point is its floor (y = 0 in the building frame) */ floorAtMin?: boolean;
  /** doorways: triangles inside are removed (building frame: x0, x1, y0, y1, z0, z1) */ holes?: Box6[];
  /** wall colliders [cx, cz, hx, hz] in the building frame; when present they replace the solid footprint box */ colliders?: Array<[number, number, number, number]>;
  /** ceiling / roof slabs: y range above the floor */ slabs?: Array<[number, number]>;
  /** per-model tweak of the street grade (GlbGrade): saturation, value, shoulder, metalness ceiling, roughness floor, splash-zone dirt */ grade?: GradeOpts;
  /** things lying around inside (building frame) */ props?: Array<{ kind: PropKind; x: number; z: number; ry: number }>;
}
export interface GlbHouse { spec: GlbHouseSpec; layers: Array<{ geo: BufferGeometry; mat: Material }>; w: number; d: number; h: number; triangles: number }

/** The owner's models, with their measured doors / lights (see tools/city/viewer.mjs, tools/city/colliders.mjs). */
export const GLB_HOUSES: GlbHouseSpec[] = [
  { name: 'us_house_a', scale: 1, doorX: 2.9, lights: [[2.9, 2.2, 0.1]], weight: { established: 0.05, quiet: 0.07, neglected: 0.16 } },
  { name: 'suburban_house_b', scale: 1, doorX: 0, lights: [[0, 2.4, 1.2]], grade: { sat: 0.5, gain: 0.46, knee: 0.9, damp: 0.3 }, weight: { established: 0.07, quiet: 0.11, neglected: 0.0 } },
  { name: 'modern_house_c', scale: 40, doorX: -4.2, lights: [[-4.2, 2.4, 0.2]], weight: { established: 0.0, quiet: 0.09, neglected: 0.0 } },
  // old stilt shack with a rusty tin roof: an outbuilding for the woodsy and run-down districts (exterior only: its floor is three metres up, reached by ramps)
  { name: 'rusty_house', scale: 12, doorX: 0, lights: [], weight: { established: 0.0, quiet: 0.02, neglected: 0.06 } },
];

let slabMat: MeshStandardMaterial | null = null;
const slabMaterial = (): MeshStandardMaterial => (slabMat ??= patchMaterial(new MeshStandardMaterial({ color: 0x2b2926, roughness: 0.95, metalness: 0 }), { feature: 'grime', fog: 'normal' }) as MeshStandardMaterial);

/** Drop the triangles whose centroid lies in a hole box (the geometry is non-indexed: three vertices per triangle, building frame). */
function cutHoles(g: BufferGeometry, holes: Box6[]): BufferGeometry {
  if (!holes.length) return g; const names = ['position', 'normal', 'uv'] as const; const src = names.map((n) => g.getAttribute(n)!); const keep: number[] = []; const pos = src[0]!; const n = pos.count;
  for (let i = 0; i < n; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    if (!holes.some((h) => cx >= h[0] && cx <= h[1] && cy >= h[2] && cy <= h[3] && cz >= h[4] && cz <= h[5])) keep.push(i, i + 1, i + 2);
  }
  const out = new BufferGeometry(); names.forEach((nm, k) => { const a = src[k]!, arr = new Float32Array(keep.length * a.itemSize); keep.forEach((v, j) => { arr[j * a.itemSize] = a.getX(v); arr[j * a.itemSize + 1] = a.getY(v); if (a.itemSize > 2) arr[j * a.itemSize + 2] = a.getZ(v); }); out.setAttribute(nm, new Float32BufferAttribute(arr, a.itemSize)); });
  g.dispose(); return out;
}

export function prepareGlbHouse(model: Object3D, spec: GlbHouseSpec): GlbHouse {
  model.updateWorldMatrix(true, true); const S = new Matrix4().makeScale(spec.scale, spec.scale, spec.scale); const parts: Array<{ mat: Material; g: BufferGeometry }> = []; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  model.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    const g = floatGeometry(m.geometry); g.applyMatrix4(S.clone().multiply(m.matrixWorld));
    const n = g.getAttribute('position').count; if (!g.getAttribute('uv')) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.computeBoundingBox(); const b = g.boundingBox!; lo[0] = Math.min(lo[0]!, b.min.x); lo[1] = Math.min(lo[1]!, b.min.y); lo[2] = Math.min(lo[2]!, b.min.z); hi[0] = Math.max(hi[0]!, b.max.x); hi[1] = Math.max(hi[1]!, b.max.y); hi[2] = Math.max(hi[2]!, b.max.z);
    parts.push({ mat: isPlainGlass(m.material) ? darkGlass() : gradeMaterial(m.material, spec.grade), g });
  });
  const sh = spec.shell, floorY = spec.floorAtMin ? lo[1]! : 0;
  const cx = (lo[0]! + hi[0]!) / 2 + (sh ? (sh[0] + sh[1]) / 2 : 0), cz = (lo[2]! + hi[2]!) / 2 + (sh ? (sh[2] + sh[3]) / 2 : 0);
  const buckets = new Map<Material, BufferGeometry[]>();
  for (const { mat, g } of parts) { g.translate(-cx, -floorY, -cz); const c = cutHoles(g, spec.holes ?? []); if (!c.getAttribute('position').count) continue; let a = buckets.get(mat); if (!a) { a = []; buckets.set(mat, a); } a.push(c); }
  const w = sh ? sh[1] - sh[0] : hi[0]! - lo[0]!, d = sh ? sh[3] - sh[2] : hi[2]! - lo[2]!, layers: GlbHouse['layers'] = []; let triangles = 0;
  for (const [mat, geos] of buckets) {
    const g = mergeGeometries(geos, false); for (const c of geos) c.dispose(); if (!g) continue;
    g.computeBoundingSphere(); (mat as Material).userData['shared'] = true; g.userData['shared'] = true; layers.push({ geo: g, mat }); triangles += g.getAttribute('position').count / 3;
  }
  if (spec.slabs?.length) {
    const slabs = spec.slabs.map(([y0, y1]) => { const b = new BoxGeometry(w - 0.3, y1 - y0, d - 0.3).translate(0, (y0 + y1) / 2, 0); return b.toNonIndexed(); });
    const g = mergeGeometries(slabs, false)!; for (const s of slabs) s.dispose(); const m = slabMaterial(); m.userData['shared'] = true; g.userData['shared'] = true; g.computeBoundingSphere(); layers.push({ geo: g, mat: m }); triangles += 12 * spec.slabs.length;
  }
  return { spec, layers, w, d, h: hi[1]! - floorY, triangles };
}
