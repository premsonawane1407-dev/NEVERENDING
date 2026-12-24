/**
 * Analytic two-bone leg IK: plant the ankle at a target (in the root's frame), bend the knee toward `pole`, keep the foot flat with a given yaw.
 * The thigh and shin keep their bind-pose lengths; if the target is out of reach the leg simply straightens.
 */
import { Quaternion, Vector3, type Object3D } from 'three';
import type { RigBones } from './RigBones';

const _h = new Vector3(), _k = new Vector3(), _a = new Vector3(), _u = new Vector3(), _p = new Vector3(), _kn = new Vector3();
const _pq = new Quaternion(), _pqi = new Quaternion(), _fq = new Quaternion(), _rq = new Quaternion(), _pitchQ = new Quaternion(), _X = new Vector3(1, 0, 0), _Y = new Vector3(0, 1, 0), _t = new Vector3(), _t2 = new Vector3();
const DEG = Math.PI / 180;

export interface LegIkResult { reach: number; stretched: boolean }

/**
 * @param side 'Left' | 'Right'
 * @param target ankle target in WORLD space
 * @param pole direction the knee should point (world), e.g. forward with a little outward
 * @param footYawDeg yaw of the flat foot relative to the CHARACTER's heading (0 = the toes point exactly where she faces; + = toes turn toward her left), degrees about her up axis
 * @param footPitchDeg pitch of the foot about the ankle (+ = toes down, as the heel rises at toe-off; - = toes up, at heel strike)
 */
export function solveLeg(rig: RigBones, side: 'Left' | 'Right', target: Vector3, pole: Vector3, footYawDeg: number, footPitchDeg = 0): LegIkResult {
  const foot = `${side}Foot`, r = solveTwoBone(rig, `${side}UpLeg`, `${side}Leg`, foot, target, pole, true);
  // flat foot, turned by the requested yaw from the way the CHARACTER faces (not the world: she walks in every direction), whatever the leg's orientation
  orientFoot(rig, side, footYawDeg - bindToeYaw(rig, side), footPitchDeg);
  rig.update();
  return r;
}

function orientFoot(rig: RigBones, side: 'Left' | 'Right', yawDeg: number, pitchDeg: number): void {
  const foot = `${side}Foot`, f = rig.get(foot); f.parent!.getWorldQuaternion(_pq); _pqi.copy(_pq).invert(); rig.root.getWorldQuaternion(_rq);
  _fq.setFromAxisAngle(_Y, yawDeg * DEG); if (pitchDeg) _fq.premultiply(_pitchQ.setFromAxisAngle(_X, pitchDeg * DEG));
  f.quaternion.copy(_pqi).multiply(_rq).multiply(_fq).multiply(rig.bindQuat.get(foot)!);
}

const TOE_BIAS = new WeakMap<RigBones, { Left: number; Right: number }>();
/** How far the model's own foot bone points off its heading when laid flat with yaw 0 (degrees, + = toward her left). Models differ (0, 5 and 8 degrees were measured), so every foot is corrected by it and the toes end up exactly where the caller asks. */
function bindToeYaw(rig: RigBones, side: 'Left' | 'Right'): number {
  let m = TOE_BIAS.get(rig); if (!m) { m = { Left: NaN, Right: NaN }; TOE_BIAS.set(rig, m); }
  if (Number.isNaN(m[side])) {
    m[side] = 0; const toe = `${side}ToeBase`;
    if (rig.has(toe)) {
      orientFoot(rig, side, 0, 0); rig.update();
      rig.worldPos(`${side}Foot`, _t); rig.worldPos(toe, _t2); _t2.sub(_t); rig.root.getWorldQuaternion(_rq).invert(); _t2.applyQuaternion(_rq);
      if (Math.hypot(_t2.x, _t2.z) > 1e-3) m[side] = Math.atan2(_t2.x, _t2.z) / DEG;
    }
  }
  return m[side];
}

