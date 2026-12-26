/**
 * Street surface meshes of the city: one unit per street (road crown + gutters, kerbs, sidewalk slabs, curb cuts, driveways, front walks and
 * stairs, retaining walls: exactly what StreetGrade samples) and one per junction (asphalt fan + kerb + sidewalk strips along the fillets).
 * Geometry is positioned relative to a rounded origin so float32 stays exact however far the player has walked.
 */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, type InstancedMesh } from 'three';
import { CURB_H, WALK_H } from '../world/Grading';
import { Soup, buildGround, type GroundMaterials } from '../world/GroundMesh';
import { SIDEWALK_OUT } from '../world/Layout';
import type { EdgeCtx } from './CityWorld';
import { frameToWorld, frameYaw } from './EdgeField';
import type { NodeGeom } from './Roads';
import { CURB_W_CITY } from './Roads';

export interface BoxCol { cx: number; cz: number; hx: number; hz: number; rot: number; tag: string; /** a low obstacle's top (m above the ground): it can be vaulted (Collision2D `top`) */ top?: number }
export interface CircleCol { x: number; z: number; r: number; tag: string }
export interface Unit { /** walk-in houses' doors, the floors inside them and the handles of the houses that cannot be entered (src/gameplay registers them) */ doors?: import('../world/interiors/DoorMesh').DoorSet; floors?: import('../gameplay/Floors').FloorRect[]; knobs?: Array<{ id: string; x: number; y: number; z: number }>;
  /** the walk-in houses' insides, as circles (the atmosphere clears its haze there: the air indoors is still) */ indoors?: Array<{ id: string; x: number; y: number; z: number; r: number; /** the house: its lot key, variant, facing and how neglected (for furnishing it) */ key: number; variant: number; yaw: number; neglect: number }>;
  /** gaps in board fences a person can squeeze through (world; Fences.ts FENCE_GAP, gameplay/Squeeze.ts): the slot's middle, the fence's direction, the ground there */ gaps?: Array<{ id: string; x: number; z: number; ux: number; uz: number; y: number }>;
  group: Group; colliders: BoxCol[]; circles?: CircleCol[]; /** street lights this unit adds (the Lab drives their flicker / pools / halos) */ lamps?: import('../world/Props').Lamp[]; triangles: number; /** called with the camera position when it has moved (tree LOD) */ tick?(x: number, z: number): void; dispose(): void }
const P = { x: 0, z: 0, tx: 0, tz: 0 };
export const originOf = (x: number, z: number, q = 16): [number, number] => [Math.round(x / q) * q, Math.round(z / q) * q];

/**
 * Frees the unit's geometry. Geometry shared between units (tree variants, car bodies) is tagged userData.shared and kept.
 * An InstancedMesh must be disposed itself even when its geometry is shared: that frees its per-instance buffers and the renderer's binding state
 * for it (without it every released street leaked a vertex array object and its buffers: ~46 MB of heap per 800 m walked, found with tools/city/leakprobe.mjs).
 */
export function disposeGroup(g: Group): void { g.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose(); const m = o as Mesh; if (m.geometry && !m.geometry.userData['shared']) m.geometry.dispose(); const mat = (o as Mesh).material as { userData?: Record<string, unknown>; dispose?: () => void } | undefined; if (mat && mat.userData && mat.userData['unitOwned']) mat.dispose?.(); }); }

export function buildEdgeUnit(ctx: EdgeCtx, mats: GroundMaterials): Unit {
  const { e, eg, grade } = ctx; frameToWorld(e, (eg.sA + eg.sB) / 2, 0, P); const [ox, oz] = originOf(P.x, P.z);
  const map = (x: number, z: number, out: { x: number; z: number }): void => { frameToWorld(e, -z, x, P); out.x = P.x - ox; out.z = P.z - oz; };
  const b = buildGround(grade, mats, -eg.sA, -eg.sB, 0, { map, lawn: false });
  b.group.position.set(ox, 0, oz);
  // retaining walls are boxes in the street's frame; on a bend each run becomes short oriented boxes along the curve
  const colliders: Unit['colliders'] = [];
  for (const w of b.colliders) {
    const a = w.cz - w.hz, z1 = w.cz + w.hz, n = Math.max(1, Math.ceil((z1 - a) / 3));
    for (let i = 0; i < n; i++) {
      const za = a + ((z1 - a) * i) / n, zb = a + ((z1 - a) * (i + 1)) / n, zm = (za + zb) / 2;
      frameToWorld(e, -zm, w.cx, P); const cx = P.x, cz = P.z, rot = -frameYaw(e, -zm);
      colliders.push({ cx, cz, hx: w.hx, hz: (zb - za) / 2 + 0.05, rot, tag: 'wall' });
    }
  }
  // CollisionWorld boxes: local x axis = world (cos rot, sin rot) = the street's right normal here, so rot = -(mesh yaw)
  return { group: b.group, colliders, triangles: b.stats.triangles, dispose: () => disposeGroup(b.group) };
}

