/**
 * A procedural full-body gait (walk to run) for the rigged characters.
 *
 * A walking person moves everything, not just the legs: the pelvis drops at each footfall and rises over the stance leg, shifts sideways over it and rolls; the pelvis and
 * the shoulders turn against each other, the arms swing opposite to the legs (more elbow bend as the arm comes forward), the trunk leans into the motion, the foot rolls
 * heel to toe, and the head stays level while all that happens underneath it.
 *
 * Phase runs 0..1 over a full stride (two steps): the left heel strikes at 0 and the right at 0.5. The stride is tied to the speed (no foot skating: while a foot is on
 * the ground it moves back, relative to the body, exactly as fast as the body moves forward) and the pelvis height is solved from the leg length, so the legs never overstretch
 * and the bob comes out of the geometry instead of being painted on. `weight` fades the whole gait to the standing pose, for starts and stops.
 *
 * Character frame: +z forward, her left = +x. The rig must be in its reset pose when this is called (the caller resets it). The pose is a function of (phase, speed, weight)
 * only, so it can be tested, and used both on its own (test scenarios) and as a layer over the idle animation (`layer: true`).
 */
import { Vector3, type Object3D } from 'three';
import type { RigBones } from './RigBones';
import { solveLeg } from './LegIK';

const DEG = Math.PI / 180, TAU = Math.PI * 2;
const SIDES = ['Left', 'Right'] as const; type Side = (typeof SIDES)[number]; const SG = { Left: 1, Right: -1 } as const;
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface GaitStyle {
  /** fraction of the stride one foot spends on the ground (walk ~0.62; a run has a flight phase, < 0.5) */ stance: number;
  /** peak height of the swinging foot (m) */ clearance: number;
  /** forward lean of the trunk (degrees, spread over the spine) */ lean: number;
  /** extra pelvis rise in the flight phase of a run (m) */ bob: number;
  /** pelvis yaw amplitude (degrees); the shoulders turn 1.5x as far the other way */ yaw: number;
  /** pelvis roll amplitude (degrees): the swing-side hip drops */ roll: number;
  /** small pitch rocking of the trunk at each footfall (degrees) */ pitch: number;
  /** arm swing scale and the relaxed hang (degrees below horizontal) and elbow bend (degrees) */ arm: number; armDrop: number; elbow: number;
  /** how much more the elbow bends as the arm swings forward */ elbowSwing: number; fingerCurl: number;
  /** share of the trunk's yaw / roll / lean the neck and head cancel (the head stays level and facing forward) */ headLevel: number;
  /** the feet track this much closer to the midline than a standing stance (0..0.4) */ narrow: number;
  /** heel-strike toe-up and toe-off heel-up angles of the foot (degrees) */ heel: number; toeOff: number;
}
/** a cautious, upright adult walk */
export const WALK: GaitStyle = { stance: 0.62, clearance: 0.055, lean: 3, bob: 0, yaw: 4, roll: 2.4, pitch: 0.7, arm: 1, armDrop: 80, elbow: 14, elbowSwing: 0.7, fingerCurl: 0.3, headLevel: 0.85, narrow: 0.12, heel: 12, toeOff: 26 };
export const RUN: GaitStyle = { stance: 0.38, clearance: 0.17, lean: 9, bob: 0.045, yaw: 6, roll: 3, pitch: 1.4, arm: 1.5, armDrop: 76, elbow: 82, elbowSwing: 0.3, fingerCurl: 0.75, headLevel: 0.75, narrow: 0.18, heel: 4, toeOff: 38 };
/** walk and run blended by speed (a jog sits in between) */
export function styleFor(speed: number, walk: GaitStyle = WALK, run: GaitStyle = RUN): GaitStyle {
  const k = smooth(1.7, 3.0, speed), o = {} as Record<string, number>; for (const key of Object.keys(walk) as Array<keyof GaitStyle>) o[key] = lerp(walk[key], run[key], k); return o as unknown as GaitStyle;
}
/** step length (heel strike to the other heel strike) in metres: shorter than a tall person's, as her legs are about 0.8 m */
export const stepLength = (speed: number): number => Math.min(0.8, 0.12 + 0.34 * speed);
/** advance the phase for `dt` seconds at `speed` (m/s) */
export const advancePhase = (phase: number, dt: number, speed: number): number => { const s = stepLength(Math.max(speed, 0.05)); return (phase + dt * speed / (2 * s)) % 1; };

