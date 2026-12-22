import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector3, Euler } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchMaterial } from './materials';

/**
 * Small suburban props (bins, hydrants, hoops, sheds, swing sets...) as vertex-coloured procedural geometry.
 * Each kind is built once in a local frame (ground at y=0, "front" toward +z) and placed many times; everything ends up in ONE mesh/material.
 */
export type PropKind = 'bin' | 'recycle' | 'hydrant' | 'hoop' | 'bike' | 'ball' | 'shed' | 'swing' | 'trampoline' | 'wood' | 'grill' | 'chair' | 'clothesline' | 'doghouse' | 'planter' | 'sign' | 'wheelbarrow';
export interface PropItem { kind: PropKind; x: number; z: number; ry: number; s?: number; /** ground height under the prop */ y?: number }
/** Solid footprint of each kind for the collision world: circle radius, or box half extents (local), or none. */
export const PROP_COLLIDER: Partial<Record<PropKind, { r: number } | { hx: number; hz: number }>> = {
  bin: { r: 0.32 }, recycle: { r: 0.32 }, hydrant: { r: 0.2 }, hoop: { r: 0.12 }, shed: { hx: 1.25, hz: 1.55 }, swing: { hx: 1.7, hz: 1.1 }, trampoline: { r: 1.65 }, wood: { hx: 0.6, hz: 0.6 }, grill: { r: 0.4 }, doghouse: { hx: 0.45, hz: 0.55 }, planter: { r: 0.45 },
};

const rgb = (r: number, g: number, b: number): [number, number, number] => [r, g, b];
function paint(g: BufferGeometry, c: [number, number, number]): BufferGeometry {
  const n = g.getAttribute('position').count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
  g.setAttribute('color', new Float32BufferAttribute(a, 3)); return g;
}
const place = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): BufferGeometry => {
  g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1))); return g.index ? g.toNonIndexed() : g;
};
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, c: [number, number, number], rx = 0, ry = 0, rz = 0): BufferGeometry => paint(place(new BoxGeometry(w, h, d), x, y, z, rx, ry, rz), c);
const cy = (rt: number, rb: number, h: number, x: number, y: number, z: number, c: [number, number, number], sides = 8, rx = 0, ry = 0, rz = 0): BufferGeometry => paint(place(new CylinderGeometry(rt, rb, h, sides), x, y, z, rx, ry, rz), c);
const tor = (R: number, t: number, x: number, y: number, z: number, c: [number, number, number], rx = 0, ry = 0, rz = 0, seg = 14): BufferGeometry => paint(place(new TorusGeometry(R, t, 5, seg), x, y, z, rx, ry, rz), c);

