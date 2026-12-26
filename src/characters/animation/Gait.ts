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
  /** half the width (m) of the track the feet land on: a stance wider than this is narrowed to it, a narrower one is left alone */ track: number;
  /** how far (m) the swinging foot moves in toward the midline at mid-swing: the legs pass closer to each other */ cross: number;
  /** how far (degrees) the hip turns the swinging thigh, knee and foot in toward the midline at mid-swing (they all share it, so the knee stays over the foot) */ hipIn: number;
  /** lateral weight shift of the pelvis over the stance leg (m) */ sway: number;
  /** heel-strike toe-up and toe-off heel-up angles of the foot (degrees; negative heel = the toes land first, a forefoot run) */ heel: number; toeOff: number;
  /** 0..1 how much she limps: the bad leg takes a shorter stance and a slower, lower swing that drags the toes and arcs outward, the hip hikes to clear it, the trunk lurches over it and the head tilts; the sound leg's steps come out longer. Fades out as the speed rises into a run */ limp: number;
  /** which leg is the bad one: +1 left, -1 right */ limpSide: number;
  /** degrees the upper arm drives across the body as it comes forward (the hurried arm carriage of a run) */ armAcross: number;
  /** how far (0..0.4, as a share of the half stride) the foot track sits behind the pelvis: a runner lands under the body and pushes off far behind it */ back: number;
  /** slow wandering of the step rhythm, +-fraction of the tempo (the animator applies it to the phase rate): an uneven, stalking pace */ tempo: number;
  /** the body's size against an ordinary adult's legs (1): a 2.65 m figure with 1.37 m legs steps 1.6 times as far at the same Froude speed, so its stride and rhythm scale with it */ stride?: number;
}
/** a cautious, upright adult walk */
export const WALK: GaitStyle = { stance: 0.62, clearance: 0.055, lean: 3, bob: 0, yaw: 5, roll: 2.6, pitch: 0.7, arm: 1, armDrop: 80, elbow: 14, elbowSwing: 0.7, fingerCurl: 0.3, headLevel: 0.85, narrow: 0.12, track: 0.07, cross: 0.022, hipIn: 3.5, sway: 0.024, heel: 12, toeOff: 26, limp: 0, limpSide: 1, armAcross: 0, back: 0, tempo: 0 };
/** a frightened woman's run: short flight phase, forefoot landing under the body, a high heel kick, elbows at ~90 degrees with the arms driving across the chest, the trunk leaning into it and turning against the hips */
export const RUN: GaitStyle = { stance: 0.33, clearance: 0.27, lean: 11, bob: 0.04, yaw: 8, roll: 3.2, pitch: 1.6, arm: 1.5, armDrop: 76, elbow: 90, elbowSwing: 0.2, fingerCurl: 0.6, headLevel: 0.7, narrow: 0.18, track: 0.17, cross: 0, hipIn: 0, sway: 0.022, heel: -6, toeOff: 46, limp: 0, limpSide: 1, armAcross: 14, back: 0.25, tempo: 0 };
/** walk and run blended by speed (a jog sits in between) */
export function styleFor(speed: number, walk: GaitStyle = WALK, run: GaitStyle = RUN): GaitStyle {
  const k = smooth(1.7, 3.0, speed), o = {} as Record<string, number>; for (const key of Object.keys(walk) as Array<keyof GaitStyle>) o[key] = lerp(walk[key] ?? 1, run[key] ?? walk[key] ?? 1, k);
  o.stance! -= 0.03 * k * clamp(speed - 3.4, 0, 2);   // faster still: a longer flight phase, so the legs do not have to reach further behind the pelvis
  return o as unknown as GaitStyle;
}
/**
 * Step length (heel strike to the other heel strike) in metres: short for a walk (her legs are about 0.8 m), 0.8 m at 2 m/s, then growing more slowly as the flight phase of a run
 * takes over (1.0 m at 3 m/s, 1.2 m at 4 m/s: a cadence of about 175-195 steps a minute, as a real run, instead of a shuffle of 5 steps a second).
 */
export const stepLength = (speed: number, stride = 1): number => { const v = speed / stride; return stride * (v < 2 ? 0.12 + 0.34 * v : Math.min(1.45, 0.8 + 0.22 * (v - 2))); };
/** advance the phase for `dt` seconds at `speed` (m/s) */
export const advancePhase = (phase: number, dt: number, speed: number, stride = 1): number => { const s = stepLength(Math.max(speed, 0.05), stride); return (phase + dt * speed / (2 * s)) % 1; };