export interface GaitCtx {
  rig: RigBones; root: Object3D;
  /** the ankle targets of a planted standing pose, character frame (bind pose, or the animator's footTarget plus its stance) */ foot: { Left: Vector3; Right: Vector3 };
  /** how far each upper arm droops in the bind pose (degrees) */ armBind: { Left: number; Right: number };
  /** the arms are held on a prop: no arm swing at all */ noArms?: boolean;
  /** knee bend plane per leg (character frame) when the bind legs are clearly bent */ kneeDir?: { Left: Vector3 | null; Right: Vector3 | null };
  /** toe-out of the planted foot in degrees (per side, mirrored) */ toeOut?: number;
  /** the caller already set the idle pose (arm hang, elbows, fingers): add only the gait's own motion on top, and leave the hips where they are */ layer?: boolean;
}
export interface GaitOptions { style?: GaitStyle; /** 1 = full gait, 0 = standing */ weight?: number; /** extra forward trunk lean on top of the style's (degrees) */ extraLean?: number }

const FING = ['Index', 'Middle', 'Ring', 'Pinky'] as const, CURL: Record<(typeof FING)[number], number[]> = { Index: [75, 85, 55], Middle: [80, 90, 58], Ring: [85, 92, 60], Pinky: [90, 95, 62] };

interface Foot { dz: number; lift: number; pitch: number }
/** where the foot is, relative to its standing place, at leg phase `p` (0 = heel strike) */
function track(p: number, st: GaitStyle, h: number, ball: number): Foot {
  const S = st.stance; let dz: number, lift: number, pitch: number;
  if (p < S) { const u = p / S; dz = h * (1 - 2 * u); pitch = -st.heel * (1 - smooth(0, 0.18, u)) + st.toeOff * smooth(0.72, 1, u); lift = 0; }
  else { const u = (p - S) / (1 - S); dz = -h + 2 * h * smooth(0, 1, u); pitch = st.toeOff * (1 - smooth(0, 0.4, u)) - st.heel * smooth(0.55, 1, u); lift = st.clearance * Math.sin(Math.PI * Math.pow(u, 0.8)); }
  lift += ball * Math.sin(Math.max(0, pitch) * DEG);   // the ball of the foot stays down while the heel rises: the ankle goes up
  return { dz, lift, pitch };
}

/** The sagittal / lateral numbers of the pose, for tests: the foot offsets and pelvis terms at a phase. */
export function gaitTerms(phase: number, speed: number, weight = 1, style: GaitStyle = styleFor(speed)): { left: Foot; right: Foot; step: number; h: number } {
  const step = stepLength(speed), h = style.stance * step * weight;
  return { left: track(phase % 1, style, h, 0.15), right: track((phase + 0.5) % 1, style, h, 0.15), step, h };
}

