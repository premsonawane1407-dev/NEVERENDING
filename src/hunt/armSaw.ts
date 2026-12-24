/**
 * Puts the owner's separate chainsaw into the empty-handed Huntress. Done once, on the loaded scene, before the character is built from it:
 *   1. her arms are lengthened (this body's are about a third short of the first model's and cannot reach round a saw),
 *   2. her fingers are bent round the two handles (their skin is barely weighted to the finger bones, so the mesh itself is shaped), and
 *   3. the saw rides a new "Chainsaw" bone under her chest, with the handles, the hand grips and the guide bar written on it for sawPose and SawFx.
 * Only the hunt's own copy of the model is changed; the files on disk are not.
 */
import { Bone, BufferAttribute, Matrix4, Mesh, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';

export type Side = 'Left' | 'Right';
type V3 = [number, number, number];

/** The saw in its own space (public/assets/characters/chainsaw_prop.glb): metres, +x along the bar, +y up, +z to the holder's right. */
export const PROP = {
  model: 'chainsaw_prop',
  bar: { base: [-0.05, 0.083, 0.058] as V3, tip: [0.475, 0.098, 0.058] as V3, halfWidth: 0.05, halfThick: 0.006 },
  /** her left hand on top of the wrap handle, her right on the rear trigger handle: a point on each grip's centre line, and the way along it that her index finger lies */
  handles: {
    Left: { at: [-0.118, 0.272, -0.02] as V3, along: [0, 0, 1] as V3, radius: 0.018 },
    Right: { at: [-0.421, 0.151, 0.004] as V3, along: [0.954, 0.3, 0] as V3, radius: 0.016 },
  },
  /** carried: the point midway between the grips, from her chest (left, up, forward), and where the bar points (degrees toward her left, above level) */
  rest: { mid: [-0.015, -0.36, 0.17] as V3, az: 52, el: -24 },
  /** metres more it rises as she brings it up to use it (it rides low when carried, so that her arms hang) */
  raise: 0.14,
};
/** shoulder-to-wrist length, times the model's own */
export const ARM_STRETCH = 1.4;

/** A hand's grip in the hand bone's own space: where the handle's centre line passes, which way the fingers leave the palm, and from little finger to index. */
export interface HandGrip { grip: Vector3; finger: Vector3; along: Vector3 }
export interface Held {
  rest: { pos: Vector3; quat: Quaternion; mid: Vector3 };
  raise: number;
  handles: Record<Side, { at: Vector3; along: Vector3 }>;
  hands: Record<Side, HandGrip>;
}

const smooth = (a: number, b: number, t: number): number => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const DEG = Math.PI / 180;

function skinnedMeshes(root: Object3D): SkinnedMesh[] { const out: SkinnedMesh[] = []; root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) out.push(o as SkinnedMesh); }); return out; }
/** an attribute that can be written to freely (compressed files store positions and normals as small integers) */
function floats(mesh: SkinnedMesh, name: string): BufferAttribute | null {
  const a = mesh.geometry.getAttribute(name) as BufferAttribute | undefined; if (!a) return null;
  if (a.array instanceof Float32Array && a instanceof BufferAttribute) return a;
  const out = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  const b = new BufferAttribute(out, a.itemSize); mesh.geometry.setAttribute(name, b); return b;
}
interface Influence { name: string; w: number }
function influences(mesh: SkinnedMesh, v: number, out: Influence[]): Influence[] {
  const si = mesh.geometry.getAttribute('skinIndex') as BufferAttribute, sw = mesh.geometry.getAttribute('skinWeight') as BufferAttribute; out.length = 0;
  for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > 0) out.push({ name: mesh.skeleton.bones[si.getComponent(v, k)]!.name, w }); }
  return out;
}

