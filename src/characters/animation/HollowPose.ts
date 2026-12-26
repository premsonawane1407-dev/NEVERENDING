/**
 * How the Hollow carries himself, laid on top of the walk (docs/PREPRODUCTION/HOLLOW_CONCEPT.md sections 2 and 5; references in docs/CHARACTER_REALISM/HOLLOW_MODEL.md).
 * Run by the animator after its own layers (HumanAnimator.overlay), on a rig built by tools/characters/hollow.mjs (world-aligned joints, T-pose bind).
 *   - the head: a permanent roll to his right and a forward pitch (trait 4), the small sudden tilts of a thing that is listening (observing: every 6-15 s,
 *     4-8 degrees, settled in 0.6-1.2 s), and while he is paused under the player's eyes, tiny movements of the head and nothing else
 *   - the joints bent the wrong way (trait 3): elbows 10-20 degrees past straight at rest, knees 8-12 degrees back (fading out as he walks, where a knee
 *     that bent backwards would trip him: the asymmetric, uneven gait carries the wrongness there instead)
 *   - the long left arm reaching first when he takes someone (the attack, section 5), the fingers curling now and then
 * It knows nothing of the hunt: the host fills in `HollowPoseState` each frame.
 */
import { Quaternion, Vector3, type Bone } from 'three';
import type { RigBones } from './RigBones';

export interface HollowPoseState {
  /** 0..1: the long left arm up and out toward what he wants (the attack and the capture) */ reach: number;
  /** 0..1: he is holding still under the player's eyes (the Unnatural Pause): only the head moves, a little */ pause: number;
  /** 0..1: standing (1) or walking or running (0): the knees lock back only when he stands */ still: number;
  /** degrees, extra roll of the head from the hunt (its own tilts) */ tilt: number;
  /** 0..1: hunting: the head drops forward with the lean */ hunt: number;
}
export const hollowRest = (): HollowPoseState => ({ reach: 0, pause: 0, still: 1, tilt: 0, hunt: 0 });

/** the concept's numbers (section 2), in degrees */
export const HOLLOW_POSE = { headRoll: 15, headPitch: 8, elbowBack: 15, kneeBack: 10, tiltEvery: [6, 15] as const, tiltSize: [4, 8] as const, tiltSettle: [0.6, 1.2] as const };

const DEG = Math.PI / 180, _q = new Quaternion(), _p = new Quaternion(), _a = new Vector3(), _x = new Vector3();
/** Turn `bone` by `deg` about a world axis (it keeps its other rotation): the rig's joints are world-aligned in the bind, so world axes say what they mean. */
function turnWorld(bone: Bone, axis: Vector3, deg: number): void {
  if (!deg || !bone.parent) return; bone.parent.getWorldQuaternion(_p); _a.copy(axis).applyQuaternion(_p.clone().invert());
  bone.quaternion.premultiply(_q.setFromAxisAngle(_a.normalize(), deg * DEG));
}

/** The pose's own clock: the listening tilts and the finger curls come at random, deterministic by seed. */
export class HollowPose {
  private seed: number; private tiltIn = 3; private tiltFrom = 0; private tiltTo = 0; private tiltT = 1; private tiltDur = 1; private curlIn = 5; private curl = 0; private curlT = 9; private t = 0;
  constructor(seed = 1) { this.seed = seed >>> 0 || 1; }
  private rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  private between(a: number, b: number): number { return a + (b - a) * this.rnd(); }
  /** the listening tilt now (degrees), for checks */ tilt = 0;

  apply(rig: RigBones, s: HollowPoseState, dt: number): void {
    this.t += dt;
    // the listening tilt: sudden, then held (observing and paused only; walking he carries the head as it is)
    this.tiltIn -= dt * (0.25 + 0.75 * Math.max(s.still, s.pause));
    if (this.tiltIn <= 0) { this.tiltIn = this.between(...HOLLOW_POSE.tiltEvery); this.tiltFrom = this.tilt; this.tiltTo = (this.rnd() < 0.5 ? -1 : 1) * this.between(...HOLLOW_POSE.tiltSize); this.tiltT = 0; this.tiltDur = this.between(...HOLLOW_POSE.tiltSettle); }
    this.tiltT += dt; { const u = Math.min(1, this.tiltT / this.tiltDur), k = 1 - (1 - u) ** 4; this.tilt = this.tiltFrom + (this.tiltTo - this.tiltFrom) * k; }   // fast at first, then settling
    const root = rig.root; root.updateWorldMatrix(true, false);
    const side = _x.set(1, 0, 0).transformDirection(root.matrixWorld);          // his left, in the world
    // head and neck: rolled to his right and pitched forward for good; paused, a slow small searching of the head (a few degrees, never the body)
    if (rig.has('Head')) {
      const pz = s.pause * (Math.sin(this.t * 0.7) * 2.2 + Math.sin(this.t * 1.9 + 1) * 0.8), px = s.pause * Math.sin(this.t * 0.5 + 2) * 1.6;
      rig.add('Head', HOLLOW_POSE.headPitch + 10 * s.hunt + px, pz * 0.6, HOLLOW_POSE.headRoll + this.tilt + s.tilt + pz);
      if (rig.has('Neck')) rig.add('Neck', 3 + 6 * s.hunt, 0, 2);
    }
    // elbows locked past straight: the forearm swung back about his side axis (hanging arms: back is backward)
    for (const S of ['Left', 'Right'] as const) {
      const fore = rig.bones.get(`${S}ForeArm`); if (!fore) continue;
      turnWorld(fore, side, -(HOLLOW_POSE.elbowBack + (S === 'Left' ? 3 : -2)) * (1 - s.reach));
    }
    // knees back while he stands: shin forward, thigh back by half as much, so the foot stays under him
    for (const S of ['Left', 'Right'] as const) {
      const up = rig.bones.get(`${S}UpLeg`), leg = rig.bones.get(`${S}Leg`); if (!up || !leg) continue;
      const k = HOLLOW_POSE.kneeBack * (S === 'Left' ? 1.1 : 0.85) * s.still;
      turnWorld(up, side, -k * 0.5); turnWorld(leg, side, k);
    }
    // the reach: the long left arm comes up and forward, the hand open, the right trailing a little behind
    if (s.reach > 0.001) {
      const arm = rig.bones.get('LeftArm'), fore = rig.bones.get('LeftForeArm'), r = s.reach * s.reach * (3 - 2 * s.reach);
      if (arm) turnWorld(arm, side, -78 * r);
      if (fore) turnWorld(fore, side, -6 * r);
      const rArm = rig.bones.get('RightArm'); if (rArm) turnWorld(rArm, side, -28 * r);
    }
    // the fingers: long, mostly open; now and then they curl slowly and open again (observing), all of them, one hand
    this.curlIn -= dt; if (this.curlIn <= 0) { this.curlIn = this.between(5, 14); this.curlT = 0; this.curl = this.rnd() < 0.6 ? 1 : -1; }
    this.curlT += dt; const c = Math.sin(Math.PI * Math.min(1, this.curlT / 2.4)) * Math.max(s.still, s.pause) - s.reach * 0.6;
    if (Math.abs(c) > 0.001) for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 3; i++) { const b = `${this.curl > 0 ? 'Left' : 'Right'}Hand${f}${i}`; if (rig.has(b)) rig.add(b, 0, 0, (this.curl > 0 ? -1 : 1) * 22 * c); }
  }
}