export function poseGait(c: GaitCtx, phase: number, speed: number, o: GaitOptions = {}): void {
  const rig = c.rig, root = c.root, st = o.style ?? styleFor(speed), w = clamp(o.weight ?? 1, 0, 1); const ph = ((phase % 1) + 1) % 1;
  const step = stepLength(speed), h = st.stance * step * w, v = speed, amp = (0.55 + 0.45 * Math.min(1, v / 1.4)) * w;
  const cY = Math.cos(TAU * ph), cR = Math.cos(TAU * (ph - 0.3)), c2 = Math.cos(2 * TAU * ph);
  const lean = (st.lean + (o.extraLean ?? 0)) * w;
  // ---- pelvis: sways over the stance leg, turns against the shoulders, rolls (the swing-side hip drops), pitches a little with each footfall
  const hips = rig.get('Hips'), hb = rig.bindPos.get('Hips')!;
  const sway = 0.022 * Math.min(1, 0.4 + v / 1.4) * w * cR;
  if (c.layer) hips.position.x += sway; else hips.position.set(hb.x + sway, hb.y, hb.z);
  rig.add('Hips', lean * 0.25 + st.pitch * 0.5 * c2 * w, -st.yaw * amp * cY, st.roll * amp * cR);
  // ---- trunk: the shoulders turn the other way (the spine takes the difference), counter-roll, lean forward, rock a little
  const sp = (x: number, y: number, z: number, k: readonly [number, number, number]): void => { rig.add('Spine', x * k[0], y * k[0], z * k[0]); rig.add('Spine1', x * k[1], y * k[1], z * k[1]); rig.add('Spine2', x * k[2], y * k[2], z * k[2]); };
  const spineYaw = st.yaw * 2.5 * amp * cY, spineRoll = -st.roll * 0.6 * amp * cR;
  sp(lean + st.pitch * c2 * w, spineYaw, spineRoll, [0.4, 0.3, 0.3] as const);
  // ---- head and neck cancel most of the trunk's turn, roll and lean, so the gaze stays level and forward
  const lv = st.headLevel; const headYaw = -(spineYaw - st.yaw * amp * cY) * lv, headRoll = -(st.roll * amp * cR + spineRoll) * lv, headPitch = -lean * 0.7 * lv;
  rig.add('Neck', headPitch * 0.4, headYaw * 0.5, headRoll * 0.5); rig.add('Head', headPitch * 0.6, headYaw * 0.5, headRoll * 0.5);
  // ---- arms: opposite to the legs; the elbow bends more as the arm comes forward; shoulders follow a little
  if (!c.noArms) for (const S of SIDES) {
    const sg = SG[S], opp = S === 'Left' ? -1 : 1, cs = Math.cos(TAU * (ph - 0.04));
    const fwd = opp * (6 + 12 * Math.min(v, 1.6)) * st.arm * w * cs;   // degrees, + = forward
    if (!c.layer) {
      rig.add(`${S}Shoulder`, 0, 0, -sg * 3); rig.add(`${S}Arm`, 0, 0, -sg * (lerp(80, st.armDrop, w) - c.armBind[S])); rig.add(`${S}Arm`, 0, -sg * 6, 0);
      for (const F of FING) for (let j = 1; j <= 3; j++) rig.add(`${S}Hand${F}${j}`, 0, 0, -sg * CURL[F][j - 1]! * st.fingerCurl * (0.8 + 0.1 * j));
      for (let j = 1; j <= 3; j++) rig.add(`${S}HandThumb${j}`, [8, 14, 10][j - 1]! * (0.4 + st.fingerCurl), 0, 0);
    }
    rig.add(`${S}Shoulder`, 0, -sg * fwd * 0.12, 0);
    rig.add(`${S}Arm`, -fwd, 0, 0);
    rig.add(`${S}ForeArm`, 0, -sg * ((c.layer ? 0 : lerp(10, st.elbow, w)) + st.elbowSwing * Math.max(0, fwd)), 0);
    rig.add(`${S}Hand`, -fwd * 0.12, 0, 0);
  }
  // ---- legs. First where the feet want to be ...
  rig.update();
  const L = {} as Record<Side, number>, ball = 0.15, tg = {} as Record<Side, Vector3>, ft = {} as Record<Side, Foot>;
  const cx = rig.bindPos.get('Hips')?.x ?? 0;
  for (const S of SIDES) {
    L[S] = (rig.bindPos.get(`${S}Leg`)?.length() ?? 0.4) + (rig.bindPos.get(`${S}Foot`)?.length() ?? 0.4);
    ft[S] = track(S === 'Left' ? ph : (ph + 0.5) % 1, st, h, ball);
    const base = c.foot[S]; tg[S] = new Vector3(cx + (base.x - cx) * (1 - st.narrow * w), base.y + ft[S].lift * w, base.z + ft[S].dz);
  }
  // ... then the pelvis height: as high as the standing pose allows, but low enough that neither leg is overstretched (this is the bob: down at the footfalls, up over the stance leg)
  let dy = 0; const flight = (1 - (ph % 1 < st.stance ? 1 : 0)) * (1 - (((ph + 0.5) % 1) < st.stance ? 1 : 0));
  for (const S of SIDES) {
    const hipW = root.worldToLocal(rig.worldPos(`${S}UpLeg`, new Vector3())), dx = tg[S].x - hipW.x, dz = tg[S].z - hipW.z;
    const d0 = Math.hypot(c.foot[S].x - hipW.x, c.foot[S].y - hipW.y, c.foot[S].z - hipW.z), reach = Math.max(0.975 * L[S], d0 + 0.002);   // (never less than the standing pose needs, so weight 0 leaves the pelvis alone)
    const avail = Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz)); dy = Math.min(dy, tg[S].y + avail - hipW.y);
  }
  hips.position.y += dy + st.bob * flight * w; rig.update();
  for (const S of SIDES) {
    const sg = SG[S], tw = root.localToWorld(tg[S].clone()); const kd = c.kneeDir?.[S]; const pole = (kd ? kd.clone() : new Vector3(sg * 0.15, 0, 1)).transformDirection(root.matrixWorld);
    const pitch = ft[S].pitch * w; solveLeg(rig, S, tw, pole, sg * (c.toeOut ?? 7), pitch);
    if (pitch > 0 && rig.has(`${S}ToeBase`)) rig.add(`${S}ToeBase`, -pitch * 0.9, 0, 0);   // the toes bend up as the heel leaves the ground
  }
  rig.update();
}
