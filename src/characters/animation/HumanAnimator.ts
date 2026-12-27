/**
 * Procedural animation of a rigged human character: no clips, every pose is computed each frame from a few meaningful parameters, so the same
 * code drives a calm sighting, a trembling distressed woman, or a tense hunter just by changing the style. Layers, in order:
 *   base stance (relaxed arms, hands, spine) -> weight shift & pelvis -> breathing -> sobbing/trembling -> micro movement -> head look
 *   -> leg IK (feet stay planted while the pelvis moves) -> hair springs.
 * When `speed` > 0 the whole-body gait (Gait.ts) is laid over the idle pose: stepping legs, arm swing against them, pelvis and shoulder counter-rotation, lean, level head.
 * It only touches bones; it knows nothing about AI, rendering or the scene (the encounter logic sets `style`, `gaze`, and the planted feet).
 */
import { Quaternion, Vector3 } from 'three';
import { clamp, damp, Noise, smoothstep } from './Noise';
import { RigBones } from './RigBones';
import { solveLeg, solveTwoBone } from './LegIK';
import { advancePhase, gaitTerms, legTiming, poseGait, RUN, styleFor, WALK, type GaitStyle } from './Gait';
import { SpringChain, type Collider } from './SecondaryMotion';
import { FootPlanter, type FootPlace } from './FootPlanter';
import { Inertializer } from './Inertializer';
import type { ClipLayer } from './ClipLayer';

export interface Style {
  /** breaths per second (resting adult ~0.22; frightened ~0.5) */
  breathHz: number; /** 1 = quiet resting breathing */ breathDepth: number;
  /** body sway / weight shifting amount (0 = statue, 1 = relaxed person, 1.5 = restless) */ sway: number;
  /** 0 loose .. 1 tense: raised shoulders, stiffer elbows, clenched hands */ tension: number;
  /** 0..1 rounded shoulders and forward head (sadness, fear, exhaustion) */ slump: number;
  /** degrees the head is tilted down */ headDown: number;
  /** 0..1 fine trembling of hands, arms and head */ tremble: number;
  /** 0..1 rhythmic sobbing heaves of shoulders and chest */ sob: number;
  /** 0 open hand .. 1 fist (relaxed ~0.25) */ fingerCurl: number;
  /** angle of the upper arm below horizontal, degrees (90 = hanging straight down, ~80 relaxed); independent of how far each model's bind pose already droops */ armDrop: number;
  /** degrees of elbow bend */ elbow: number;
  /** feet apart offset in metres (+ wider) */ stance: number;
  /** both hands hold a prop that rides the spine (the chainsaw): arms, hands and fingers keep their bind pose and move with the torso, so the grip never slips */ grip?: boolean;
  /** both hands are pressed to the face (the crying state): the arms are solved by IK to points that ride the head, so the hands stay on her face however she sobs, bows or turns; the idle arm, hand and finger layers are off */ face?: boolean;
  /** toe-out of the planted feet in degrees (default 0: the toes and knees point straight ahead) */ toeOut?: number;
  /** how far down the head already points in the bind pose, degrees: looking at a target is measured from there */ headBind?: number;
  /** this character's own walk: overrides of the gait style (lean, arm swing, ...) */ gait?: Partial<GaitStyle>;
  /** and its own run (the walk's overrides do not carry into the run: a small, slow foot lift would cancel its heel kick) */ runGait?: Partial<GaitStyle>;
}

export const CALM: Style = { breathHz: 0.22, breathDepth: 1, sway: 1, tension: 0.1, slump: 0.1, headDown: 2, tremble: 0, sob: 0, fingerCurl: 0.28, armDrop: 80, elbow: 14, stance: 0 };
/** Stage 2, the crying woman: shaky, rounded, arms drawn in, short fast breaths. */
export const DISTRESSED: Style = { breathHz: 0.38, breathDepth: 1.3, sway: 0.6, tension: 0.55, slump: 0.75, headDown: 14, tremble: 0.7, sob: 0.8, fingerCurl: 0.45, armDrop: 72, elbow: 28, stance: -0.02 };
/** Stage 3, hunter: tense, head low, hands ready, barely swaying, heavy slow breathing. */
export const HUNTER: Style = { breathHz: 0.30, breathDepth: 1.6, sway: 0.35, tension: 0.85, slump: 0.2, headDown: 9, tremble: 0.12, sob: 0, fingerCurl: 0.7, armDrop: 64, elbow: 38, stance: 0.04, gait: { lean: 6, arm: 0.6, yaw: 3, roll: 2, clearance: 0.05, narrow: 0.1, track: 0.125, cross: 0.008, hipIn: 1.3, sway: 0.018, limp: 0.75, limpSide: 1 },
  runGait: { lean: 17, arm: 1.9, armAcross: 20, yaw: 11, headLevel: 0.9, limp: 0.75, limpSide: 1 } };   // she runs at you bent right over, arms pumping wide, still favouring the leg

/** The chainsaw state: hunched over the saw in a wide stance, hands locked on the handles. Only the torso breathes, the pelvis rocks and the head follows the target. */
/** crying: hands over the face, head bowed, quick shuddering breaths and sob heaves; the bind pose is already bowed */
export const CRYING: Style = { breathHz: 0.42, breathDepth: 1.5, sway: 0.25, tension: 0.35, slump: 0.25, headDown: 0, tremble: 0.45, sob: 1, fingerCurl: 0, armDrop: 0, elbow: 0, stance: 0, face: true, toeOut: 0 };
/**
 * The crying woman before she covers her face: the same shaky, rounded woman, standing or walking with her arms down. Only for a mesh whose bind pose has the hands on the face (the crying GLB):
 * its head is already bowed ~24 degrees in the bind pose, so the head is lifted back by most of that, and the arms come down by IK to the sides (see `armIK`).
 */
export const WEEPER: Style = { breathHz: 0.36, breathDepth: 1.3, sway: 0.6, tension: 0.5, slump: 0.6, headDown: -12, tremble: 0.7, sob: 0.7, fingerCurl: 0, armDrop: 74, elbow: 22, stance: -0.02, toeOut: 0 };
export const CHAINSAW: Style = { breathHz: 0.34, breathDepth: 1.7, sway: 0.4, tension: 0.9, slump: 0, headDown: 0, tremble: 0, sob: 0, fingerCurl: 0, armDrop: 0, elbow: 0, stance: 0, grip: true, toeOut: 0, headBind: 20, gait: { lean: 4, yaw: 2.5, roll: 1.6, narrow: 0.04, clearance: 0.045, track: 0.15, cross: 0.004, hipIn: 0.7, sway: 0.016, limp: 0.6, limpSide: -1 },
  runGait: { lean: 13, clearance: 0.17, yaw: 6, roll: 2.4, headLevel: 0.9, limp: 0.6, limpSide: -1 } };   // a heavy, lumbering run behind the saw

