import { AdditiveBlending, Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, Sprite, SpriteMaterial, TubeGeometry, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../assets/Loader';
import { mulberry32 } from '../core/Rng';
import { patchMaterial } from './materials';

const T = (g: BufferGeometry): BufferGeometry => (g.index ? g.toNonIndexed() : g);
const tr = (g: BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): BufferGeometry => {
  g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ')), new Vector3(1, 1, 1))); return T(g);
};

/** Patch every standard material found under a loaded model with the shared fog (once per material). */
export function patchModel(root: Object3D, feature: 'none' | 'grime' = 'grime', tint: Color | null = new Color(0.62, 0.58, 0.55)): void {
  root.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined; if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) { if (mat.userData['labPatched']) continue; patchMaterial(mat, { feature, fog: 'normal' }); if (tint && (mat as MeshStandardMaterial).color) (mat as MeshStandardMaterial).color.multiply(tint); mat.userData['labPatched'] = true; mat.needsUpdate = true; }
    (o as Mesh).castShadow = true; (o as Mesh).receiveShadow = true;
  });
}

export type LampState = 'on' | 'flicker' | 'dead';
export interface Lamp { head: Vector3; state: LampState; flickerSeed: number; halo: Sprite | null; lens: Mesh | null; pool: Mesh | null; /** 0..1: a scripted brightness that replaces the state's (a street scare: scares/StreetEvents.ts) */ override?: number }

export interface PoleLayout { x: number; zs: number[]; transformerAt: number[]; lampStates: LampState[]; /** ground height under a pole at z */ groundY?: (z: number) => number }

export function buildPoleLine(plain: Object3D, withTransformer: Object3D, layout: PoleLayout): { group: Group; tops: Vector3[] } {
  const group = new Group(); const tops: Vector3[] = [];
  layout.zs.forEach((z, i) => {
    const src = layout.transformerAt.includes(i) ? withTransformer : plain;
    const gy = layout.groundY ? layout.groundY(z) : 0; const p = src.clone(true); p.position.set(layout.x, gy, z); p.rotation.y = (i % 2) * 0.04;
    group.add(p); tops.push(new Vector3(layout.x, gy, z));
  });
  return { group, tops };
}

/** Sagging conductors between consecutive poles: 3 on the crossarm + 2 secondary. One merged mesh. */
export function buildWires(tops: Vector3[]): Mesh {
  const geos: BufferGeometry[] = [];
  const lines: Array<{ dx: number; y: number; sag: number }> = [{ dx: -0.52, y: 5.86, sag: 0.55 }, { dx: 0.0, y: 6.12, sag: 0.60 }, { dx: 0.52, y: 5.86, sag: 0.55 }, { dx: -0.25, y: 4.78, sag: 0.45 }, { dx: 0.25, y: 4.78, sag: 0.45 }];
  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i] as Vector3, b = tops[i + 1] as Vector3;
    for (const l of lines) {
      const pts: Vector3[] = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(new Vector3(a.x + l.dx, a.y + (b.y - a.y) * t + l.y - l.sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t)); }
      geos.push(T(new TubeGeometry(new CatmullRomCurve3(pts), 20, 0.013, 3, false)));
    }
  }
  const m = patchMaterial(new MeshBasicMaterial({ color: new Color(0.018, 0.018, 0.02) }), { fog: 'normal' });
  return new Mesh(mergeGeometries(geos) as BufferGeometry, m);
}