/** Lengthen both arms by `s`: the joints move out along the limb and the skin goes with them (the short sleeve stays where it is). */
export function stretchArms(root: Object3D, s: number): void {
  root.updateMatrixWorld(true);
  const meshes = skinnedMeshes(root); if (!meshes.length) return;
  const bones = new Map(meshes[0]!.skeleton.bones.map((b) => [b.name, b as Object3D]));
  const at = (n: string): Vector3 => bones.get(n)!.getWorldPosition(new Vector3());
  const moved = new Map<string, Vector3>();                       // bone -> how far its joint goes
  const sides = (['Left', 'Right'] as const).map((side) => {
    const S = at(`${side}Arm`), E = at(`${side}ForeArm`), W = at(`${side}Hand`), u = E.clone().sub(S), f = W.clone().sub(E), lu = u.length(), lf = f.length(); u.normalize(); f.normalize();
    const du = u.clone().multiplyScalar(lu * (s - 1)), df = f.clone().multiplyScalar(lf * (s - 1));
    moved.set(`${side}ForeArm`, du.clone());
    if (bones.has(`${side}ForeArmTwist`)) { const t = Math.max(0, Math.min(1, at(`${side}ForeArmTwist`).sub(E).dot(f) / lf)); moved.set(`${side}ForeArmTwist`, du.clone().addScaledVector(df, t)); }
    bones.get(`${side}Hand`)!.traverse((o) => moved.set(o.name, du.clone().add(df)));
    return { side, S, E, u, f, lu, lf, du, df };
  });

  const x = new Vector3(), d = new Vector3(), n = new Vector3(), inv = new Matrix4(), list: Influence[] = [];
  for (const mesh of meshes) {
    const P = floats(mesh, 'position')!, N = floats(mesh, 'normal'); inv.copy(mesh.bindMatrix).invert();
    for (let v = 0; v < P.count; v++) {
      influences(mesh, v, list); d.set(0, 0, 0); let touched = false, fore = 0, axis: Vector3 | null = null;
      x.fromBufferAttribute(P, v).applyMatrix4(mesh.bindMatrix);
      for (const { name, w } of list) {
        for (const a of sides) {
          if (!name.startsWith(a.side)) continue;
          if (name === `${a.side}Arm`) { d.addScaledVector(a.du, w * smooth(0.3, 1, x.clone().sub(a.S).dot(a.u) / a.lu)); touched = true; }
          else if (name.startsWith(`${a.side}ForeArm`)) { d.addScaledVector(a.du, w).addScaledVector(a.df, w * Math.max(0, Math.min(1, x.clone().sub(a.E).dot(a.f) / a.lf))); touched = true; fore += w; axis = a.f; }
          else if (name.startsWith(`${a.side}Hand`)) { d.addScaledVector(a.du, w).addScaledVector(a.df, w); touched = true; }
        }
      }
      if (!touched) continue;
      x.add(d).applyMatrix4(inv); P.setXYZ(v, x.x, x.y, x.z);
      if (N && axis && fore > 0) { n.fromBufferAttribute(N, v); n.addScaledVector(axis, -(1 - 1 / s) * fore * n.dot(axis)).normalize(); N.setXYZ(v, n.x, n.y, n.z); }
    }
    P.needsUpdate = true; if (N) N.needsUpdate = true;
  }

  // the joints themselves: inverse bind matrices first (they may be shared between the levels of detail, so each once), then the bones from the shoulder down
  const done = new Set<Matrix4>(), shift = new Matrix4();
  for (const mesh of meshes) mesh.skeleton.bones.forEach((b, i) => {
    const m = moved.get(b.name), ibm = mesh.skeleton.boneInverses[i]!; if (!m || done.has(ibm)) return; done.add(ibm); ibm.multiply(shift.makeTranslation(-m.x, -m.y, -m.z));
  });
  const want = new Map<string, Vector3>(); for (const [name, m] of moved) want.set(name, at(name).add(m));
  for (const a of sides) bones.get(`${a.side}Arm`)!.traverse((o) => { const p = want.get(o.name); if (!p) return; o.parent!.updateWorldMatrix(true, false); o.position.copy(o.parent!.worldToLocal(p.clone())); o.updateWorldMatrix(false, false); });
  root.updateMatrixWorld(true);
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
/** how far from a finger's bone line its skin can be */
const REACH = 0.02;

/**
 * Shape one hand round a handle of `radius`: every finger is laid onto a circle about the handle's centre line, joint by joint, and the thumb comes round from the other side.
 * Returns where that centre line lies in the hand, for placing the hand on the saw.
 */
export function gripHand(root: Object3D, side: Side, radius: number): HandGrip {
  root.updateMatrixWorld(true);
  const meshes = skinnedMeshes(root), bones = new Map(meshes[0]!.skeleton.bones.map((b) => [b.name, b as Object3D]));
  const at = (n: string): Vector3 => bones.get(n)!.getWorldPosition(new Vector3());
  const hand = bones.get(`${side}Hand`)!, W = at(`${side}Hand`);
  const knuckles = FINGERS.map((f) => at(`${side}Hand${f}1`)), mcp = knuckles.reduce((a, b) => a.add(b), new Vector3()).divideScalar(4);
  const d = mcp.clone().sub(W).normalize();                                                  // out of the palm
  const a = at(`${side}HandIndex1`).sub(at(`${side}HandPinky1`)); a.addScaledVector(d, -a.dot(d)).normalize();   // little finger -> index
  const p = side === 'Left' ? d.clone().cross(a) : a.clone().cross(d);                       // out of the palm's face
  const centre = mcp.clone().addScaledVector(d, -0.01).addScaledVector(p, radius + 0.012);

  interface Chain { joints: Vector3[]; turn: Quaternion[] }
  const chains: Chain[] = [];
  const dirOf = (from: Vector3, to: Vector3): Vector3 => to.clone().sub(from).normalize();
  const R = radius + 0.0065, curlAxis = d.clone().cross(p).normalize();                      // turning about it carries the fingers toward the palm's face
  for (const f of FINGERS) {
    const joints = [1, 2, 3, 4].map((k) => at(`${side}Hand${f}${k}`)), turn: Quaternion[] = [];
    // in the plane across the handle: walk the finger round the circle, each segment ending on it
    const q = { x: joints[0]!.clone().sub(centre).dot(d), y: joints[0]!.clone().sub(centre).dot(p) }; let prevAngle = -0.25, prevTurn = 0;
    for (let j = 0; j < 3; j++) {
      const seg = joints[j + 1]!.clone().sub(joints[j]!), L = Math.hypot(seg.dot(d), seg.dot(p)), was = Math.atan2(seg.dot(p), seg.dot(d));
      let best = prevAngle, err = Infinity;
      for (let t = prevAngle; t <= prevAngle + 100 * DEG; t += DEG) {
        const r = Math.hypot(q.x + L * Math.cos(t), q.y + L * Math.sin(t)); if (r <= R) { best = t; break; }
        if (r - R < err) { err = r - R; best = t; }
      }
      q.x += L * Math.cos(best); q.y += L * Math.sin(best); prevAngle = best;
      const total = best - was; turn.push(new Quaternion().setFromAxisAngle(curlAxis, total - prevTurn)); prevTurn = total;
    }
    chains.push({ joints, turn });
  }
  {
    const joints = [1, 2, 3, 4].map((k) => at(`${side}HandThumb${k}`)), turn: Quaternion[] = [], total = new Quaternion();
    const aim: V3[] = [[0.7, 0.16, 0.7], [0.82, -0.12, 0.56], [0.86, -0.34, 0.34]];          // (out of the palm, toward the index side, toward the palm's face)
    for (let j = 0; j < 3; j++) {
      const want = d.clone().multiplyScalar(aim[j]![0]).addScaledVector(a, aim[j]![1]).addScaledVector(p, aim[j]![2]).normalize();
      const next = new Quaternion().setFromUnitVectors(dirOf(joints[j]!, joints[j + 1]!), want);
      turn.push(total.clone().invert().multiply(next)); total.copy(next);
    }
    chains.push({ joints, turn });
  }

  const x = new Vector3(), n = new Vector3(), inv = new Matrix4(), list: Influence[] = [], q = new Quaternion(), all = new Quaternion(), ident = new Quaternion(), seg = new Vector3(), rel = new Vector3();
  for (const mesh of meshes) {
    const P = floats(mesh, 'position')!, N = floats(mesh, 'normal'), SI = mesh.geometry.getAttribute('skinIndex') as BufferAttribute, SW = mesh.geometry.getAttribute('skinWeight') as BufferAttribute;
    const handIndex = mesh.skeleton.bones.findIndex((b) => b.name === `${side}Hand`); inv.copy(mesh.bindMatrix).invert();
    for (let v = 0; v < P.count; v++) {
      let weight = 0; for (const i of influences(mesh, v, list)) if (i.name.startsWith(`${side}Hand`)) weight += i.w;
      if (weight < 0.5) continue;
      x.fromBufferAttribute(P, v).applyMatrix4(mesh.bindMatrix);
      // which finger, and how far along it (from the knuckle)
      let chain = -1, near = REACH, along = 0;
      chains.forEach((c, ci) => {
        let before = 0;
        for (let j = 0; j < 3; j++) {
          seg.subVectors(c.joints[j + 1]!, c.joints[j]!); const len = seg.length(); seg.divideScalar(len || 1);
          const raw = rel.subVectors(x, c.joints[j]!).dot(seg), t = Math.max(j === 0 ? -0.012 : 0, Math.min(j === 2 ? len + 0.03 : len, raw)), dist = rel.addScaledVector(seg, -t).length();
          if (dist < near) { near = dist; chain = ci; along = before + t; }
          before += len;
        }
      });
      if (chain < 0 || along < -0.006) continue;
      const c = chains[chain]!; all.identity(); if (N) n.fromBufferAttribute(N, v);
      let s = c.joints[0]!.distanceTo(c.joints[1]!) + c.joints[1]!.distanceTo(c.joints[2]!);       // arc length at joint 3, then back toward the knuckle
      for (let j = 2; j >= 0; j--) {
        const w = chain === 4 && j === 0 ? smooth(0, 0.022, along) : smooth(s - 0.006, s + 0.006, along);
        if (w > 0) { q.copy(ident).slerp(c.turn[j]!, w); x.sub(c.joints[j]!).applyQuaternion(q).add(c.joints[j]!); all.premultiply(q); }
        if (j > 0) s -= c.joints[j - 1]!.distanceTo(c.joints[j]!);
      }
      x.applyMatrix4(inv); P.setXYZ(v, x.x, x.y, x.z);
      if (N) { n.applyQuaternion(all).normalize(); N.setXYZ(v, n.x, n.y, n.z); }
      SI.setXYZW(v, handIndex, 0, 0, 0); SW.setXYZW(v, 1, 0, 0, 0);       // the shape is in the mesh now: the finger bones must not curl it again
    }
    P.needsUpdate = true; if (N) N.needsUpdate = true; SI.needsUpdate = true; SW.needsUpdate = true;
  }
  const back = hand.getWorldQuaternion(new Quaternion()).invert();
  return { grip: hand.worldToLocal(centre.clone()), finger: d.applyQuaternion(back), along: a.applyQuaternion(back) };
}

/** The saw's turn when carried with its bar toward (az, el): its +x (the bar) goes to straight ahead, then tips and swings. */
export function carriedQuat(azDeg: number, elDeg: number): Quaternion {
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), azDeg * DEG)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -elDeg * DEG))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -90 * DEG));
}