export interface GaitCtx {
  rig: RigBones; root: Object3D;
  /** the ankle targets of a planted standing pose, character frame (bind pose, or the animator's footTarget plus its stance) */ foot: { Left: Vector3; Right: Vector3 };
  /** how far each upper arm droops in the bind pose (degrees) */ armBind: { Left: number; Right: number };
  /** the arms are held on a prop: no arm swing at all */ noArms?: boolean;
  /** receives each arm's swing this frame, degrees, + forward (for a character whose arms are solved by IK and so take no swing from here) */ swingOut?: { Left: number; Right: number };
  /** toe-out of the planted foot in degrees (per side, mirrored); 0 = the toes point exactly where she faces */ toeOut?: number;
  /** the caller already set the idle pose (arm hang, elbows, fingers): add only the gait's own motion on top, and leave the hips where they are */ layer?: boolean;
  /** with `layer`: the idle elbow bend already applied (degrees); the gait tops it up to its own (a run bends the elbows far more than a relaxed arm hangs) */ elbowBase?: number;
}
export interface GaitOptions { style?: GaitStyle; /** 1 = full gait, 0 = standing */ weight?: number; /** extra forward trunk lean on top of the style's (degrees) */ extraLean?: number }

const FING = ['Index', 'Middle', 'Ring', 'Pinky'] as const, CURL: Record<(typeof FING)[number], number[]> = { Index: [75, 85, 55], Middle: [80, 90, 58], Ring: [85, 92, 60], Pinky: [90, 95, 62] };

interface Foot { dz: number; lift: number; pitch: number; /** 0..1, a smooth bump over the swing (0 on the ground and at both ends): the inward path of the swinging foot */ sw: number; /** 0..1, a smooth window over the stance (1 in mid-stance, 0 in the swing): how much of her weight this foot carries */ sup: number }
/**
 * Where the foot is, relative to its standing place, at leg phase `p` (0 = heel strike). `S` is this leg's own stance share of the stride and `h` its half stride on the ground (S x step: with both
 * in step a foot moves back exactly as fast as the body moves forward, whatever the legs' timing). `drag` (0..1) is the limp of this leg: a lower swing with the toes pointing down and dragging.
 */
function track(p: number, st: GaitStyle, h: number, ball: number, S = st.stance, drag = 0, back = st.back): Foot {
  let dz: number, lift: number, pitch: number, sw = 0, sup = 0;
  if (p < S) { const u = p / S; dz = h * (1 - 2 * u); pitch = -st.heel * (1 - smooth(0, 0.18, u)) + st.toeOff * smooth(0.72, 1, u); lift = 0; sup = smooth(0, 0.14, u) * (1 - smooth(0.78, 1, u)); }
  else { const u = (p - S) / (1 - S); dz = -h + 2 * h * smooth(0, 1, u); pitch = st.toeOff * (1 - smooth(0, 0.4, u)) - st.heel * smooth(0.55, 1, u) + 24 * drag * Math.sin(Math.PI * u); lift = st.clearance * (1 - 0.6 * drag) * Math.sin(Math.PI * Math.pow(u, 0.8)) * smooth(0, 0.25, u); sw = Math.pow(Math.sin(Math.PI * u), 2); }
  dz -= back * h;                                      // a runner lands under the body and pushes off far behind it: the whole track sits behind the pelvis
  lift += ball * Math.sin(Math.max(0, pitch) * DEG);   // the ball of the foot stays down while the heel rises: the ankle goes up
  return { dz, lift, pitch, sw, sup };
}

/**
 * The limp as numbers (0 = even): `k` how strong it is now (it fades with the gait weight and out as the speed rises into a run), `bs` which leg (+1 left), the stance share of each leg (the bad leg is
 * short on the ground and long in the air, the sound one slightly long) and `offset`, the point of the stride at which the RIGHT heel strikes (0.5 = even steps; a limp makes the step onto the sound leg come early).
 */
export function legTiming(st: GaitStyle, w: number, speed = 1): { k: number; bs: 1 | -1; stance: { Left: number; Right: number }; offset: number } {
  const k = clamp(st.limp, 0, 1) * w * (1 - 0.7 * smooth(1.7, 3.0, speed)), bs = st.limpSide >= 0 ? 1 : -1, bad = st.stance - 0.09 * k, good = st.stance + 0.03 * k;
  return { k, bs, stance: { Left: bs > 0 ? bad : good, Right: bs > 0 ? good : bad }, offset: 0.5 - bs * 0.03 * k };
}

/** The sagittal / lateral numbers of the pose, for tests: the foot offsets and pelvis terms at a phase. */
export function gaitTerms(phase: number, speed: number, weight = 1, style: GaitStyle = styleFor(speed)): { left: Foot; right: Foot; step: number; h: number } {
  const step = stepLength(speed, style.stride ?? 1), lt = legTiming(style, weight, speed), h = style.stance * step * weight, ph = ((phase % 1) + 1) % 1, pr = (((ph - lt.offset) % 1) + 1) % 1;
  return { left: track(ph, style, lt.stance.Left * step * weight, 0.15, lt.stance.Left, lt.bs > 0 ? lt.k : 0), right: track(pr, style, lt.stance.Right * step * weight, 0.15, lt.stance.Right, lt.bs < 0 ? lt.k : 0), step, h };
}