/**
 * The Hollow (docs/PREPRODUCTION/HOLLOW_CONCEPT.md section 5; tools/characters/hollow.mjs): no breath and no sway, the trunk carried without the
 * counter-rotation of a person's walk, the head level and locked (it keeps its target while the body moves under it), an uneven, testing pace (each step
 * up to a third quicker or slower than the last), the left stride the longer (the right leg is the "bad" one of the limp model), long arms hanging nearly
 * dead. His legs are 1.37 m, so his stride is scaled 1.6 times (Gait `stride`). The poses that are his alone (the head off its neck, elbows and knees bent
 * the wrong way, the reach) are HollowPose.ts.
 */
export const HOLLOW: Style = { breathHz: 0.04, breathDepth: 0.05, sway: 0.06, tension: 0.3, slump: 0.18, headDown: 4, tremble: 0, sob: 0, fingerCurl: 0.14, armDrop: 81, elbow: 3, stance: 0.035, toeOut: 3,   // arms hung a little off the body and the feet apart, so each limb reads on its own (a starved body has a gap between the thighs)
  gait: { stride: 1.6, lean: 4, yaw: 0.2, roll: 0.5, pitch: 0.15, arm: 0.1, armDrop: 82, elbow: 4, elbowSwing: 0.1, headLevel: 1, tempo: 0.33, limp: 0.32, limpSide: -1, clearance: 0.07, sway: 0.004, narrow: 0.12, cross: 0.02, hipIn: 1, heel: 6, toeOff: 18 },
  runGait: { stride: 1.6, lean: 30, yaw: 0.4, roll: 1, pitch: 0.6, arm: 0.22, armDrop: 72, elbow: 8, elbowSwing: 0.1, armAcross: 0, headLevel: 1, tempo: 0.2, limp: 0.28, limpSide: -1, clearance: 0.2, heel: 2, toeOff: 34 } };
/** observing: completely still (section 5, "Observing") */
export const HOLLOW_STILL: Style = { ...HOLLOW, sway: 0, breathDepth: 0, tension: 0.25, headDown: 2 };

/** the numeric style values that ease in blendTo */
const BLEND = ['breathHz', 'breathDepth', 'sway', 'tension', 'slump', 'headDown', 'tremble', 'sob', 'fingerCurl', 'armDrop', 'elbow', 'stance'] as const;
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
/** crouching and leaning (see crouchAndLean): pelvis drop (m), pelvis and trunk forward bend (degrees), wider stance per foot (m) and toe-out (degrees); trunk side bend (degrees) and pelvis shift (m) at a full lean */
export const CROUCH = { drop: 0.36, hips: 14, trunk: 22, stance: 0.04, toeOut: 8, lean: 24, leanShift: 0.05 };
/**
 * A crouch as numbers (player/locomotion/Crouch.ts makes it; its springs already ease it): pelvis drop and how far back (m), pelvis and trunk forward bend
 * (degrees), how much of that the neck and head give back (degrees), the rear foot back (m) and up on its toes (degrees), wider stance (m), toe-out (degrees), and
 * 0..1 how crouched.
 */
export interface CrouchPose { drop: number; back: number; hips: number; trunk: number; head: number; stagger: number; rearHeel: number; stance: number; toeOut: number; k: number }
/**
 * A crouched walk (the "duck walk" of TLOU2 and the RE remakes, and of people creeping, filmed): the swinging foot kept low, longer on each foot, the toes put
 * down first and softly, the feet on a wider track, and more of the stepping taken in the hips (more pelvis turn and drop, and the shoulders against them).
 */
const CROUCH_GAIT: Partial<GaitStyle> = { clearance: 0.035, stance: 0.68, heel: 4, toeOff: 16, roll: 3.6, sway: 0.038, narrow: 0, track: 0.12, headLevel: 0.95, back: 0.04 };
function crouchGait(gs: GaitStyle, k: number): GaitStyle {
  if (k <= 0.001) return gs;
  for (const key of Object.keys(CROUCH_GAIT) as Array<keyof GaitStyle>) gs[key] = (gs[key] ?? 1) + (CROUCH_GAIT[key]! - (gs[key] ?? 1)) * k;
  gs.yaw *= 1 + 0.35 * k; gs.pitch *= 1 + 0.5 * k; gs.lean *= 1 - 0.6 * k; gs.bob *= 1 - k;   // (the trunk's bend is the posture's, not the gait's)
  return gs;
}
/** flexion (degrees at full fist) of the three joints of a finger, more for the outer fingers */
const CURL: Record<(typeof FINGERS)[number], [number, number, number, number]> = { Index: [75, 85, 55, 1.0], Middle: [80, 90, 58, 1.1], Ring: [85, 92, 60, 1.2], Pinky: [90, 95, 62, 1.3] };

