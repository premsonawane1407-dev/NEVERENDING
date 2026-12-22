/**
 * Street furniture of one city street: a line of utility poles on one side (a transformer every third), the sagging conductors between them,
 * and a cobra-head luminaire on each pole with its flicker / dead state, lens glow, halo and wet-road pool. The pole models are merged per
 * street (one mesh per material), so a street costs ~6 draw calls however many poles it has.
 */
import { AdditiveBlending, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, Sprite, SpriteMaterial, TubeGeometry, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../assets/Loader';
import { mulberry32 } from '../core/Rng';
import { patchMaterial } from '../world/materials';
import type { Lamp, LampState } from '../world/Props';
import type { CityWorld, EdgeCtx } from './CityWorld';
import { frameToWorld, frameYaw } from './EdgeField';
import { floatGeometry } from './GeoUtil';
import { hashStr, zoneAt } from './Lots';
import { disposeGroup, originOf, type CircleCol, type Unit } from './RoadMesh';

/** The shared "lit" lens material (the Lab switches it with the time of day). */
export const lampLensMaterial = (): MeshBasicMaterial => lampKit().lensMat;
export interface PoleModels { plain: Object3D; tx: Object3D }
const POLE_LAT = 6.15, SPACING = 36;
const T = (g: BufferGeometry): BufferGeometry => (g.index ? g.toNonIndexed() : g);

interface LampKit { poolTex: ReturnType<typeof canvasTexture>; haloTex: ReturnType<typeof canvasTexture>; poolMat: MeshBasicMaterial; lensMat: MeshBasicMaterial; metalMat: MeshStandardMaterial; wireMat: MeshBasicMaterial }
let KIT: LampKit | null = null;
function lampKit(): LampKit {
  if (KIT) return KIT;
  const poolTex = canvasTexture(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  const haloTex = canvasTexture(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  const poolMat = patchMaterial(new MeshBasicMaterial({ map: poolTex, color: new Color(0.30, 0.15, 0.058), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), { fog: 'add' });
  poolMat.polygonOffset = true; poolMat.polygonOffsetFactor = -3; poolMat.polygonOffsetUnits = -3;
  const lensMat = patchMaterial(new MeshBasicMaterial({ color: new Color(9, 5.2, 2.4), toneMapped: false, side: DoubleSide }), { fog: 'normal' });
  const metalMat = patchMaterial(new MeshStandardMaterial({ color: new Color(0.05, 0.05, 0.055), roughness: 0.6, metalness: 0.5 }), { feature: 'none' });
  const wireMat = patchMaterial(new MeshBasicMaterial({ color: new Color(0.018, 0.018, 0.02) }), { fog: 'normal' });
  return (KIT = { poolTex, haloTex, poolMat, lensMat, metalMat, wireMat });
}

/** Meshes of a loaded model flattened to (material, geometry in root space) once. */
function flatten(model: Object3D): Array<{ mat: Material; geo: BufferGeometry }> {
  model.updateWorldMatrix(true, true); const inv = model.matrixWorld.clone().invert(); const base = new Matrix4().compose(new Vector3(), model.quaternion, model.scale); const out: Array<{ mat: Material; geo: BufferGeometry }> = [];
  model.traverse((o) => { const m = o as Mesh; if (!m.isMesh || Array.isArray(m.material)) return; const g = floatGeometry(m.geometry); g.applyMatrix4(base.clone().multiply(inv.clone().multiply(m.matrixWorld))); out.push({ mat: m.material as Material, geo: g }); });
  return out;
}
const FLAT = new WeakMap<Object3D, Array<{ mat: Material; geo: BufferGeometry }>>();
const flat = (m: Object3D): Array<{ mat: Material; geo: BufferGeometry }> => { let f = FLAT.get(m); if (!f) { f = flatten(m); FLAT.set(m, f); } return f; };

export function buildEdgeFurniture(world: CityWorld, ctx: EdgeCtx, models: PoleModels | null): Unit {
  const { e, eg, grade, lots } = ctx; const P = { x: 0, z: 0, tx: 0, tz: 0 }; frameToWorld(e, (eg.sA + eg.sB) / 2, 0, P); const [ox, oz] = originOf(P.x, P.z);
  const root = new Group(); root.position.set(ox, 0, oz); const circles: CircleCol[] = []; const lamps: Lamp[] = []; let triangles = 0;
  const rnd = mulberry32(world.seed ^ hashStr(e.id) ^ 0x7001), side = rnd() < 0.5 ? -1 : 1, dir = -side;        // pole on `side`; the arm reaches toward the road
  // ---- positions: every 36 m, nudged clear of driveways, front-walk starts and lot-line fences
  const sites: Array<{ s: number; i: number }> = []; let i = 0;
  for (let s = eg.sA + 9 + rnd() * 14; s < eg.sB - 9; s += SPACING, i++) {
    let z = -s;
    for (const l of lots) if (l.side === side) {
      if (l.driveZ !== null && Math.abs(z - l.driveZ) < 3.1) z = l.driveZ + (z >= l.driveZ ? 3.2 : -3.2);
      for (const lz of [l.zNear, l.zFar]) if (Math.abs(z - lz) < 0.9) z = lz + (z >= lz ? 1.0 : -1.0);
    }
    sites.push({ s: -z, i });
  }
  // ---- pole models, merged
  const buckets = new Map<Material, BufferGeometry[]>(); const tops: Array<{ p: Vector3; n: Vector3; yaw: number }> = [];
  const m4 = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  for (const site of sites) {
    frameToWorld(e, site.s, side * POLE_LAT, P); const yaw = frameYaw(e, site.s); const gy = grade.groundY(side * POLE_LAT, -site.s);
    const px = P.x - ox, pz = P.z - oz; tops.push({ p: new Vector3(px, gy, pz), n: new Vector3(-P.tz, 0, P.tx), yaw }); circles.push({ x: P.x, z: P.z, r: 0.15, tag: 'pole' });
    if (!models) continue; const src = site.i % 3 === 1 ? models.tx : models.plain; m4.compose(new Vector3(px, gy, pz), q.setFromAxisAngle(up, yaw + (site.i % 2) * 0.04), one);
    for (const f of flat(src)) { const g = f.geo.clone(); g.applyMatrix4(m4); let a = buckets.get(f.mat); if (!a) { a = []; buckets.set(f.mat, a); } a.push(g); }
  }
  for (const [mat, geos] of buckets) { const g = mergeGeometries(geos) as BufferGeometry; for (const c of geos) c.dispose(); if (!g) { console.warn('pole geometry attributes differ, poles skipped'); continue; } const mesh = new Mesh(g, mat); mesh.castShadow = true; mesh.receiveShadow = true; g.computeBoundingSphere(); root.add(mesh); triangles += g.getAttribute('position').count / 3; }

  // ---- conductors between neighbouring poles (offsets follow each pole's own crossarm direction)
  const lines: Array<{ dx: number; y: number; sag: number }> = [{ dx: -0.52, y: 5.86, sag: 0.55 }, { dx: 0.0, y: 6.12, sag: 0.60 }, { dx: 0.52, y: 5.86, sag: 0.55 }, { dx: -0.25, y: 4.78, sag: 0.45 }, { dx: 0.25, y: 4.78, sag: 0.45 }];
  const wires: BufferGeometry[] = [];
  for (let k = 0; k < tops.length - 1; k++) { const a = tops[k]!, b = tops[k + 1]!; for (const l of lines) { const pts: Vector3[] = []; for (let u = 0; u <= 10; u++) { const t = u / 10; pts.push(new Vector3(a.p.x + a.n.x * l.dx * (1 - t) + b.n.x * l.dx * t + (b.p.x - a.p.x) * t, a.p.y + (b.p.y - a.p.y) * t + l.y - l.sag * 4 * t * (1 - t), a.p.z + a.n.z * l.dx * (1 - t) + b.n.z * l.dx * t + (b.p.z - a.p.z) * t)); } wires.push(T(new TubeGeometry(new CatmullRomCurve3(pts), 20, 0.013, 3, false))); } }
  if (wires.length) { const g = mergeGeometries(wires) as BufferGeometry; for (const w of wires) w.dispose(); root.add(new Mesh(g, lampKit().wireMat)); triangles += g.getAttribute('position').count / 3; }

  // ---- luminaires
  if (tops.length) {
    const kit = lampKit(), metal: BufferGeometry[] = [], lensOn: BufferGeometry[] = []; const armLen = 2.35;
    const local = (g: BufferGeometry, x: number, y: number, z: number, rz = 0): BufferGeometry => { g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz), one)); return T(g); };
    tops.forEach((t, idx) => {
      // zone of the pole decides how well the lights are kept
      const zn = zoneAt(world.seed, t.p.x + ox, t.p.z + oz), r = rnd();
      const state: LampState = zn === 'neglected' ? (r < 0.38 ? 'dead' : r < 0.62 ? 'flicker' : 'on') : zn === 'quiet' ? (r < 0.10 ? 'dead' : r < 0.22 ? 'flicker' : 'on') : (r < 0.07 ? 'dead' : r < 0.18 ? 'flicker' : 'on');
      const rot = new Matrix4().compose(t.p, q.setFromAxisAngle(up, t.yaw), one); const at = (g: BufferGeometry): BufferGeometry => { g.applyMatrix4(rot); return g; };
      const hx = dir * armLen, hy = 5.78;
      metal.push(at(local(new BoxGeometry(armLen, 0.07, 0.07), dir * armLen / 2, 5.45 + 0.17, 0, dir * 0.16)), at(local(new BoxGeometry(1.0, 0.13, 0.36), hx, hy, 0)), at(local(new BoxGeometry(0.5, 0.1, 0.3), hx - dir * 0.52, hy + 0.1, 0)));
      const headRel = new Vector3(hx, hy - 0.08, 0).applyMatrix4(rot); const head = new Vector3(headRel.x + ox, headRel.y, headRel.z + oz);
      let lens: Mesh | null = null, halo: Sprite | null = null, pool: Mesh | null = null;
      if (state !== 'dead') {
        const lg = at(local(new PlaneGeometry(0.86, 0.26).rotateX(Math.PI / 2), hx, hy - 0.07, 0));
        if (state === 'on') lensOn.push(lg); else { lens = new Mesh(lg, kit.lensMat.clone()); patchMaterial(lens.material as Material, { fog: 'normal' }); root.add(lens); }
        halo = new Sprite(new SpriteMaterial({ map: kit.haloTex, color: new Color(1.0, 0.55, 0.24), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); halo.position.copy(headRel); halo.position.y -= 0.1; root.add(halo);
        pool = new Mesh(new PlaneGeometry(10, 13).rotateX(-Math.PI / 2), kit.poolMat.clone()); patchMaterial(pool.material as Material, { fog: 'add' });
        const pm = pool.material as MeshBasicMaterial; pm.map = kit.poolTex; pm.color.copy(kit.poolMat.color); pm.polygonOffset = true; pm.polygonOffsetFactor = -3; pm.polygonOffsetUnits = -3;
        const sOnRoad = sites[idx]!.s, cx = new Vector3(dir * 3.0, 0, 0).applyAxisAngle(up, t.yaw);
        pool.position.set(t.p.x + cx.x, grade.roadEdge(-sOnRoad) + 0.07, t.p.z + cx.z); pool.rotation.set(Math.atan(eg.dy(sOnRoad)), t.yaw, 0, 'YXZ'); pool.renderOrder = 5; root.add(pool);
      }
      lamps.push({ head, state, flickerSeed: 3.7 * (idx + 1) + (hashStr(e.id) % 97), halo, lens, pool });
    });
    if (metal.length) { const g = mergeGeometries(metal) as BufferGeometry; for (const m of metal) m.dispose(); root.add(new Mesh(g, kit.metalMat)); triangles += g.getAttribute('position').count / 3; }
    if (lensOn.length) { const g = mergeGeometries(lensOn) as BufferGeometry; for (const m of lensOn) m.dispose(); root.add(new Mesh(g, kit.lensMat)); }
  }
  return { group: root, colliders: [], circles, lamps, triangles, dispose: () => { for (const l of lamps) { l.halo?.material.dispose(); (l.pool?.material as Material | undefined)?.dispose(); (l.lens?.material as Material | undefined)?.dispose(); l.pool?.geometry.dispose(); } disposeGroup(root); } };
}