/** Cobra-head luminaires on the poles: arm + housing (dark metal), emissive lens, additive halo, additive road pool. */
export function buildLamps(tops: Vector3[], states: LampState[], roadSide: number, poolFrame?: (z: number) => { y: number; pitch: number }): { group: Group; lamps: Lamp[] } {
  const group = new Group(); const lamps: Lamp[] = [];
  const metal: BufferGeometry[] = []; const lensOn: BufferGeometry[] = [];
  const poolTex = canvasTexture(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  const haloTex = canvasTexture(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  const poolMat = patchMaterial(new MeshBasicMaterial({ map: poolTex, color: new Color(0.30, 0.15, 0.058), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), { fog: 'add' });
  const lensMat = new MeshBasicMaterial({ color: new Color(9, 5.2, 2.4), toneMapped: false, side: DoubleSide });
  patchMaterial(lensMat, { fog: 'normal' });
  tops.forEach((p, i) => {
    const st = states[i % states.length] as LampState; const dir = roadSide;            // +1 arm extends toward +x
    const armLen = 2.35; const hx = p.x + dir * armLen, hy = p.y + 5.78;
    metal.push(tr(new BoxGeometry(armLen, 0.07, 0.07), p.x + dir * armLen / 2, p.y + 5.45 + 0.17, p.z, 0, 0, dir * 0.16));
    metal.push(tr(new BoxGeometry(1.0, 0.13, 0.36), hx, hy, p.z));
    metal.push(tr(new BoxGeometry(0.5, 0.1, 0.3), hx - dir * 0.52, hy + 0.1, p.z));
    const head = new Vector3(hx, hy - 0.08, p.z);
    let lens: Mesh | null = null; let halo: Sprite | null = null; let pool: Mesh | null = null;
    if (st !== 'dead') {
      const lg = tr(new PlaneGeometry(0.86, 0.26).rotateX(Math.PI / 2), hx, hy - 0.07, p.z);
      if (st === 'on') lensOn.push(lg); else { lens = new Mesh(lg, lensMat.clone()); patchMaterial(lens.material as Material, { fog: 'normal' }); group.add(lens); }
      halo = new Sprite(new SpriteMaterial({ map: haloTex, color: new Color(1.0, 0.55, 0.24), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); halo.position.copy(head); halo.position.y -= 0.1; group.add(halo);
      pool = new Mesh(new PlaneGeometry(10, 13).rotateX(-Math.PI / 2), poolMat.clone()); patchMaterial(pool.material as Material, { fog: 'add' });
      (pool.material as MeshBasicMaterial).map = poolTex; (pool.material as MeshBasicMaterial).color.copy((poolMat as MeshBasicMaterial).color);
      const pf = poolFrame ? poolFrame(p.z) : { y: 0.07, pitch: 0 }; pool.position.set(p.x + dir * 3.0, pf.y, p.z); pool.rotation.x = -pf.pitch; pool.renderOrder = 5;
      { const pm = pool.material as MeshBasicMaterial; pm.polygonOffset = true; pm.polygonOffsetFactor = -3; pm.polygonOffsetUnits = -3; }
      group.add(pool);
    }
    lamps.push({ head, state: st, flickerSeed: 3.7 * (i + 1), halo, lens, pool });
  });
  group.add(new Mesh(mergeGeometries(metal) as BufferGeometry, patchMaterial(new MeshStandardMaterial({ color: new Color(0.05, 0.05, 0.055), roughness: 0.6, metalness: 0.5 }), { feature: 'none' })));
  if (lensOn.length) group.add(new Mesh(mergeGeometries(lensOn) as BufferGeometry, lensMat));
  return { group, lamps };
}

let MAILBOX_MAT: MeshStandardMaterial | null = null;
export function buildMailboxes(spots: Array<{ x: number; z: number; face: number; y?: number }>): Mesh {
  const g: BufferGeometry[] = [];
  for (const s of spots) {
    const y0 = s.y ?? 0;
    g.push(tr(new BoxGeometry(0.09, 1.05, 0.09), s.x, y0 + 0.525, s.z));
    g.push(tr(new BoxGeometry(0.2, 0.19, 0.56), s.x, y0 + 1.12, s.z, 0));
    g.push(tr(new BoxGeometry(0.02, 0.16, 0.05), s.x + s.face * 0.11, y0 + 1.2, s.z + 0.14));
  }
  return new Mesh(mergeGeometries(g) as BufferGeometry, MAILBOX_MAT ?? (MAILBOX_MAT = patchMaterial(new MeshStandardMaterial({ color: new Color(0.045, 0.05, 0.05), roughness: 0.55, metalness: 0.35 }), { feature: 'grime' })));
}

/** Place tarped cars, scaled so the longest horizontal extent is 4.6 m and the wheels sit on the ground. */
export function placeCars(model: Object3D, spots: Array<{ x: number; z: number; ry: number; tint?: number }>, groundY?: (x: number, z: number) => number): Group {
  const grp = new Group();
  const box = new Box3().setFromObject(model); const size = box.getSize(new Vector3());
  const k = 4.6 / Math.max(size.x, size.z);
  spots.forEach((s) => {
    const c = model.clone(true); c.scale.setScalar(k); c.rotation.y = s.ry; c.position.set(s.x, -box.min.y * k, s.z);
    if (groundY) {                                                       // rest on four contact points: the car pitches and rolls with the slope
      const sn = Math.sin(s.ry), cs = Math.cos(s.ry), L = size.x >= size.z ? 2.0 : 0, W = size.x >= size.z ? 0 : 2.0; const ax = cs * L + sn * W, az = -sn * L + cs * W;   // long axis in world
      const hl = Math.hypot(ax, az) || 1, ux = ax / hl, uz = az / hl, wx = -uz, wz = ux;
      const f = groundY(s.x + ux * 1.9, s.z + uz * 1.9), r = groundY(s.x - ux * 1.9, s.z - uz * 1.9), lft = groundY(s.x + wx * 0.8, s.z + wz * 0.8), rgt = groundY(s.x - wx * 0.8, s.z - wz * 0.8);
      const nrm = new Vector3(-(f - r) / 3.8 * ux - (lft - rgt) / 1.6 * wx, 1, -(f - r) / 3.8 * uz - (lft - rgt) / 1.6 * wz).normalize();
      const qy = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.ry); c.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), nrm)).multiply(qy);
      c.position.y = (f + r + lft + rgt) / 4 - box.min.y * k;
    }
    if (s.tint !== undefined) c.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m && m.color && !m.userData['tinted']) { const cm = m.clone(); cm.color = new Color().setHSL(s.tint ?? 0, 0.18, 0.5); (o as Mesh).material = cm; patchMaterial(cm, { feature: 'grime' }); } });
    grp.add(c);
  });
  return grp;
}

/** Instanced shrubs with per-instance dry-foliage tint. */
export function scatterShrubs(model: Object3D, spots: Array<{ x: number; z: number; s: number }>, seed: number): InstancedMesh | null {
  let src: Mesh | null = null; model.traverse((o) => { if (!src && (o as Mesh).isMesh) src = o as Mesh; });
  if (!src) return null; const mesh = src as Mesh; const rnd = mulberry32(seed);
  const mat = (mesh.material as MeshStandardMaterial).clone(); patchMaterial(mat, { feature: 'none' }); mat.side = DoubleSide;
  const im = new InstancedMesh(mesh.geometry, mat, spots.length);
  const m = new Matrix4(); const q = new Quaternion(); const col = new Color();
  spots.forEach((s, i) => { q.setFromAxisAngle(new Vector3(0, 1, 0), rnd() * Math.PI * 2); m.compose(new Vector3(s.x, 0, s.z), q, new Vector3(s.s, s.s * (0.85 + rnd() * 0.3), s.s)); im.setMatrixAt(i, m); col.setHSL(0.10 + rnd() * 0.05, 0.25 + rnd() * 0.2, 0.28 + rnd() * 0.16); im.setColorAt(i, col); });
  im.castShadow = true; im.receiveShadow = true; return im;
}
