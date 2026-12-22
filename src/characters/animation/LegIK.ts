/**
 * Analytic two-bone leg IK: plant the ankle at a target (in the root's frame), bend the knee toward `pole`, keep the foot flat with a given yaw.
 * The thigh and shin keep their bind-pose lengths; if the target is out of reach the leg simply straightens.
 */
import { Quaternion, Vector3 } from 'three';
import type { RigBones } from './RigBones';

const _h = new Vector3(), _k = new Vector3(), _a = new Vector3(), _u = new Vector3(), _p = new Vector3(), _kn = new Vector3();
const _pq = new Quaternion(), _pqi = new Quaternion(), _fq = new Quaternion(), _pitchQ = new Quaternion(), _X = new Vector3(1, 0, 0), _Y = new Vector3(0, 1, 0);

export interface LegIkResult { reach: number; stretched: boolean }

/**
 * @param side 'Left' | 'Right'
 * @param target ankle target in WORLD space
 * @param pole direction the knee should point (world), e.g. forward with a little outward
 * @param footYawDeg yaw of the flat foot (toe-out), degrees about +y
 * @param footPitchDeg pitch of the foot about the ankle (+ = toes down, as the heel rises at toe-off; - = toes up, at heel strike)
 */
export function solveLeg(rig: RigBones, side: 'Left' | 'Right', target: Vector3, pole: Vector3, footYawDeg: number, footPitchDeg = 0): LegIkResult {
  const foot = `${side}Foot`, r = solveTwoBone(rig, `${side}UpLeg`, `${side}Leg`, foot, target, pole);
  // flat foot with the requested yaw, regardless of how the leg is oriented
  const f = rig.get(foot); f.parent!.getWorldQuaternion(_pq); _pqi.copy(_pq).invert(); _fq.setFromAxisAngle(_Y, footYawDeg * Math.PI / 180); if (footPitchDeg) _fq.premultiply(_pitchQ.setFromAxisAngle(_X, footPitchDeg * Math.PI / 180));
  f.quaternion.copy(_pqi).multiply(_fq).multiply(rig.bindQuat.get(foot)!);
  rig.update();
  return r;
}

/** The same solver for any two-bone chain (arm: Arm, ForeArm, Hand): the end bone's world position is put on `target`, the middle joint bends toward `pole`. Bone lengths are the bind pose's. */
export function solveTwoBone(rig: RigBones, up: string, leg: string, foot: string, target: Vector3, pole: Vector3): LegIkResult {
  rig.get(up).quaternion.copy(rig.bindQuat.get(up)!); rig.get(leg).quaternion.copy(rig.bindQuat.get(leg)!);
  rig.update();
  rig.get(up).getWorldPosition(_h); rig.get(leg).getWorldPosition(_kn); rig.get(foot).getWorldPosition(_a);
  const l1 = _kn.distanceTo(_h), l2 = _a.distanceTo(_kn);
  _u.copy(target).sub(_h); let d = _u.length(); const stretched = d > l1 + l2 - 1e-4; d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-4, d)); _u.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _p.copy(pole).addScaledVector(_u, -pole.dot(_u)); if (_p.lengthSq() < 1e-8) _p.set(0, 0, 1); _p.normalize();
  const knee = new Vector3().copy(_h).addScaledVector(_u, a).addScaledVector(_p, hgt);
  rig.aim(up, leg, new Vector3().copy(knee).sub(_h));
  const ankle = new Vector3().copy(_h).addScaledVector(_u, d);
  rig.get(leg).getWorldPosition(_k); rig.aim(leg, foot, new Vector3().copy(ankle).sub(_k));
  rig.update();
  return { reach: d, stretched };
}