export function poseGait(c: GaitCtx, phase: number, speed: number, o: GaitOptions = {}): void {
  const rig = c.rig, root = c.root, st = o.style ?? styleFor(speed), w = clamp(o.weight ?? 1, 0, 1); const ph = ((phase % 1) + 1) % 1;
  const step = stepLength(speed, st.stride ?? 1), v = speed, amp = (0.55 + 0.45 * Math.min(1, v / 1.4)) * w;
  const cY = Math.cos(TAU * ph), cR = Math.cos(TAU * (ph - 0.3)), c2 = Math.cos(2 * TAU * ph);
  const lean = (st.lean + (o.extraLean ?? 0)) * w;
  // ---- where each foot is in its own stride. Even steps: the right foot is half a stride behind the left. A limp gives the legs their own stance shares and the sound-side step comes early
  const lt = legTiming(st, w, v), kL = lt.k, bs = lt.bs, badS: Side = bs > 0 ? 'Left' : 'Right', ball = 0.15;
  const lp = { Left: ph, Right: (((ph - lt.offset) % 1) + 1) % 1 }, ft = {} as Record<Side, Foot>;
  for (const S of SIDES) ft[S] = track(lp[S], st, lt.stance[S] * step * w, ball, lt.stance[S], S === badS ? kL : 0);
  const sB = ft[badS].sup - 0.45;   // > 0 while she bears weight on the bad leg, < 0 while it swings (about zero on average)
  // ---- pelvis: sways over the stance leg, turns against the shoulders, rolls (the swing-side hip drops), pitches a little with each footfall
  const hips = rig.get('Hips'), hb = rig.bindPos.get('Hips')!;
  const sway = st.sway * Math.min(1, 0.4 + v / 1.4) * w * cR + bs * kL * 0.035 * sB;   // (a limp: she shifts over the bad leg while it carries her)
  if (c.layer) hips.position.x += sway; else hips.position.set(hb.x + sway, hb.y, hb.z);
  rig.add('Hips', lean * 0.25 + st.pitch * 0.5 * c2 * w, -st.yaw * amp * cY, st.roll * amp * cR - bs * kL * 6 * sB);   // (a limp: the bad hip drops as it takes the weight and hikes to clear the foot)
  // ---- trunk: the shoulders turn the other way (the spine takes the difference), counter-roll, lean forward, rock a little
  const sp = (x: number, y: number, z: number, k: readonly [number, number, number]): void => { rig.add('Spine', x * k[0], y * k[0], z * k[0]); rig.add('Spine1', x * k[1], y * k[1], z * k[1]); rig.add('Spine2', x * k[2], y * k[2], z * k[2]); };
  const spineYaw = st.yaw * 2.5 * amp * cY, spineRoll = -st.roll * 0.6 * amp * cR;
  sp(lean + st.pitch * c2 * w + kL * 3.2 * sB, spineYaw, spineRoll - bs * kL * (9 * sB + 2.5), [0.4, 0.3, 0.3] as const);   // (a limp: the trunk lurches over the bad leg and drops forward with it)
  // ---- head and neck cancel most of the trunk's turn, roll and lean, so the gaze stays level and forward (a limp lets the head loll toward the bad side)
  const lv = st.headLevel; const headYaw = -(spineYaw - st.yaw * amp * cY) * lv, headRoll = -(st.roll * amp * cR + spineRoll) * lv, headPitch = -lean * 0.7 * lv;
  rig.add('Neck', headPitch * 0.4, headYaw * 0.5, headRoll * 0.5); rig.add('Head', headPitch * 0.6 + kL * 2.5, headYaw * 0.5, headRoll * 0.5 - bs * kL * (4.5 + 2.5 * sB));
  // ---- arms: opposite to the legs; the elbow bends more as the arm comes forward; shoulders follow a little. A limp holds the bad side's arm in and lets the other swing wider
  for (const S of SIDES) {
    const sg = SG[S], opp = S === 'Left' ? -1 : 1, cs = Math.cos(TAU * (ph - 0.04)), gk = S === badS ? 1 - 0.55 * kL : 1 + 0.2 * kL;
    const fwd = opp * (6 + 12 * Math.min(v, 1.6)) * st.arm * w * cs * gk;   // degrees, + = forward
    if (c.swingOut) c.swingOut[S] = fwd;
    if (c.noArms) continue;
    if (!c.layer) {
      rig.add(`${S}Shoulder`, 0, 0, -sg * 3); rig.add(`${S}Arm`, 0, 0, -sg * (lerp(80, st.armDrop, w) - c.armBind[S])); rig.add(`${S}Arm`, 0, -sg * 6, 0);
      for (const F of FING) for (let j = 1; j <= 3; j++) rig.add(`${S}Hand${F}${j}`, 0, 0, -sg * CURL[F][j - 1]! * st.fingerCurl * (0.8 + 0.1 * j));
      for (let j = 1; j <= 3; j++) rig.add(`${S}HandThumb${j}`, [8, 14, 10][j - 1]! * (0.4 + st.fingerCurl), 0, 0);
    }
    rig.add(`${S}Shoulder`, 0, -sg * fwd * 0.12, 0);
    rig.add(`${S}Arm`, -fwd, 0, 0);
    if (st.armAcross > 0) rig.add(`${S}Arm`, 0, 0, -sg * st.armAcross * w * Math.max(0, fwd) / 40);   // the forward arm drives in across the chest
    const idleE = c.layer ? (c.elbowBase ?? 0) : 0, topUp = c.layer ? Math.max(0, lerp(idleE, st.elbow, w) - idleE) : lerp(10, st.elbow, w);   // a layered gait only adds what the idle arm lacks
    rig.add(`${S}ForeArm`, 0, -sg * (topUp + st.elbowSwing * Math.max(0, fwd) + (S === badS ? 24 * kL : 0)), 0);
    rig.add(`${S}Hand`, -fwd * 0.12, 0, 0);
  }
  // ---- legs. First where the feet want to be ...
  rig.update();
  const L = {} as Record<Side, number>, tg = {} as Record<Side, Vector3>;
  const cx = rig.bindPos.get('Hips')?.x ?? 0;
  for (const S of SIDES) {
    L[S] = (rig.bindPos.get(`${S}Leg`)?.length() ?? 0.4) + (rig.bindPos.get(`${S}Foot`)?.length() ?? 0.4);
    // a narrower track (the feet land closer to the midline than a standing stance), and the swinging foot moves further in at mid-swing, so the legs pass slightly closer to each other (the bad leg's foot arcs OUT instead)
    const cross = st.cross - (S === badS ? 0.075 * kL : 0);
    const base = c.foot[S], sgn = Math.sign(base.x - cx) || SG[S], half0 = Math.abs(base.x - cx), half = Math.min(half0 * (1 - st.narrow * w), lerp(half0, st.track, w));
    tg[S] = new Vector3(cx + sgn * (half - cross * w * ft[S].sw), base.y + ft[S].lift * w, base.z + ft[S].dz);
  }
  // ... then the pelvis height: as high as the standing pose allows, but low enough that neither leg is overstretched (this is the bob: down at the footfalls, up over the stance leg)
  let dy = 0; const air = (p: number, S: number): number => { if (p < S) return 0; const u = (p - S) / (1 - S); return smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)); };
  const flight = clamp(air(lp.Left, lt.stance.Left) * air(lp.Right, lt.stance.Right) * 1.6, 0, 1);   // both feet off the ground: the pelvis rises (smoothly, no pop)
  for (const S of SIDES) {
    const hipW = root.worldToLocal(rig.worldPos(`${S}UpLeg`, new Vector3())), dx = tg[S].x - hipW.x, dz = tg[S].z - hipW.z;
    const d0 = Math.hypot(c.foot[S].x - hipW.x, c.foot[S].y - hipW.y, c.foot[S].z - hipW.z), reach = Math.max(0.975 * L[S], d0 + 0.002);   // (never less than the standing pose needs, so weight 0 leaves the pelvis alone)
    const avail = Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz)); dy = Math.min(dy, tg[S].y + avail - hipW.y);
  }
  hips.position.y += dy + st.bob * flight * w; rig.update();
  for (const S of SIDES) {
    const sg = SG[S], tw = root.localToWorld(tg[S].clone());
    // the hip turns the swinging thigh a little toward the midline; knee, shin and foot share that angle (the knee stays over the foot, it never collapses inward), and it is 0 on the ground: a planted foot points straight ahead
    const dragK = S === badS ? kL : 0, hipIn = st.hipIn * (1 - dragK) - 3 * dragK;
    const yaw = -sg * hipIn * w * ft[S].sw * DEG, pole = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).transformDirection(root.matrixWorld);
    const pitch = ft[S].pitch * w; solveLeg(rig, S, tw, pole, sg * (c.toeOut ?? 0) + yaw / DEG, pitch);
    if (pitch > 0 && rig.has(`${S}ToeBase`)) rig.add(`${S}ToeBase`, -pitch * 0.9, 0, 0);   // the toes bend up as the heel leaves the ground
  }
  rig.update();
}