/**
 * The whole job, on the freshly loaded `body` and `saw` scenes (before a CharacterModel is made of `body`).
 * The saw's meshes are renamed so that the character's level-of-detail pick does not take them for her own.
 */
export function armWithSaw(body: Object3D, saw: Object3D, stretch = ARM_STRETCH): Object3D {
  stretchArms(body, stretch);
  const hands = { Left: gripHand(body, 'Left', PROP.handles.Left.radius), Right: gripHand(body, 'Right', PROP.handles.Right.radius) };
  let chest: Object3D | undefined; body.traverse((o) => { if (o.name === 'Spine2') chest = o; });
  if (!chest) throw new Error('the body has no chest bone');

  const extra: Object3D[] = [];
  saw.traverse((o) => { const k = /^LOD(\d)/.exec(o.name); if (!k) return; if (k[1] !== '0') extra.push(o); o.name = `saw_${o.name.toLowerCase()}`; const m = o as Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  for (const o of extra) o.removeFromParent();
  saw.name = 'saw_prop';

  body.updateMatrixWorld(true);
  const handles = { Left: { at: new Vector3(...PROP.handles.Left.at), along: new Vector3(...PROP.handles.Left.along).normalize() }, Right: { at: new Vector3(...PROP.handles.Right.at), along: new Vector3(...PROP.handles.Right.along).normalize() } };
  const chestPos = chest.getWorldPosition(new Vector3()), chestQuat = chest.getWorldQuaternion(new Quaternion()), quat = carriedQuat(PROP.rest.az, PROP.rest.el);
  const mid = new Vector3(...PROP.rest.mid), grips = handles.Left.at.clone().add(handles.Right.at).multiplyScalar(0.5);
  const origin = chestPos.clone().add(mid).sub(grips.applyQuaternion(quat));

  const bone = new Bone(); bone.name = 'Chainsaw'; chest.add(bone);
  chest.updateWorldMatrix(true, false); bone.position.copy(chest.worldToLocal(origin.clone())); bone.quaternion.copy(chestQuat.clone().invert().multiply(quat)); bone.add(saw);
  const toChest = chestQuat.clone().invert();
  const held: Held = { rest: { pos: origin.sub(chestPos).applyQuaternion(toChest), quat: toChest.clone().multiply(quat), mid: mid.applyQuaternion(toChest) }, raise: PROP.raise, handles, hands };
  bone.userData['held'] = held;
  bone.userData['bar'] = { base: new Vector3(...PROP.bar.base), tip: new Vector3(...PROP.bar.tip), normal: new Vector3(0, 0, 1), halfWidth: PROP.bar.halfWidth, halfThick: PROP.bar.halfThick };
  body.updateMatrixWorld(true);
  return bone;
}