/** Fillet kerb + sidewalk strips and asphalt of one junction. */
export function buildJunctionUnit(ng: NodeGeom, mats: GroundMaterials): Unit {
  const r = ng.ring(); const [ox, oz] = originOf(ng.node.x, ng.node.z); const { pts, y, corner, n } = r; const group = new Group();
  // ---- asphalt: triangle fan about the node (every ring point is visible from it)
  const pos: number[] = [r.cx - ox, r.cy, r.cz - oz]; for (let i = 0; i < n; i++) pos.push(pts[i * 2]! - ox, y[i]!, pts[i * 2 + 1]! - oz);
  let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += pts[i * 2]! * pts[j * 2 + 1]! - pts[j * 2]! * pts[i * 2 + 1]!; }
  const idx: number[] = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (area > 0) idx.push(0, 1 + j, 1 + i); else idx.push(0, 1 + i, 1 + j); }
  const road = new BufferGeometry(); road.setAttribute('position', new Float32BufferAttribute(pos, 3)); road.setIndex(idx);
  const flag = new Float32Array((n + 1) * 3); for (let i = 0; i <= n; i++) { flag[i * 3] = pos[i * 3]! + ox; flag[i * 3 + 1] = pos[i * 3 + 2]! + oz; flag[i * 3 + 2] = 1; }
  road.setAttribute('aRoad', new Float32BufferAttribute(flag, 3)); road.computeVertexNormals(); road.computeBoundingSphere();
  // the lawn mesh sits 10 cm under road surfaces and the fan is the road, so make sure the fan faces up (area sign handled above)
  const m0 = new Mesh(road, mats.asphalt); m0.receiveShadow = true; group.add(m0);
  // ---- kerb + sidewalk along every kerb-bearing run of ring segments
  const S = new Soup(2.6); const flatNormal = (i: number): [number, number] => { const j = (i + 1) % n, ex = pts[j * 2]! - pts[i * 2]!, ez = pts[j * 2 + 1]! - pts[i * 2 + 1]!, l = Math.hypot(ex, ez) || 1; return [ez / l, -ex / l]; };   // outward
  const vertexNormal = (i: number): [number, number] => {
    const pi = (i - 1 + n) % n, a = corner[pi] ? flatNormal(pi) : null, b = corner[i] ? flatNormal(i) : null; if (a && b) { let nx = a[0] + b[0], nz = a[1] + b[1]; const l = Math.hypot(nx, nz); if (l < 0.4) return b; const k = 1 / Math.max(0.55, l * 0.5); nx = (nx / l) * k; nz = (nz / l) * k; return [nx, nz]; } return (b ?? a ?? [0, 0]) as [number, number];
  };
  const dWalk = SIDEWALK_OUT - 3.5;                                           // the slab continues to the same 5.2 m the street's sidewalks reach
  const up = (a: number[], b: number[], c: number[], d: number[], hx: number, hy: number, hz: number): void => {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * hx + ny * hy + nz * hz >= 0) S.quad(a, b, c, d); else S.quad(a, d, c, b);
  };
  const pt = (i: number, off: number, dy: number): number[] => { const [nx, nz] = vertexNormal(i); return [pts[i * 2]! - ox + nx * off, y[i]! + dy, pts[i * 2 + 1]! - oz + nz * off]; };
  for (let i = 0; i < n; i++) {
    if (!corner[i]) continue; const j = (i + 1) % n; const [nx, nz] = flatNormal(i);
    const c0 = CURB_W_CITY, w1 = Math.min(dWalk, 1.7);
    up(pt(i, 0, CURB_H), pt(j, 0, CURB_H), pt(j, c0, CURB_H), pt(i, c0, CURB_H), 0, 1, 0);                        // kerb top
    up(pt(i, 0, 0), pt(j, 0, 0), pt(j, 0, CURB_H), pt(i, 0, CURB_H), -nx, 0, -nz);                                // kerb face toward the road
    up(pt(i, c0, WALK_H), pt(j, c0, WALK_H), pt(j, c0, CURB_H), pt(i, c0, CURB_H), nx, 0, nz);                    // small riser kerb -> slab
    up(pt(i, c0, WALK_H), pt(j, c0, WALK_H), pt(j, w1, WALK_H), pt(i, w1, WALK_H), 0, 1, 0);                      // sidewalk top
    up(pt(i, w1, -0.3), pt(j, w1, -0.3), pt(j, w1, WALK_H), pt(i, w1, WALK_H), nx, 0, nz);                        // outer face
  }
  if (!S.empty) {
    const g = S.geometry(); const p = g.getAttribute('position'); const road3 = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { road3[i * 3] = p.getX(i) + ox; road3[i * 3 + 1] = p.getZ(i) + oz; road3[i * 3 + 2] = 1; }
    g.setAttribute('aRoad', new Float32BufferAttribute(road3, 3)); const m1 = new Mesh(g, mats.concrete); m1.receiveShadow = true; group.add(m1);
  }
  group.position.set(ox, 0, oz);
  let tri = n; group.traverse((o) => { const g = (o as Mesh).geometry as BufferGeometry | undefined; if (g && g !== road) tri += (g.index ? g.index.count : g.getAttribute('position').count) / 3; });
  return { group, colliders: [], triangles: tri, dispose: () => disposeGroup(group) };
}
