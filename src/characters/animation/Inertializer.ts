/**
 * Inertialized transitions (David Bollo, "Inertialization: High-Performance Animation Transitions in Gears of War", GDC 2018; the same idea as the "dead
 * blending" of Daniel Holden, 2023): when the pose source changes at once - the planted standing feet handing the legs to the walk, the free mode handing the
 * facing to the focus mode - the new pose is used straight away, and the DIFFERENCE between what was on screen and the new pose is carried on top of it and
 * decayed to nothing by a fifth-order curve that starts with the old pose's own velocity and ends with no velocity and no acceleration. Unlike a cross-fade
 * there is no second pose to evaluate, no foot sliding from averaging two strides, and no visible kink at the start: the joints carry on the way they were going
 * and settle into the new motion.
 *
 * Works on the local rotations (and the root bone's position) of a set of bones of one RigBones after the new pose has been written and before anything that
 * depends on it is solved (here: legs, pelvis and spine, before the arms and the torch are laid over them).
 */
import { Quaternion, Vector3 } from 'three';
import type { RigBones } from './RigBones';

/**
 * The decaying offset at time t after the switch: x0 is its size then, v0 how fast it was changing (negative = already shrinking), over t1 seconds. Returns the
 * size at t (0 from t1 on). Bollo's quintic; t1 is shortened if the offset is already shrinking fast enough to be gone sooner, and the start acceleration is
 * kept from pushing it back past zero.
 */
export function inertialOffset(x0: number, v0: number, t1: number, t: number): number {
  if (x0 === 0 && v0 === 0) return 0;
  const sign = x0 < 0 ? -1 : 1; x0 *= sign; v0 *= sign;
  if (v0 > 0) v0 = 0;                                        // growing away from the new pose: start from rest instead of overshooting
  if (v0 < 0) t1 = Math.min(t1, (-5 * x0) / v0);
  if (t >= t1 || t1 <= 1e-5) return 0;
  const a0 = Math.max(0, (-8 * v0 * t1 - 20 * x0) / (t1 * t1));
  const t2 = t1 * t1, t3 = t2 * t1, t4 = t3 * t1, t5 = t4 * t1;
  const A = -(a0 * t2 + 6 * v0 * t1 + 12 * x0) / (2 * t5), B = (3 * a0 * t2 + 16 * v0 * t1 + 30 * x0) / (2 * t4), C = -(3 * a0 * t2 + 12 * v0 * t1 + 20 * x0) / (2 * t3);
  return sign * (A * t ** 5 + B * t ** 4 + C * t ** 3 + (a0 / 2) * t * t + v0 * t + x0);
}

/** legs, pelvis and spine: what the locomotion owns (the arms and the torch belong to the torch's own system and are laid on after) */
export const LOCO_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'] as const;

interface Track { name: string; prev: Quaternion; prev2: Quaternion; axis: Vector3; x0: number; v0: number }
const _q = new Quaternion(), _off = new Quaternion(), _v = new Vector3();

export class Inertializer {
  private readonly tracks: Track[] = [];
  private readonly pos = { prev: new Vector3(), prev2: new Vector3(), dir: new Vector3(), x0: 0, v0: 0 };
  private t = -1; private t1 = 0.3; private pending = 0; private lastDt = 1 / 60; private frames = 0;
  constructor(private readonly rig: RigBones, bones: readonly string[] = LOCO_BONES, private readonly rootBone = 'Hips') {
    for (const name of bones) if (rig.has(name)) { const q = rig.get(name).quaternion; this.tracks.push({ name, prev: q.clone(), prev2: q.clone(), axis: new Vector3(1, 0, 0), x0: 0, v0: 0 }); }
  }

  /** the pose source has just changed: blend out of the old one over about `seconds` */
  trigger(seconds = 0.3): void { this.pending = Math.max(this.pending, seconds); }
  get active(): boolean { return this.t >= 0; }

  /** call once a frame, after the new pose is written: lays the decaying offset over it and remembers what was shown */
  apply(dt: number): void {
    const rig = this.rig;
    if (this.pending > 0 && this.frames >= 2) {
      this.t1 = this.pending; this.t = 0;
      for (const k of this.tracks) {
        const q = rig.get(k.name).quaternion;
        _off.copy(k.prev).multiply(_q.copy(q).invert()); if (_off.w < 0) { _off.x = -_off.x; _off.y = -_off.y; _off.z = -_off.z; _off.w = -_off.w; }
        const s = Math.hypot(_off.x, _off.y, _off.z); k.x0 = 2 * Math.atan2(s, _off.w);
        if (s > 1e-7) k.axis.set(_off.x / s, _off.y / s, _off.z / s); else { k.x0 = 0; k.v0 = 0; continue; }
        // how far the frame before was from the new pose, about the same axis: the offset's velocity
        _off.copy(k.prev2).multiply(_q.copy(q).invert()); if (_off.w < 0) { _off.x = -_off.x; _off.y = -_off.y; _off.z = -_off.z; _off.w = -_off.w; }
        const xm = 2 * Math.atan2(_off.x * k.axis.x + _off.y * k.axis.y + _off.z * k.axis.z, _off.w); k.v0 = (k.x0 - xm) / Math.max(1e-4, this.lastDt);
      }
      const P = this.pos, now = rig.get(this.rootBone).position; P.dir.copy(P.prev).sub(now); P.x0 = P.dir.length();
      if (P.x0 > 1e-6) { P.dir.multiplyScalar(1 / P.x0); P.v0 = (P.x0 - _v.copy(P.prev2).sub(now).dot(P.dir)) / Math.max(1e-4, this.lastDt); } else { P.x0 = 0; P.v0 = 0; }
    }
    this.pending = 0;
    if (this.t >= 0) {
      let any = false;
      for (const k of this.tracks) { const x = inertialOffset(k.x0, k.v0, this.t1, this.t); if (x === 0) continue; any = true; const q = rig.get(k.name).quaternion; q.premultiply(_off.setFromAxisAngle(k.axis, x)); }
      const P = this.pos, x = inertialOffset(P.x0, P.v0, this.t1, this.t); if (x !== 0) { any = true; rig.get(this.rootBone).position.addScaledVector(P.dir, x); }
      this.t += dt; if (!any || this.t >= this.t1) this.t = -1;
    }
    for (const k of this.tracks) { k.prev2.copy(k.prev); k.prev.copy(rig.get(k.name).quaternion); }
    this.pos.prev2.copy(this.pos.prev); this.pos.prev.copy(rig.get(this.rootBone).position);
    if (dt > 0) this.lastDt = dt; this.frames++;
  }
}