function build(kind: PropKind): BufferGeometry {
  const metal = rgb(0.035, 0.04, 0.045);
  switch (kind) {
    case 'bin': case 'recycle': {
      const c = kind === 'bin' ? rgb(0.030, 0.075, 0.042) : rgb(0.022, 0.050, 0.135); const lid = kind === 'bin' ? rgb(0.022, 0.055, 0.030) : rgb(0.016, 0.036, 0.095);
      return mergeGeometries([cy(0.31, 0.25, 0.95, 0, 0.475, 0, c, 10), cy(0.335, 0.335, 0.06, 0, 0.98, 0, lid, 10), bx(0.34, 0.05, 0.05, 0, 1.03, -0.22, lid), bx(0.30, 0.1, 0.12, 0, 0.1, -0.26, rgb(0.02, 0.02, 0.02))]) as BufferGeometry;
    }
    case 'hydrant': {
      const r = rgb(0.20, 0.035, 0.018);
      return mergeGeometries([cy(0.15, 0.17, 0.08, 0, 0.04, 0, r, 8), cy(0.12, 0.14, 0.62, 0, 0.39, 0, r, 8), cy(0.135, 0.135, 0.05, 0, 0.72, 0, r, 8), place(new SphereGeometry(0.115, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.745, 0), cy(0.05, 0.05, 0.34, 0, 0.5, 0, r, 6, 0, 0, Math.PI / 2), cy(0.06, 0.06, 0.14, 0, 0.5, 0.17, r, 6, Math.PI / 2)].map((g, i) => (i === 3 ? paint(g, r) : g))) as BufferGeometry;
    }
    case 'hoop': {
      return mergeGeometries([bx(0.5, 0.12, 0.5, 0, 0.06, 0, rgb(0.05, 0.05, 0.05)), cy(0.065, 0.075, 3.0, 0, 1.55, 0, metal, 8), bx(0.1, 0.1, 1.05, 0, 3.0, 0.52, metal), bx(1.25, 0.85, 0.05, 0, 3.12, 1.05, rgb(0.30, 0.30, 0.28)), bx(0.5, 0.35, 0.02, 0, 3.0, 1.03, rgb(0.05, 0.05, 0.05)), tor(0.23, 0.013, 0, 2.95, 1.34, rgb(0.35, 0.07, 0.02), Math.PI / 2, 0, 0, 16)]) as BufferGeometry;
    }
    case 'bike': {
      const f = rgb(0.18, 0.02, 0.02); const parts = [tor(0.33, 0.022, 0, 0.35, -0.45, rgb(0.01, 0.01, 0.01), 0, Math.PI / 2, 0, 14), tor(0.33, 0.022, 0, 0.35, 0.45, rgb(0.01, 0.01, 0.01), 0, Math.PI / 2, 0, 14), bx(0.035, 0.035, 0.95, 0, 0.62, 0, f), bx(0.035, 0.38, 0.035, 0, 0.45, -0.1, f, 0.2), bx(0.5, 0.03, 0.03, 0, 0.98, 0.43, metal), bx(0.035, 0.6, 0.035, 0, 0.66, 0.43, f, -0.25), bx(0.1, 0.04, 0.22, 0, 0.84, -0.22, rgb(0.02, 0.02, 0.02))];
      const g = mergeGeometries(parts) as BufferGeometry; g.applyMatrix4(new Matrix4().makeRotationZ(1.38)); g.computeBoundingBox(); g.translate(0.05, -(g.boundingBox as { min: Vector3 }).min.y + 0.01, 0); return g;
    }
    case 'ball': return paint(place(new SphereGeometry(0.12, 8, 6), 0, 0.12, 0), rgb(0.30, 0.07, 0.02));
    case 'shed': {
      const s = new Shape(); s.moveTo(-1.2, 0); s.lineTo(1.2, 0); s.lineTo(1.2, 2.05); s.lineTo(0, 2.7); s.lineTo(-1.2, 2.05); s.closePath();
      const body = new ExtrudeGeometry(s, { depth: 3.0, bevelEnabled: false }); body.translate(0, 0, -1.5);
      const ang = Math.atan2(0.65, 1.2);
      return mergeGeometries([paint(body, rgb(0.075, 0.095, 0.075)), bx(1.5, 0.07, 3.2, -0.65, 2.37, 0, rgb(0.03, 0.03, 0.03), 0, 0, ang), bx(1.5, 0.07, 3.2, 0.65, 2.37, 0, rgb(0.03, 0.03, 0.03), 0, 0, -ang), bx(1.0, 1.9, 0.06, 0, 0.97, 1.52, rgb(0.05, 0.06, 0.05)), bx(0.09, 0.09, 0.09, 0.35, 1.0, 1.58, metal)]) as BufferGeometry;
    }
    case 'swing': {
      const lg = (x: number, z: number): BufferGeometry => bx(0.07, 2.4, 0.07, x * 0.82, 1.2, z * 0.5, metal, z * 0.2, 0, -x * 0.16);
      return mergeGeometries([bx(3.3, 0.09, 0.09, 0, 2.3, 0, metal), lg(-1, 1), lg(-1, -1), lg(1, 1), lg(1, -1), bx(0.45, 0.04, 0.2, -0.6, 0.5, 0, rgb(0.14, 0.03, 0.02)), bx(0.45, 0.04, 0.2, 0.6, 0.5, 0, rgb(0.03, 0.05, 0.12)), bx(0.012, 1.8, 0.012, -0.78, 1.4, 0, metal), bx(0.012, 1.8, 0.012, -0.42, 1.4, 0, metal), bx(0.012, 1.8, 0.012, 0.42, 1.4, 0, metal), bx(0.012, 1.8, 0.012, 0.78, 1.4, 0, metal)]) as BufferGeometry;
    }
    case 'trampoline': {
      const parts = [tor(1.6, 0.035, 0, 0.92, 0, rgb(0.02, 0.04, 0.10), Math.PI / 2, 0, 0, 20), paint(place(new CylinderGeometry(1.52, 1.52, 0.02, 18), 0, 0.9, 0), rgb(0.012, 0.012, 0.012))];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; parts.push(cy(0.03, 0.03, 0.9, Math.cos(a) * 1.55, 0.45, Math.sin(a) * 1.55, metal, 5)); }
      return mergeGeometries(parts) as BufferGeometry;
    }
    case 'wood': {
      const parts: BufferGeometry[] = [];
      for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - (r > 2 ? 2 : 0); i++) parts.push(cy(0.085, 0.085, 1.1, (i - 2.5 + r * 0.5) * 0.19, 0.09 + r * 0.16, 0, rgb(0.085 + ((i * 7 + r * 3) % 5) * 0.012, 0.052, 0.028), 6, Math.PI / 2, 0, 0));
      for (const [px, pz] of [[-0.55, -0.5], [0.55, -0.5], [-0.55, 0.5], [0.55, 0.5]] as Array<[number, number]>) parts.push(bx(0.06, 0.6, 0.06, px, 0.3, pz, metal));
      return mergeGeometries(parts) as BufferGeometry;
    }
    case 'grill': return mergeGeometries([paint(place(new SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.86, 0), rgb(0.018, 0.018, 0.02)), cy(0.28, 0.28, 0.10, 0, 0.84, 0, rgb(0.018, 0.018, 0.02), 10), bx(0.08, 0.8, 0.08, -0.2, 0.4, -0.2, metal), bx(0.08, 0.8, 0.08, 0.2, 0.4, -0.2, metal), bx(0.08, 0.8, 0.08, 0, 0.4, 0.24, metal)]) as BufferGeometry;
    case 'chair': {
      const w = rgb(0.20, 0.20, 0.18);
      return mergeGeometries([bx(0.5, 0.05, 0.5, 0, 0.42, 0, w), bx(0.5, 0.55, 0.045, 0, 0.72, -0.26, w, -0.22), bx(0.04, 0.42, 0.04, -0.23, 0.21, 0.22, w), bx(0.04, 0.42, 0.04, 0.23, 0.21, 0.22, w), bx(0.04, 0.42, 0.04, -0.23, 0.21, -0.22, w), bx(0.04, 0.42, 0.04, 0.23, 0.21, -0.22, w)]) as BufferGeometry;
    }
    case 'clothesline': return mergeGeometries([cy(0.035, 0.04, 1.9, -2.2, 0.95, 0, metal, 5), cy(0.035, 0.04, 1.9, 2.2, 0.95, 0, metal, 5), bx(0.7, 0.03, 0.03, -2.2, 1.85, 0, metal), bx(0.7, 0.03, 0.03, 2.2, 1.85, 0, metal), bx(4.4, 0.008, 0.008, 0, 1.85, -0.3, rgb(0.15, 0.15, 0.15)), bx(4.4, 0.008, 0.008, 0, 1.85, 0.3, rgb(0.15, 0.15, 0.15)), bx(4.4, 0.008, 0.008, 0, 1.85, 0, rgb(0.15, 0.15, 0.15))]) as BufferGeometry;
    case 'doghouse': {
      const s = new Shape(); s.moveTo(-0.4, 0); s.lineTo(0.4, 0); s.lineTo(0.4, 0.55); s.lineTo(0, 0.85); s.lineTo(-0.4, 0.55); s.closePath();
      const body = new ExtrudeGeometry(s, { depth: 0.95, bevelEnabled: false }); body.translate(0, 0, -0.475); const a = Math.atan2(0.3, 0.4);
      return mergeGeometries([paint(body, rgb(0.13, 0.085, 0.05)), bx(0.55, 0.04, 1.05, -0.24, 0.72, 0, rgb(0.05, 0.04, 0.035), 0, 0, a), bx(0.55, 0.04, 1.05, 0.24, 0.72, 0, rgb(0.05, 0.04, 0.035), 0, 0, -a), bx(0.36, 0.42, 0.04, 0, 0.21, 0.48, rgb(0.004, 0.004, 0.004))]) as BufferGeometry;
    }
    case 'planter': return mergeGeometries([cy(0.42, 0.30, 0.45, 0, 0.225, 0, rgb(0.12, 0.05, 0.03), 10), paint(place(new SphereGeometry(0.4, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.42, 0), rgb(0.07, 0.085, 0.03))]) as BufferGeometry;
    case 'sign': return mergeGeometries([bx(0.06, 1.3, 0.06, -0.35, 0.65, 0, rgb(0.15, 0.13, 0.1)), bx(0.06, 1.3, 0.06, 0.35, 0.65, 0, rgb(0.15, 0.13, 0.1)), bx(0.9, 0.55, 0.03, 0, 1.05, 0.02, rgb(0.42, 0.42, 0.40)), bx(0.9, 0.06, 0.04, 0, 1.25, 0.03, rgb(0.28, 0.03, 0.02))]) as BufferGeometry;
    case 'wheelbarrow': return mergeGeometries([bx(0.6, 0.25, 0.8, 0, 0.5, 0.05, rgb(0.03, 0.09, 0.05), 0.15), cy(0.16, 0.16, 0.05, 0, 0.18, 0.55, rgb(0.01, 0.01, 0.01), 8, 0, 0, Math.PI / 2), bx(0.04, 0.04, 0.85, -0.28, 0.42, -0.35, rgb(0.14, 0.09, 0.05)), bx(0.04, 0.04, 0.85, 0.28, 0.42, -0.35, rgb(0.14, 0.09, 0.05))]) as BufferGeometry;
  }
}

let PROP_MAT: MeshStandardMaterial | null = null;
export function buildProps(items: PropItem[]): Mesh | null {
  if (!items.length) return null;
  const cache = new Map<PropKind, BufferGeometry>(); const parts: BufferGeometry[] = [];
  for (const it of items) {
    let g = cache.get(it.kind); if (!g) { g = build(it.kind); cache.set(it.kind, g); }
    const c = g.clone(); const s = it.s ?? 1;
    c.applyMatrix4(new Matrix4().compose(new Vector3(it.x, (it.y ?? 0) + 0.03, it.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), it.ry), new Vector3(s, s, s))); parts.push(c);
  }
  const geo = mergeGeometries(parts) as BufferGeometry;
  const mat = PROP_MAT ?? (PROP_MAT = patchMaterial(new MeshStandardMaterial({ color: new Color(1, 1, 1), vertexColors: true, roughness: 0.7, metalness: 0.15 }), { feature: 'grime' }));
  const m = new Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
