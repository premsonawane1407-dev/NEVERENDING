/**
 * The downloaded prop and car models cut into instanceable pieces (names and footprints: PackSpecs.ts). Each piece is flattened once: the nodes' world transforms are
 * baked, the piece is centred on its footprint with its lowest point on y = 0, turned so its front faces +z, and merged into one geometry per material. A street then
 * draws every copy of a piece with one InstancedMesh per material, like the downloaded houses. Materials get the same street grade as the houses.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix4, type Material, type Mesh, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { floatGeometry } from './GeoUtil';
import { gradeMaterial, isPlainGlass, darkGlass, type GradeOpts } from './GlbGrade';
import { PACK, type PackPiece } from './PackSpecs';

export interface PackLayer { geo: BufferGeometry; mat: Material }
/** width = extent along x, depth = extent along z, after the piece has been turned and scaled */
export interface PackModel { layers: PackLayer[]; triangles: number; width: number; depth: number; height: number }
export interface StreetPack { pieces: Map<PackPiece, PackModel> }

/** Packaged street objects are sun-faded and dusty; not the toy colours of the original (bins are the only bright thing and stay readable). */
export const PACK_GRADE: GradeOpts = { sat: 0.62, gain: 0.78, knee: 0.5, metal: 0.18, rough: 0.6, damp: 0.12 };
/** Cars keep more of their paint, but lose the studio shine and the mirror metal. */
export const CAR_GRADE: GradeOpts = { sat: 0.72, gain: 0.74, knee: 0.55, metal: 0.22, rough: 0.5, damp: 0.25 };

export interface FlattenOpts {
  /** node names to take (every mesh at or under them); [] takes the whole model */ nodes: string[];
  /** rotation about y so the front faces +z */ yaw: number;
  /** 'bbox': centred on its footprint; 'origin': the model's own origin stays the pivot */ anchor: 'bbox' | 'origin';
  /** scale the longest horizontal side to this many metres and turn it along x (cars) */ fitLength?: number;
  /** replaces the street grade: the material to use for each source material (it must return the same object for the same input) */ material?: (m: Material) => Material;
  /** foliage: rewrite the normals ('up' = soft even shading for grass and ferns, 'crown' = outward from the plant's centre like a volume) */ normals?: 'up' | 'crown';
}

/** Even 'up' normals (grass, ferns) or 'crown' normals pointing outward from the middle of the plant (card canopies shade like a volume instead of flat cards). */
export function shadeNormals(g: BufferGeometry, mode: 'up' | 'crown', lo: number[], hi: number[]): void {
  const p = g.getAttribute('position'), n = new Float32Array(p.count * 3), cx = (lo[0]! + hi[0]!) / 2, cz = (lo[2]! + hi[2]!) / 2, cy = lo[1]! + (hi[1]! - lo[1]!) * 0.45, bias = (hi[1]! - lo[1]!) * 0.15;
  for (let i = 0; i < p.count; i++) {
    if (mode === 'up') { n[i * 3 + 1] = 1; continue; }
    const dx = p.getX(i) - cx, dy = p.getY(i) - cy + bias, dz = p.getZ(i) - cz, l = Math.hypot(dx, dy, dz) || 1; n[i * 3] = dx / l; n[i * 3 + 1] = dy / l; n[i * 3 + 2] = dz / l;
  }
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
}

/** Flattens part of a loaded model into one geometry per material. Returns null if nothing matches. */
export function flatten(model: Object3D, o: FlattenOpts, grade: GradeOpts = PACK_GRADE): PackModel | null {
  model.updateWorldMatrix(true, true); const want = new Set(o.nodes); const parts: Array<{ mat: Material; g: BufferGeometry }> = [];
  const take = (root: Object3D): void => root.traverse((n) => {
    const m = n as Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    const g = floatGeometry(m.geometry); g.applyMatrix4(m.matrixWorld); const c = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(c * 2), 2)); if (!g.getAttribute('normal')) g.computeVertexNormals();
    parts.push({ mat: o.material ? o.material(m.material) : isPlainGlass(m.material) ? darkGlass() : gradeMaterial(m.material, grade), g });
  });
  if (!o.nodes.length) take(model); else model.traverse((n) => { if (want.has(n.name)) { want.delete(n.name); take(n); } });
  if (!parts.length) return null;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const { g } of parts) { g.computeBoundingBox(); const b = g.boundingBox!; lo[0] = Math.min(lo[0]!, b.min.x); lo[1] = Math.min(lo[1]!, b.min.y); lo[2] = Math.min(lo[2]!, b.min.z); hi[0] = Math.max(hi[0]!, b.max.x); hi[1] = Math.max(hi[1]!, b.max.y); hi[2] = Math.max(hi[2]!, b.max.z); }
  if (o.normals) for (const { g } of parts) shadeNormals(g, o.normals, lo, hi);
  const sx = hi[0]! - lo[0]!, sz = hi[2]! - lo[2]!, k = o.fitLength ? o.fitLength / Math.max(sx, sz) : 1, yaw = o.fitLength ? (sz > sx ? Math.PI / 2 : 0) : o.yaw;
  const cx = o.anchor === 'bbox' ? (lo[0]! + hi[0]!) / 2 : 0, cz = o.anchor === 'bbox' ? (lo[2]! + hi[2]!) / 2 : 0, base = Math.abs(lo[1]! * k) < 0.06 ? 0 : lo[1]!;   // a few cm below zero stays (the piece sits in the lawn)
  const turn = new Matrix4().makeRotationY(yaw), buckets = new Map<Material, BufferGeometry[]>();
  for (const { mat, g } of parts) { g.translate(-cx, -base, -cz); g.scale(k, k, k); g.applyMatrix4(turn); let a = buckets.get(mat); if (!a) { a = []; buckets.set(mat, a); } a.push(g); }
  const layers: PackLayer[] = []; let triangles = 0;
  for (const [mat, geos] of buckets) {
    const g = mergeGeometries(geos, false); for (const c of geos) c.dispose(); if (!g) continue;
    g.computeBoundingSphere(); mat.userData['shared'] = true; g.userData['shared'] = true; layers.push({ geo: g, mat }); triangles += g.getAttribute('position').count / 3;
  }
  const quarter = Math.abs(Math.sin(yaw)) > 0.5;
  return { layers, triangles, width: (quarter ? sz : sx) * k, depth: (quarter ? sx : sz) * k, height: (hi[1]! - base) * k };
}

/** All pieces that can be cut from the models that loaded. A missing model just leaves its pieces out (the procedural props stay in use). */
export function prepareStreetPack(models: { street_props?: Object3D | null; basketball_hoop?: Object3D | null }): StreetPack {
  const pieces = new Map<PackPiece, PackModel>();
  for (const piece of Object.keys(PACK) as PackPiece[]) { const s = PACK[piece], m = models[s.source]; if (!m) continue; const p = flatten(m, { nodes: s.nodes, yaw: s.yaw, anchor: s.anchor }); if (p) pieces.set(piece, p); }
  return { pieces };
}

/** A car model (wreck, 1930s sedan) flattened to a 4.6 m car with its long axis along x, like the covered car the street already parks. */
export function prepareCar(model: Object3D): PackModel | null { return flatten(model, { nodes: [], yaw: 0, anchor: 'bbox', fitLength: 4.6 }, CAR_GRADE); }