function mulberry(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class HumanAnimator {
  readonly rig: RigBones;
  private _style: Style = { ...CALM };
  get style(): Style { return this._style; }
  /** Set a style at once (no blend). */
  set style(s: Style) { this._style = s; this.goal = null; this.faceW = this.armIK && s.face ? 1 : 0; this.faceGoal = this.faceW; }
  /** The style the live one is easing toward (see blendTo), and how long that takes. */
  private goal: Style | null = null; private blendSec = 1;
  /** How far the hands have come up to the face (0 = down at her sides, 1 = on her face). Moves toward `faceGoal` at 1 / blend time. */
  faceW = 0; private faceGoal = 0;
  /** true for a mesh whose bind pose has the wrists at the head (the crying GLB): its arms are always solved by IK, to the sides or to the face, never from the idle arm layer (which turns bind-relative angles, folded elbows and all) */
  armIK = false;
  /** per arm: upper arm and forearm length, and the gait's arm swing this frame in degrees (+ forward) */
  private readonly armLen = { Left: [0.3, 0.3] as [number, number], Right: [0.3, 0.3] as [number, number] }; private readonly swing = { Left: 0, Right: 0 };
  private elbowSwing = 0.7; private gaitElbow = 0;
  /** A last layer over the finished body, before the hair follows it (the hunt's chainsaw handling). Bones start from the bind pose every frame, so it only ever adds. */
  overlay: ((rig: RigBones, dt: number) => void) | null = null;
  /** authored clips blended over the procedural body (ClipLayer), after the legs and trunk and before the arms, the torch and the hair */
  clips: ClipLayer | null = null;
  /** Called as a foot strikes while she walks or runs (her footstep sounds are in time with her feet). */
  onFootfall: ((foot: 'Left' | 'Right', speed: number) => void) | null = null;
  /** Where she is looking, in world space (null = straight ahead, drifting a little). */
  gaze: Vector3 | null = null; gazeWeight = 1;
  time = 0;
  /** Speed over the ground in m/s, set by whatever moves the character (the animator does not move the root). 0 = standing: the idle layers only. */
  speed = 0;
  private stepRate = 1; private stepSeed = 977;
  /** how far forward this arm is in the gait's swing this frame (degrees, + forward) */
  armSwing(side: 'Left' | 'Right'): number { return this.swing[side]; }
  /** walking backwards: the same stride run the other way (`speed` stays positive) */
  backwards = false;
  /**
   * Standing feet that stay put in the world while the body turns over them and step when left behind (the one you play: player/PlayerBody). Null: the standing
   * feet are solved in the character's own frame, as for everyone else.
   */
  planter: FootPlanter | null = null;
  /**
   * The height of the ground at (x, z), world (the one you play): each foot is put on the ground under it, not on the plane she stands on, and the pelvis drops to
   * let the lower foot reach (a curb, a slope, a step). Null: the feet stay on the plane of the root, as for everyone else.
   */
  ground: ((x: number, z: number) => number) | null = null;
  /** 0 standing .. 1 crouched (the one you play; eased here): the pelvis down, the trunk bent over the knees, the head kept level, a wider stance */
  crouch = 0;
  /** the one you play: the crouch's posture (player/locomotion/Crouch.ts), in place of `crouch` */
  posture: CrouchPose | null = null;
  /** -1 leaning out to her right .. +1 to her left, to look round a corner (eased here): the trunk bends sideways over a pelvis that shifts the other way */
  lean = 0;
  private crouchK = 0; private leanK = 0;
  private readonly pelvis = { x: 0, v: 0, rootY: NaN }; private readonly onGround = { Left: 0, Right: 0 };
  private readonly _fq = new Quaternion(); private readonly _q2 = new Quaternion(); private readonly _kp = new Vector3(); private readonly _hp = new Vector3();
  /** blends out of a sudden change of pose source in the legs, pelvis and spine (call `inertialize`) */
  private inertia: Inertializer | null = null;
  private planted = false; private readonly lastFoot: Record<'Left' | 'Right', FootPlace> = { Left: { x: 0, y: 0, z: 0, yaw: 0 }, Right: { x: 0, y: 0, z: 0, yaw: 0 } }; private readonly lock = { Left: { on: false, x: 0, y: 0, z: 0, yaw: 0 }, Right: { on: false, x: 0, y: 0, z: 0, yaw: 0 } }; private spin = 0; private lastYaw = 0; private spinGate = 0;
  private readonly want: Record<'Left' | 'Right', FootPlace> = { Left: { x: 0, y: 0, z: 0, yaw: 0 }, Right: { x: 0, y: 0, z: 0, yaw: 0 } };
  /** The legs, pelvis and spine are about to change source at once (a start, a stop, a turn on the spot, a change of facing mode): carry the old pose's motion over and decay it out over `seconds`. */
  inertialize(seconds = 0.3): void { (this.inertia ??= new Inertializer(this.rig)).trigger(seconds); }
  private gaitW = 0; private gaitV = 0; private gaitPhase = 0;
  /** Ankle targets, in the character's own frame (planted feet); the frame moves with the character root. */
  readonly footTarget = { Left: new Vector3(), Right: new Vector3() };
  readonly toeOutDeg = 0;
  /** per leg: the direction (character frame) the knee bends in the bind pose, when the bind leg is clearly bent; the planted-foot IK keeps that plane so the idle pose is the mesh's own */
  private readonly n: Record<string, Noise> = {};
  private readonly rnd: () => number;
  private shift = { cur: 0, vel: { v: 0 }, target: 0, next: 3 };
  private breathPhase = 0; private breathTarget = 0; private breathNow = 0;
  private look = { yaw: 0, pitch: 0, vy: { v: 0 }, vp: { v: 0 } };
  private readonly hair: SpringChain[] = [];
  private readonly _v = new Vector3();
  private readonly _w = new Vector3();
  private hasHairChains = false;
  /** how far each upper arm already droops below horizontal in this model's bind pose (degrees) */
  private readonly armBind = { Left: 0, Right: 0 };
  /** per hand, measured once in the bind pose: where the wrist sits in the head's frame, how the hand is turned against the head, and which way the elbow points (character frame) */
  private readonly faceHand = { Left: { pos: new Vector3(), rel: new Quaternion(), pole: new Vector3() }, Right: { pos: new Vector3(), rel: new Quaternion(), pole: new Vector3() } };

  constructor(root: import('three').Object3D, seed = 1) {
    this.rig = new RigBones(root); this.rnd = mulberry(seed * 9973 + 17);
    for (const k of ['head', 'headp', 'neck', 'sp', 'sp2', 'hip', 'sh', 'arm', 'tr1', 'tr2', 'tr3', 'tr4', 'fing', 'yaw']) this.n[k] = new Noise(seed * 31 + k.length * 7 + k.charCodeAt(0), 0.22);
    // plant the feet where the bind pose has them
    this.rig.update();
    for (const s of ['Left', 'Right'] as const) { const p = this.rig.worldPos(`${s}Foot`, new Vector3()); this.footTarget[s].copy(root.worldToLocal(p.clone())); }
    for (const s of ['Left', 'Right'] as const) { const a = this.rig.bindPos.get(`${s}ForeArm`); if (a) this.armBind[s] = Math.atan2(-a.y, Math.abs(a.x)) * 180 / Math.PI; }   // ForeArm's offset from Arm in the bind pose
    this.measureFaceHands(root);
    this.buildHair();
  }

  private measureFaceHands(root: import('three').Object3D): void {
    const r = this.rig; if (!r.has('Head')) return; const head = r.get('Head'), hq = head.getWorldQuaternion(new Quaternion()).invert();
    let near = 0;
    for (const s of ['Left', 'Right'] as const) {
      if (!r.has(`${s}Hand`)) continue; const hand = r.get(`${s}Hand`), f = this.faceHand[s];
      f.pos.copy(head.worldToLocal(hand.getWorldPosition(new Vector3()))); if (f.pos.length() < 0.3 && r.has(`${s}Arm`) && r.has(`${s}ForeArm`)) near++; f.rel.copy(hq).multiply(hand.getWorldQuaternion(new Quaternion()));
      const sh = root.worldToLocal(r.worldPos(`${s}Arm`, new Vector3())), el = root.worldToLocal(r.worldPos(`${s}ForeArm`, new Vector3())), wr = root.worldToLocal(r.worldPos(`${s}Hand`, new Vector3()));
      this.armLen[s] = [sh.distanceTo(el), el.distanceTo(wr)];
      const line = wr.clone().sub(sh), t = clamp(el.clone().sub(sh).dot(line) / Math.max(1e-9, line.lengthSq()), 0, 1); f.pole.copy(el).sub(sh.addScaledVector(line, t)).normalize();   // the elbow's offset from the shoulder-to-wrist line
    }
    this.armIK = near === 2;
  }

  /**
   * The arms of a mesh whose bind pose has the hands on the face (`armIK`). Two IK solutions per arm: the hand glued to the face (the point of the head where the wrist sits in the bind pose,
   * turned with the head, so it stays on her face however she sobs, bows or turns) and the hand down at her side (an arm hanging from the shoulder that swings with the gait).
   * `faceW` blends the two bone by bone (a slerp of each local rotation), the right hand following the left by a moment, so standing -> hands on face is one continuous movement.
   */
  private poseArms(t: number, heave: number): void {
    const r = this.rig, root = r.root, head = r.get('Head'), st = this._style; r.update();
    const hq = head.getWorldQuaternion(new Quaternion()), pq = new Quaternion(), tgt = new Vector3(), pole = this._w, DEG = Math.PI / 180;
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      if (!r.has(`${S}Hand`)) continue; const f = this.faceHand[S], n = this.n, [l1, l2] = this.armLen[S];
      const arm = r.get(`${S}Arm`), fore = r.get(`${S}ForeArm`), hand = r.get(`${S}Hand`);
      const k = smoothstep(0, 1, clamp((this.faceW - (S === 'Right' ? 0.18 : 0)) / 0.82, 0, 1));
      let qa: Quaternion | null = null, qf: Quaternion | null = null, qh: Quaternion | null = null;
      if (k < 0.999) {                                                                                   // ---- down at her side
        const sh = root.worldToLocal(r.worldPos(`${S}Arm`, new Vector3())), fwd = this.swing[S] * DEG;
        const ab = clamp(90 - st.armDrop, 0, 40) * DEG + n.arm!.at(t + sg * 11) * 0.03, bend = (Math.max(st.elbow, this.gaitW * this.gaitElbow) + this.elbowSwing * Math.max(0, this.swing[S])) * DEG;   // a run bends the elbows far more than a walk
        const d = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(bend));                           // wrist distance for that elbow bend
        tgt.set(sg * Math.sin(ab), -Math.cos(ab) * Math.cos(fwd), Math.cos(ab) * Math.sin(fwd)).multiplyScalar(d).add(sh);
        const env = st.tremble * (0.55 + 0.45 * n.tr1!.at(t * 0.9)) * 0.0016; tgt.x += Math.sin(t * 47 + sg) * env; tgt.y += Math.sin(t * 61 + 1.3) * env; tgt.z += Math.sin(t * 39 + 2.1) * env;
        root.localToWorld(tgt); pole.set(sg * 0.3, 0, -1).transformDirection(root.matrixWorld);              // the elbow bends back and a little out
        solveTwoBone(r, `${S}Arm`, `${S}ForeArm`, `${S}Hand`, tgt, pole); hand.quaternion.copy(r.bindQuat.get(`${S}Hand`)!);
        qa = arm.quaternion.clone(); qf = fore.quaternion.clone(); qh = hand.quaternion.clone();
      }
      if (k > 0.001) {                                                                                   // ---- on her face
        tgt.copy(f.pos); tgt.x += sg * (n.fing!.at(t * 0.8 + sg * 3) * 0.0012 - 0.0016 * heave); tgt.y += n.arm!.at(t * 0.9 + sg) * 0.0014 + 0.0014 * heave; tgt.z += -0.0012 * heave;   // the hands press in a little at each heave
        head.localToWorld(tgt); pole.copy(f.pole).transformDirection(root.matrixWorld);
        solveTwoBone(r, `${S}Arm`, `${S}ForeArm`, `${S}Hand`, tgt, pole);
        hand.parent!.getWorldQuaternion(pq).invert(); hand.quaternion.copy(pq.multiply(hq.clone().multiply(f.rel)));
        if (qa && qf && qh) { arm.quaternion.copy(qa.clone().slerp(arm.quaternion.clone(), k)); fore.quaternion.copy(qf.clone().slerp(fore.quaternion.clone(), k)); hand.quaternion.copy(qh.clone().slerp(hand.quaternion.clone(), k)); }
      }
    }
    r.update();
  }

  /**
   * Crouching and leaning out (Ram's stage 2, docs/CHARACTER_REALISM/LOCOMOTION.md). Crouched: the pelvis comes down about 0.36 m with the knees forward over the
   * toes (a squat-walk hip height of ~0.55-0.6 m for a woman of her height), the trunk bends forward over the knees to keep her balance over the feet, and the
   * neck and head take most of that back so the gaze stays level (TLOU2's crouch; Kapandji, The Physiology of the Joints, on hip, knee and spine flexion in a
   * squat). Leaning out round a corner: the trunk bends sideways (lateral flexion, up to ~25 degrees of the ~35 a spine has), the pelvis shifts the other way
   * over the stance foot so the centre of mass stays over the feet, and the head tilts back toward upright (the righting reflex keeps the eyes level).
   */
  private crouchAndLean(dt: number): void {
    const rig = this.rig, kc = 1 - Math.exp(-dt / 0.22), kl = 1 - Math.exp(-dt / 0.16), P = this.posture;
    this.crouchK = P ? P.k : this.crouchK + (clamp(this.crouch, 0, 1) - this.crouchK) * kc; this.leanK += (clamp(this.lean, -1, 1) - this.leanK) * kl;
    const c = this.crouchK, l = this.leanK; if (Math.abs(c) < 1e-3 && Math.abs(l) < 1e-3 && !(P && Math.abs(P.drop) > 1e-3)) return;
    const drop = P ? P.drop : CROUCH.drop * c, bend = P ? P.hips : CROUCH.hips * c, trunk = P ? P.trunk : CROUCH.trunk * c, head = P ? P.head : (CROUCH.hips + CROUCH.trunk) * c * 0.75;
    const hips = rig.get('Hips'), sy = rig.root.matrixWorld.elements[5] || 1;
    // (crouched still: a slow breath shows in the back and the pelvis, and the eyes go round the room, small glances that come back; Crouch.ts's stagger says still)
    const still = P ? clamp(P.stagger / 0.17, 0, 1) : 0, t = this.time, br = this.breathNow * c;
    hips.position.y -= (drop - br * 0.006) / sy; hips.position.x -= (CROUCH.leanShift * l) / sy; if (P) hips.position.z -= P.back / sy;
    rig.add('Hips', bend, 0, 0);
    rig.add('Spine', trunk * 0.4 - br * 1.2, 0, -CROUCH.lean * 0.35 * l); rig.add('Spine1', trunk * 0.3 - br * 1.0, 0, -CROUCH.lean * 0.35 * l); rig.add('Spine2', trunk * 0.3 - br * 1.4, 0, -CROUCH.lean * 0.3 * l);
    const scanY = still * (16 * this.n.yaw!.at(t * 0.16) + 5 * Math.sin(t * 0.9)), scanP = still * 4 * this.n.headp!.at(t * 0.2);
    rig.add('Neck', -head * 0.45 + scanP * 0.4, scanY * 0.4, CROUCH.lean * 0.25 * l); rig.add('Head', -head * 0.55 + scanP * 0.6, scanY * 0.6, CROUCH.lean * 0.3 * l);   // the head comes back up to look ahead, not at the ground
  }

  /**
   * Foot locking on the move (the one you play): while a foot carries her weight it stays where it came down in the world, however the speed, the stride or the
   * way she faces changes under it (a stop, a start, a turn). The stride is a function of the speed, so without this a foot on the ground drifts whenever the
   * speed changes. The lock is weighted by how much of her weight the foot carries (the gait's own stance window), so it takes hold after the heel strike and
   * lets go through the toe-off without a jump.
   */
  private lockFeet(gs: GaitStyle, toeOut: number): void {
    const rig = this.rig, root = rig.root, e = root.matrixWorld.elements, yaw = Math.atan2(e[8]!, e[10]!), DEG = Math.PI / 180, terms = gaitTerms(this.gaitPhase, this.gaitV, this.gaitW, gs);
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      const f = S === 'Left' ? terms.left : terms.right, L = this.lock[S], w = f.sup, last = this.lastFoot[S];
      rig.worldPos(`${S}Foot`, this._v); last.x = this._v.x; last.y = this._v.y; last.z = this._v.z; last.yaw = yaw + sg * toeOut * DEG;
      if (w <= 0.001 || f.lift * this.gaitW > 0.01) { L.on = false; continue; }
      if (!L.on) { L.on = true; L.x = this._v.x; L.y = this._v.y; L.z = this._v.z; L.yaw = yaw + sg * toeOut * DEG; continue; }
      if (Math.hypot(L.x - this._v.x, L.z - this._v.z) > 0.3) { L.x = this._v.x; L.y = this._v.y; L.z = this._v.z; continue; }   // a teleport: start again
      this._v.set(this._v.x + (L.x - this._v.x) * w, this._v.y, this._v.z + (L.z - this._v.z) * w);
      const fy = yaw + Math.atan2(Math.sin(L.yaw - yaw), Math.cos(L.yaw - yaw)) * w, rel = Math.atan2(Math.sin(fy - yaw), Math.cos(fy - yaw)) / DEG;
      solveLeg(rig, S, this._v, this._w.set(Math.sin(fy), 0, Math.cos(fy)), rel, f.pitch * this.gaitW); last.x = this._v.x; last.z = this._v.z; last.yaw = fy;
    }
  }

  /**
   * Feet on the real ground (Ram's stage 2; docs/CHARACTER_REALISM/LOCOMOTION.md): after the legs are posed on the plane of the root, each ankle is moved up or down
   * by the height of the ground under it, and the pelvis drops by however much the lower foot needs, so the legs never stretch past their length (the leg IK of
   * the RE remakes and TLOU2: pelvis to the lower foot, then the two-bone legs). A foot keeps the turn it had and is tipped to the slope along it. The pelvis
   * eases (a curb under one foot is not a jolt) and carries through the instant height steps of the body itself.
   */
  private groundFeet(dt: number): void {
    const rig = this.rig, root = rig.root, g = this.ground!, e = root.matrixWorld.elements, ry = e[13]!, DEG = Math.PI / 180;
    rig.update();
    const P = this.pelvis; if (Number.isNaN(P.rootY)) P.rootY = ry;
    if (Math.abs(ry - P.rootY) > 0.02) P.x -= ry - P.rootY; P.rootY = ry;             // the body stepped up or down a curb at once: keep the pelvis where it was and let it ease
    let low = 0;
    for (const S of ['Left', 'Right'] as const) {
      const a = rig.worldPos(`${S}Foot`, this._v), d = Math.max(-0.35, Math.min(0.35, g(a.x, a.z) - ry));
      this.onGround[S] += (d - this.onGround[S]) * (1 - Math.exp(-dt * 30)); low = Math.min(low, this.onGround[S]);
    }
    // critically damped toward the drop the lower foot needs (12 rad/s: a fifth of a second)
    if (dt > 0) { const w = 12, x0 = P.x - low, c = P.v + w * x0, k = Math.exp(-w * dt); P.x = low + (x0 + c * dt) * k; P.v = (P.v - w * c * dt) * k; }
    if (Math.abs(P.x) < 1e-4 && Math.abs(this.onGround.Left) < 1e-4 && Math.abs(this.onGround.Right) < 1e-4) return;
    // ankles where they were, before the pelvis moves
    const ank = { Left: rig.worldPos('LeftFoot', new Vector3()), Right: rig.worldPos('RightFoot', new Vector3()) };
    const sx = root.matrixWorld.elements[5]!; rig.get('Hips').position.y += P.x / (sx || 1); rig.update();
    for (const S of ['Left', 'Right'] as const) {
      const foot = rig.get(`${S}Foot`); foot.getWorldQuaternion(this._fq);
      const t = ank[S]; t.y += this.onGround[S];
      // the knee keeps bending the way it was (its offset from the hip-ankle line)
      rig.worldPos(`${S}UpLeg`, this._hp); rig.worldPos(`${S}Leg`, this._kp); const mx = (this._hp.x + t.x) / 2, mz = (this._hp.z + t.z) / 2;
      const pole = this._w.set(this._kp.x - mx, 0, this._kp.z - mz); if (pole.lengthSq() < 1e-8) pole.set(Math.sin(Math.atan2(e[8]!, e[10]!)), 0, Math.cos(Math.atan2(e[8]!, e[10]!))); pole.normalize();
      solveTwoBone(rig, `${S}UpLeg`, `${S}Leg`, `${S}Foot`, t, pole, true);
      // the foot as it was in the world, tipped to the slope along it
      const fx = this._v.set(0, 0, 1).applyQuaternion(this._fq); fx.y = 0; const fl = fx.length();
      if (fl > 1e-3) { fx.multiplyScalar(1 / fl); const ahead = g(t.x + fx.x * 0.1, t.z + fx.z * 0.1), behind = g(t.x - fx.x * 0.1, t.z - fx.z * 0.1), slope = Math.atan2(ahead - behind, 0.2);
        if (Math.abs(slope) > 0.5 * DEG && Math.abs(slope) < 25 * DEG) this._fq.premultiply(this._q2.setFromAxisAngle(this._kp.set(fx.z, 0, -fx.x), -slope)); }
      foot.parent!.getWorldQuaternion(this._q2).invert(); foot.quaternion.copy(this._q2.multiply(this._fq));
    }
    rig.update();
  }

  /** the standing legs on world-planted feet (FootPlanter): the stance says where they should be, the planter where they are */
  private plantedLegs(dt: number, stance: number, toeOut: number, stagger = 0, rearHeel = 0): void {
    const rig = this.rig, root = rig.root, pl = this.planter!, e = root.matrixWorld.elements, yaw = Math.atan2(e[8]!, e[10]!), DEG = Math.PI / 180, w = this.want;
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      // crouched still, the feet split front and back (the right one back, on its toes): one knee lower, the weight between them, ready to go either way
      this._v.copy(this.footTarget[S]); this._v.x += sg * stance; this._v.z += (S === 'Left' ? 0.35 : -0.65) * stagger; root.localToWorld(this._v);
      w[S].x = this._v.x; w[S].y = this._v.y; w[S].z = this._v.z; w[S].yaw = yaw + sg * toeOut * DEG;
    }
    root.getWorldPosition(this._w); pl.update(dt, w, this._w.x, this._w.z, yaw);
    if (pl.shift !== 0) { rig.get('Hips').position.x += pl.shift; rig.update(); }
    for (const S of ['Left', 'Right'] as const) {
      const f = pl.feet[S], rel = Math.atan2(Math.sin(f.yaw - yaw), Math.cos(f.yaw - yaw)) / DEG;
      // the rear foot up on its toes: the heel comes up about the ball of the foot, so the ankle rises and comes forward a little
      const heel = S === 'Right' && f.lift < 0.005 ? rearHeel * DEG : 0, ball = 0.12;
      this._v.set(f.x + Math.sin(f.yaw) * ball * (1 - Math.cos(heel)), f.y + f.lift + ball * Math.sin(heel), f.z + Math.cos(f.yaw) * ball * (1 - Math.cos(heel)));
      const pole = this._w.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));                                                // the knee over the foot, wherever it has been left
      solveLeg(rig, S, this._v, pole, rel, f.lift > 0.005 ? -8 * (f.lift / 0.055) : heel / DEG);               // a stepping foot leads with the toes a little up
    }
  }

  private buildHair(): void {
    const r = this.rig; const col: Collider[] = [
      { bone: 'Head', offset: new Vector3(0, 0.09, 0.0), radius: 0.095 }, { bone: 'Head', offset: new Vector3(0, 0.04, 0.06), radius: 0.075 },   // skull and face: hair never falls through them { bone: 'Spine2', offset: new Vector3(0, 0.0, 0.02), radius: 0.13 }, { bone: 'Spine1', offset: new Vector3(0, 0.0, 0.03), radius: 0.12 },
      { bone: 'LeftShoulder', offset: new Vector3(0.09, 0.0, 0.0), radius: 0.06 }, { bone: 'RightShoulder', offset: new Vector3(-0.09, 0.0, 0.0), radius: 0.06 },
    ];
    const chain = (prefix: string, count: number): string[] => { const l = ['Head']; for (let i = 1; i <= count; i++) l.push(`${prefix}${i}`); l.push(`${prefix}End`); return l.filter((n) => n === 'Head' || r.has(n)); };
    // Head is only the anchor; the chain proper starts at the first hair bone
    for (const [prefix, count, params] of [['HairPony', 4, { stiffness: 55, damping: 12, gravity: 0.35, inertia: 0.82, tip: 0.82 }], ['HairLockL', 3, { stiffness: 60, damping: 9, gravity: 0.0, inertia: 0.8, tip: 0.6 }], ['HairLockR', 3, { stiffness: 60, damping: 9, gravity: 0.0, inertia: 0.8, tip: 0.6 }]] as const) {
      const names = chain(prefix, count).filter((n) => n !== 'Head'); if (names.length < 2) continue; this.hair.push(new SpringChain(r, names, params, col)); this.hasHairChains = true;
    }
  }

  /** Turn the whole character toward planted feet again (call after teleporting or re-placing the character). */
  resetHair(): void { for (const c of this.hair) c.reset(); }

  private tick(dt: number): void {
    const st = this.style; this.time += dt; const t = this.time;
    // weight shift: pick a new resting side every few seconds and ease to it
    this.shift.next -= dt; if (this.shift.next <= 0) { let tgt = (this.rnd() * 2 - 1) * 0.9; if (Math.abs(tgt - this.shift.target) < 0.5) tgt = -Math.sign(this.shift.target || 1) * (0.5 + this.rnd() * 0.4); this.shift.target = tgt; this.shift.next = 3.5 + this.rnd() * 5.5; }
    this.shift.cur = damp(this.shift.cur, this.shift.vel, this.shift.target * st.sway, 1.6, dt);
    // breathing: inhale ~40 % of the cycle (quicker), a slower exhale, rate and depth wander a little
    this.breathPhase = (this.breathPhase + dt * st.breathHz * (1 + 0.1 * this.n.head!.at(t * 0.7))) % 1;
    const f = this.breathPhase, raw = f < 0.4 ? smoothstep(0, 0.4, f) : 1 - smoothstep(0.4, 1, f); this.breathTarget = raw; this.breathNow += (this.breathTarget - this.breathNow) * (1 - Math.exp(-14 * dt));
  }

  /**
   * Ease the live style toward `to` over about `seconds` (breathing, slump, head, tremble, sobbing...), instead of switching at once. The hands' move to or from the face is its own blend, `faceW`,
   * over the same time. Switches (`grip`, the gait overrides, `toeOut`, `headBind`) change immediately.
   */
  blendTo(to: Style, seconds = 1.2): void {
    this.goal = to; this.blendSec = Math.max(0.05, seconds); this.faceGoal = this.armIK && to.face ? 1 : 0;
    const st = this._style; st.grip = to.grip; st.gait = to.gait; st.runGait = to.runGait; st.headBind = to.headBind; st.toeOut = to.toeOut; st.face = to.face;
  }
  private blend(dt: number): void {
    if (this.faceW !== this.faceGoal) this.faceW += clamp(this.faceGoal - this.faceW, -dt / this.blendSec, dt / this.blendSec);
    const g = this.goal; if (!g) return;
    const st = this._style as unknown as Record<string, number>, to = g as unknown as Record<string, number | undefined>, k = 1 - Math.exp((-3 * dt) / this.blendSec); let done = this.faceW === this.faceGoal;
    for (const key of BLEND) { const a = st[key]!, b = to[key] ?? a; if (Math.abs(b - a) < 1e-3) { st[key] = b; continue; } st[key] = a + (b - a) * k; done = false; }
    if (done) this.goal = null;
  }

  update(dt: number): void {
    dt = Math.min(dt, 0.1); this.blend(dt); this.tick(dt); const rig = this.rig, st = this.style, t = this.time, n = this.n as Record<string, Noise>;
    rig.reset();
    const sh = this.shift.cur, br = this.breathNow * st.breathDepth, slump = st.slump, ten = st.tension;
    // ---- sobbing: a quick double heave every ~2.6 s
    const sp = 2.6 / Math.max(0.3, 0.5 + st.breathHz), tm = (t % sp) / sp, heave = st.sob * (Math.exp(-(((tm - 0.18) / 0.07) ** 2)) + 0.65 * Math.exp(-(((tm - 0.36) / 0.06) ** 2)));
    // ---- pelvis and spine
    const hips = rig.get('Hips'), hb = rig.bindPos.get('Hips')!;
    hips.position.set(hb.x + sh * 0.016 + n.hip!.at(t) * 0.002, hb.y - 0.012 - Math.abs(sh) * 0.004 - heave * 0.004, hb.z + n.hip!.at(t + 40) * 0.002);
    rig.add('Hips', n.hip!.at(t + 9) * 0.5, n.yaw!.at(t) * 1.6 * st.sway, sh * 2.4);
    for (const [nm, k] of [['Spine', 0.9], ['Spine1', 0.9], ['Spine2', 0.7]] as const) rig.add(nm, 0, n.sp!.at(t + k * 3) * 0.7 * st.sway, -sh * k * 1.05);
    rig.add('Spine', 3.2 * slump + 0.6, 0, 0); rig.add('Spine1', 4.2 * slump, 0, 0); rig.add('Spine2', 4.2 * slump + 0.5 * ten, 0, 0);
    // ---- breathing and sobbing (chest lifts and arches slightly, shoulders rise, head nods back a hair)
    rig.add('Spine1', -0.9 * br - 1.6 * heave, 0, 0); rig.add('Spine2', -1.4 * br - 2.2 * heave, 0, 0); if (!st.grip) { rig.add('LeftShoulder', 0, 0, 0.9 * br + 2.8 * heave); rig.add('RightShoulder', 0, 0, -0.9 * br - 2.8 * heave); }
    rig.add('Neck', 0.4 * br + 1.2 * heave, 0, 0); rig.add('Head', 0.5 * br + 1.6 * heave, 0, 0);
    // ---- shoulders and arms
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      if (st.grip) continue;   // the arms ride the torso: no shoulder, arm, hand or finger motion of their own
      rig.add(`${S}Shoulder`, 0, -sg * 5 * slump, -sg * (4 - 7 * ten) + sg * n.sh!.at(t + sg * 5) * 0.8);
      if (this.armIK) continue;   // the arms are solved after the head and spine have moved (poseArms)
      const drop = st.armDrop - this.armBind[S] + n.arm!.at(t + sg * 11) * 2.2 * st.sway;
      rig.add(`${S}Arm`, 0, 0, 0); rig.add(`${S}Arm`, 8 * (slump + 0.3 * ten) * 0, sg * (-4) - sg * 0, 0);   // (arm roll: palms turn slightly in)
      rig.add(`${S}Arm`, 0, 0, -sg * drop); rig.add(`${S}Arm`, 0, -sg * (6 + 10 * slump), 0);
      rig.add(`${S}ForeArm`, 0, -sg * (st.elbow + n.arm!.at(t + sg * 23) * 3 * st.sway), 0);
      rig.add(`${S}Hand`, n.fing!.at(t + sg * 17) * 3 * st.sway, 0, -sg * (4 + 6 * ten));
      // hands: relaxed curl, a little uneven, curling more toward the little finger
      for (const F of FINGERS) { const c = CURL[F]; const k = st.fingerCurl * c[3] * (1 + 0.12 * n.fing!.at(t * 0.6 + F.length + sg)); for (let j = 1; j <= 3; j++) rig.add(`${S}Hand${F}${j}`, 0, 0, -sg * c[j - 1]! * clamp(k, 0, 1.2)); }
      for (let j = 1; j <= 3; j++) rig.add(`${S}HandThumb${j}`, [8, 14, 10][j - 1]! * (0.4 + st.fingerCurl), 0, 0);
    }
    // ---- trembling (hands first, then arms, shoulders, head), in bursts
    if (st.tremble > 0.001 && !st.grip && !this.armIK) {
      const env = st.tremble * (0.55 + 0.45 * n.tr1!.at(t * 0.9)), w1 = Math.sin(t * 47) , w2 = Math.sin(t * 61 + 1.3), w3 = Math.sin(t * 39 + 2.1);
      for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) { rig.add(`${S}Hand`, w1 * 1.6 * env, w2 * 1.0 * env, sg * w3 * 1.4 * env); rig.add(`${S}ForeArm`, 0, w2 * 0.9 * env, 0); rig.add(`${S}Arm`, w3 * 0.6 * env, 0, w1 * 0.5 * env); rig.add(`${S}Shoulder`, 0, 0, w2 * 0.35 * env); }
      rig.add('Head', w1 * 0.25 * env, w3 * 0.3 * env, w2 * 0.2 * env);
    }
    if (this.armIK && st.tremble > 0.001) { const env = st.tremble * (0.55 + 0.45 * n.tr1!.at(t * 0.9)); rig.add('Head', Math.sin(t * 47) * 0.25 * env, Math.sin(t * 39 + 2.1) * 0.3 * env, Math.sin(t * 61 + 1.3) * 0.2 * env); }
    // ---- micro movement and head look
    const yawIdle = n.head!.at(t) * 3.2 + n.head!.at(t * 2.3 + 5) * 1.0, pitchIdle = n.headp!.at(t) * 1.6, roll = n.neck!.at(t + 3) * 1.1;
    let yaw = yawIdle, pitch = pitchIdle;
    const gw = this.gazeWeight * (1 - smoothstep(0, 1, this.faceW));   // she looks away from you as her hands come up to her face
    if (this.gaze && gw > 0.001) {
      const hp = rig.worldPos('Head', this._v), r = rig.root; const lp = r.worldToLocal(this.gaze.clone()), hl = r.worldToLocal(hp.clone());
      const dx = lp.x - hl.x, dy = lp.y - hl.y, dz = lp.z - hl.z; const ty = Math.atan2(dx, dz) * 180 / Math.PI, tp = -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI - (st.headBind ?? 0);
      yaw = yaw * (1 - gw) + clamp(ty, -75, 75) * gw; pitch = pitch * (1 - gw) + clamp(tp, -35, 30) * gw;
    }
    this.look.yaw = damp(this.look.yaw, this.look.vy, yaw, 5.5, dt); this.look.pitch = damp(this.look.pitch, this.look.vp, pitch, 6.5, dt);
    const ly = this.look.yaw, lp2 = this.look.pitch + st.headDown;
    // a big turn is shared by the whole spine (people turn the shoulders and back too), so the head never twists far past the chest
    rig.add('Spine', 0, ly * 0.07, 0); rig.add('Spine1', 0, ly * 0.10, 0); rig.add('Spine2', 0, ly * 0.14, 0); rig.add('Neck', lp2 * 0.35, ly * 0.26, roll * 0.5); rig.add('Head', lp2 * 0.65, ly * 0.43, roll * 0.5);
    this.crouchAndLean(dt);
    // ---- legs: feet stay planted, the pelvis moves over them (or, once she moves, the gait takes the whole body)
    rig.update();
    const root = rig.root; const pole = this._w;
    // (the one you play follows its real speed closely: a stride that lags the body's speed makes the planted foot skate at every start and stop)
    this.gaitV += (this.speed - this.gaitV) * (1 - Math.exp(-dt / (this.planter ? 0.05 : 0.18)));
    // the one you play (planted feet): turning fast while hardly moving is done on stepping feet, not on a stride that swings round with the body (it would skate)
    let gaitTo = smoothstep(0.03, 0.4, this.gaitV);
    if (this.planter) { const e = root.matrixWorld.elements, yaw = Math.atan2(e[8]!, e[10]!); if (dt > 0) this.spin += (Math.abs(Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw))) / dt - this.spin) * Math.min(1, dt * 15); this.lastYaw = yaw;
      const spun = smoothstep(1.6, 3.2, this.spin) * (1 - smoothstep(0.9, 1.8, this.gaitV)); gaitTo *= 1 - spun; this.spinGate = spun; }
    this.gaitW += (gaitTo - this.gaitW) * (1 - Math.exp(-dt / (this.spinGate > 0.5 && gaitTo < this.gaitW ? 0.05 : this.planter ? 0.07 : 0.12)));   // (handed to the feet quickly once it spins)
    if (this.gaitW > (this.planter ? 0.06 : 0.002)) {                                     // (the planted feet take over a little earlier: their own steps carry the end of a stop)
      // (the one you play: a stride fading in is shorter, so it is stepped quicker and the foot on the ground still keeps pace with the ground)
      const gs = crouchGait(styleFor(this.gaitV, { ...WALK, ...st.gait }, { ...RUN, ...st.runGait }), this.posture ? this.crouchK : 0); const before = this.gaitPhase; this.gaitPhase = advancePhase(this.gaitPhase, (this.backwards ? -dt : dt) * this.stepRate / (this.planter ? Math.max(this.gaitW, 0.35) : 1), this.gaitV, gs.stride ?? 1); if (this.gaitPhase < 0) this.gaitPhase += 1; this.elbowSwing = gs.elbowSwing; this.gaitElbow = gs.elbow;
      const foot = { Left: this.footTarget.Left.clone(), Right: this.footTarget.Right.clone() }, wide = st.stance + CROUCH.stance * this.crouchK; foot.Left.x += wide; foot.Right.x -= wide;
      { const off = legTiming(gs, this.gaitW, this.gaitV).offset, left = this.gaitPhase < before, right = !left && before < off && this.gaitPhase >= off;
        // an uneven pace (style.gait.tempo): each step is taken a little quicker or slower than the last, at random (the Hollow's stalk: HOLLOW_CONCEPT section 5)
        if ((left || right) && gs.tempo > 0) { this.stepSeed = (this.stepSeed * 1103515245 + 12345) >>> 0; this.stepRate = 1 + gs.tempo * ((this.stepSeed / 4294967296) * 2 - 1); } else if (gs.tempo <= 0) this.stepRate = 1;
        if (this.onFootfall && !this.backwards && this.gaitW > 0.5) { if (left) this.onFootfall('Left', this.gaitV); else if (right) this.onFootfall('Right', this.gaitV); } }
      poseGait({ rig, root, foot, armBind: this.armBind, noArms: !!(st.grip || this.armIK), swingOut: this.swing, toeOut: st.toeOut ?? this.toeOutDeg, layer: true, elbowBase: st.elbow }, this.gaitPhase, this.gaitV, { weight: this.gaitW, style: gs });
      if (this.planter) this.lockFeet(gs, st.toeOut ?? this.toeOutDeg);
      if (this.planted) { this.planted = false; this.planter!.active = false; this.inertialize(0.28); }   // planted feet handed to the walk: no pop where they were left
    } else if (this.planter) {
      this.swing.Left = this.swing.Right = 0; this.gaitElbow = 0; if (!this.planted) { this.planter!.reset(this.lastFoot, Math.atan2(root.matrixWorld.elements[8]!, root.matrixWorld.elements[10]!)); this.lock.Left.on = this.lock.Right.on = false; } this.planted = true;   // the feet stay where the walk left them
      const P = this.posture;
      this.plantedLegs(dt, st.stance + (P ? P.stance : CROUCH.stance * this.crouchK), (st.toeOut ?? this.toeOutDeg) + (P ? P.toeOut : CROUCH.toeOut * this.crouchK), P?.stagger ?? 0, P?.rearHeel ?? 0);
    } else {
    this.swing.Left = this.swing.Right = 0; this.gaitElbow = 0;
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      const tgt = this.footTarget[S].clone(); tgt.x += sg * st.stance; root.localToWorld(tgt);
      pole.set(0, 0, 1); root.localToWorld(pole); pole.sub(root.getWorldPosition(new Vector3())).normalize();   // knees straight ahead
      solveLeg(rig, S, tgt, pole, sg * (st.toeOut ?? this.toeOutDeg));
    }
    }
    // ---- authored clips over all that (a vault, a door, a startle), each fading in and out over the bones its mask gives it; before the feet are put on the
    // real ground, so a clip's feet land on a curb or a slope too (a clip is made on flat ground)
    if (this.clips) this.clips.apply(dt);
    // ---- a change of source in the legs and trunk is blended out before the arms (and the torch) are laid over them
    if (this.ground) this.groundFeet(dt);
    if (this.planter && !this.inertia) this.inertia = new Inertializer(this.rig);   // the one you play: it keeps the last frames from the start, so the first trigger has them
    if (this.inertia) { this.inertia.apply(dt); rig.update(); }
    // ---- hands on the face: after everything that moves the head
    if (this.armIK) this.poseArms(t, heave);
    if (this.overlay) { rig.update(); this.overlay(rig, dt); }
    // ---- hair last: it follows the head and body as they ended up this frame. A faint stir when she stands, a little more on the move (the owner found it swinging too much)
    if (this.hasHairChains) { const wind = 0.5 + 0.2 * this.gaitW + 1.0 * smoothstep(1.2, 3.5, this.gaitV); for (const c of this.hair) { c.wind = wind; c.update(dt); } }
  }
}