/** The same solver for any two-bone chain (arm: Arm, ForeArm, Hand): the end bone's world position is put on `target`, the middle joint bends toward `pole`. Bone lengths are the bind pose's. */
export function solveTwoBone(rig: RigBones, up: string, leg: string, foot: string, target: Vector3, pole: Vector3, face = false): LegIkResult {
  rig.get(up).quaternion.copy(rig.bindQuat.get(up)!); rig.get(leg).quaternion.copy(rig.bindQuat.get(leg)!);
  rig.update();
  rig.get(up).getWorldPosition(_h); rig.get(leg).getWorldPosition(_kn); rig.get(foot).getWorldPosition(_a);
  const l1 = _kn.distanceTo(_h), l2 = _a.distanceTo(_kn);
  _u.copy(target).sub(_h); let d = _u.length(); const stretched = d > l1 + l2 - 1e-4; d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-4, d)); _u.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _p.copy(pole).addScaledVector(_u, -pole.dot(_u)); if (_p.lengthSq() < 1e-8) _p.set(0, 0, 1); _p.normalize();
  const knee = new Vector3().copy(_h).addScaledVector(_u, a).addScaledVector(_p, hgt);
  rig.aim(up, leg, new Vector3().copy(knee).sub(_h));
  if (face) faceRoll(rig, up, leg, pole);               // the thigh's front turns to where the knee points (the pelvis's yaw is taken up at the hip joint, not carried down the leg)
  const ankle = new Vector3().copy(_h).addScaledVector(_u, d);
  rig.get(leg).getWorldPosition(_k); rig.aim(leg, foot, new Vector3().copy(ankle).sub(_k));
  if (face) faceRoll(rig, leg, foot, pole);             // ... and the shin's front follows, so thigh, knee, shin and foot all face the same way
  rig.update();
  return { reach: d, stretched };
}

const _bq = new Quaternion(), _qt = new Quaternion(), _ax = new Vector3(), _p0 = new Vector3(), _p1 = new Vector3(), _fr = new Vector3(), _wn = new Vector3(), _cr = new Vector3();
const FRONT = new WeakMap<RigBones, Map<string, Vector3 | null>>();

/** A bone's "front" in its own frame: the character's forward (+z in the root frame, as in the bind pose) with the bone's axis taken out. Read once from the bind pose, so a bone with no roll stays exactly as skinned. */
function bindFront(rig: RigBones, boneName: string, childName: string): Vector3 | null {
  let m = FRONT.get(rig); if (!m) { m = new Map(); FRONT.set(rig, m); }
  if (m.has(boneName)) return m.get(boneName)!;
  const q = new Quaternion(), chain: Object3D[] = []; for (let o: Object3D | null = rig.get(boneName); o && o !== rig.root; o = o.parent) chain.push(o);
  for (let i = chain.length - 1; i >= 0; i--) q.multiply(rig.bindQuat.get(chain[i]!.name) ?? chain[i]!.quaternion);     // the bone's bind rotation in the root frame
  const cp = rig.bindPos.get(childName); let out: Vector3 | null = null;
  if (cp) { const axis = cp.clone().applyQuaternion(q).normalize(), f = new Vector3(0, 0, 1).addScaledVector(axis, -axis.z); if (f.lengthSq() > 1e-6) out = f.normalize().applyQuaternion(q.clone().invert()); }
  m.set(boneName, out); return out;
}

/** Roll `boneName` about its own axis (towards `childName`) until its front faces `want` (world direction). The bone's axis and everything past it stay where they are. */
function faceRoll(rig: RigBones, boneName: string, childName: string, want: Vector3): void {
  const fl = bindFront(rig, boneName, childName); if (!fl) return;
  const bone = rig.get(boneName); rig.update();
  bone.getWorldQuaternion(_bq); bone.getWorldPosition(_p0); rig.get(childName).getWorldPosition(_p1); _ax.copy(_p1).sub(_p0); if (_ax.lengthSq() < 1e-10) return; _ax.normalize();
  _fr.copy(fl).applyQuaternion(_bq); _fr.addScaledVector(_ax, -_fr.dot(_ax)); _wn.copy(want); _wn.addScaledVector(_ax, -_wn.dot(_ax));
  if (_fr.lengthSq() < 1e-8 || _wn.lengthSq() < 1e-8) return; _fr.normalize(); _wn.normalize();
  const ang = Math.atan2(_ax.dot(_cr.crossVectors(_fr, _wn)), _fr.dot(_wn));
  _qt.setFromAxisAngle(_ax, ang); bone.parent!.getWorldQuaternion(_pq); _pqi.copy(_pq).invert();
  bone.quaternion.copy(_pqi).multiply(_qt).multiply(_bq); rig.update();
}
