/**
 * Procedural animation of a rigged human character: no clips, every pose is computed each frame from a few meaningful parameters, so the same
 * code drives a calm sighting, a trembling distressed woman, or a tense hunter just by changing the style. Layers, in order:
 *   base stance (relaxed arms, hands, spine) -> weight shift & pelvis -> breathing -> sobbing/trembling -> micro movement -> head look
 *   -> leg IK (feet stay planted while the pelvis moves) -> hair springs.
 * When `speed` > 0 the whole-body gait (Gait.ts) is laid over the idle pose: stepping legs, arm swing against them, pelvis and shoulder counter-rotation, lean, level head.
 * It only touches bones; it knows nothing about AI, rendering or the scene (the encounter logic sets `style`, `gaze`, and the planted feet).
 */
import { Vector3 } from 'three';
import { clamp, damp, Noise, smoothstep } from './Noise';
import { RigBones } from './RigBones';
import { solveLeg } from './LegIK';
import { advancePhase, poseGait, styleFor, type GaitStyle } from './Gait';
import { SpringChain, type Collider } from './SecondaryMotion';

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
  /** toe-out of the planted feet in degrees (default 7); 0 keeps the bind pose's feet exactly */ toeOut?: number;
  /** how far down the head already points in the bind pose, degrees: looking at a target is measured from there */ headBind?: number;
  /** this character's own walk: overrides of the gait style (lean, arm swing, ...) */ gait?: Partial<GaitStyle>;
}

export const CALM: Style = { breathHz: 0.22, breathDepth: 1, sway: 1, tension: 0.1, slump: 0.1, headDown: 2, tremble: 0, sob: 0, fingerCurl: 0.28, armDrop: 80, elbow: 14, stance: 0 };
/** Stage 2, the crying woman: shaky, rounded, arms drawn in, short fast breaths. */
export const DISTRESSED: Style = { breathHz: 0.38, breathDepth: 1.3, sway: 0.6, tension: 0.55, slump: 0.75, headDown: 14, tremble: 0.7, sob: 0.8, fingerCurl: 0.45, armDrop: 72, elbow: 28, stance: -0.02 };
/** Stage 3, hunter: tense, head low, hands ready, barely swaying, heavy slow breathing. */
export const HUNTER: Style = { breathHz: 0.30, breathDepth: 1.6, sway: 0.35, tension: 0.85, slump: 0.2, headDown: 9, tremble: 0.12, sob: 0, fingerCurl: 0.7, armDrop: 64, elbow: 38, stance: 0.04, gait: { lean: 6, arm: 0.6, yaw: 3, roll: 2, clearance: 0.05, narrow: 0.1 } };

/** The chainsaw state: hunched over the saw in a wide stance, hands locked on the handles. Only the torso breathes, the pelvis rocks and the head follows the target. */
export const CHAINSAW: Style = { breathHz: 0.34, breathDepth: 1.7, sway: 0.4, tension: 0.9, slump: 0, headDown: 0, tremble: 0, sob: 0, fingerCurl: 0, armDrop: 0, elbow: 0, stance: 0, grip: true, toeOut: 0, headBind: 20, gait: { lean: 4, yaw: 2.5, roll: 1.6, narrow: 0.04, clearance: 0.045 } };

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
/** flexion (degrees at full fist) of the three joints of a finger, more for the outer fingers */
const CURL: Record<(typeof FINGERS)[number], [number, number, number, number]> = { Index: [75, 85, 55, 1.0], Middle: [80, 90, 58, 1.1], Ring: [85, 92, 60, 1.2], Pinky: [90, 95, 62, 1.3] };

function mulberry(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class HumanAnimator {
  readonly rig: RigBones;
  style: Style = { ...CALM };
  /** Where she is looking, in world space (null = straight ahead, drifting a little). */
  gaze: Vector3 | null = null; gazeWeight = 1;
  time = 0;
  /** Speed over the ground in m/s, set by whatever moves the character (the animator does not move the root). 0 = standing: the idle layers only. */
  speed = 0;
  private gaitW = 0; private gaitV = 0; private gaitPhase = 0;
  /** Ankle targets, in the character's own frame (planted feet); the frame moves with the character root. */
  readonly footTarget = { Left: new Vector3(), Right: new Vector3() };
  readonly toeOutDeg = 7;
  /** per leg: the direction (character frame) the knee bends in the bind pose, when the bind leg is clearly bent; the planted-foot IK keeps that plane so the idle pose is the mesh's own */
  private readonly kneeDir: Record<'Left' | 'Right', Vector3 | null> = { Left: null, Right: null };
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

  constructor(root: import('three').Object3D, seed = 1) {
    this.rig = new RigBones(root); this.rnd = mulberry(seed * 9973 + 17);
    for (const k of ['head', 'headp', 'neck', 'sp', 'sp2', 'hip', 'sh', 'arm', 'tr1', 'tr2', 'tr3', 'tr4', 'fing', 'yaw']) this.n[k] = new Noise(seed * 31 + k.length * 7 + k.charCodeAt(0), 0.22);
    // plant the feet where the bind pose has them
    this.rig.update();
    for (const s of ['Left', 'Right'] as const) { const p = this.rig.worldPos(`${s}Foot`, new Vector3()); this.footTarget[s].copy(root.worldToLocal(p.clone())); }
    for (const s of ['Left', 'Right'] as const) { const h = root.worldToLocal(this.rig.worldPos(`${s}UpLeg`, new Vector3())), k = root.worldToLocal(this.rig.worldPos(`${s}Leg`, new Vector3())), f = this.footTarget[s]; const u = f.clone().sub(h).normalize(), off = k.clone().sub(h); off.addScaledVector(u, -off.dot(u)); if (off.length() > 0.03) this.kneeDir[s] = off.normalize(); }
    for (const s of ['Left', 'Right'] as const) { const a = this.rig.bindPos.get(`${s}ForeArm`); if (a) this.armBind[s] = Math.atan2(-a.y, Math.abs(a.x)) * 180 / Math.PI; }   // ForeArm's offset from Arm in the bind pose
    this.buildHair();
  }

  private buildHair(): void {
    const r = this.rig; const col: Collider[] = [
      { bone: 'Head', offset: new Vector3(0, 0.09, 0.0), radius: 0.095 }, { bone: 'Head', offset: new Vector3(0, 0.04, 0.06), radius: 0.075 },   // skull and face: hair never falls through them { bone: 'Spine2', offset: new Vector3(0, 0.0, 0.02), radius: 0.13 }, { bone: 'Spine1', offset: new Vector3(0, 0.0, 0.03), radius: 0.12 },
      { bone: 'LeftShoulder', offset: new Vector3(0.09, 0.0, 0.0), radius: 0.06 }, { bone: 'RightShoulder', offset: new Vector3(-0.09, 0.0, 0.0), radius: 0.06 },
    ];
    const chain = (prefix: string, count: number): string[] => { const l = ['Head']; for (let i = 1; i <= count; i++) l.push(`${prefix}${i}`); l.push(`${prefix}End`); return l.filter((n) => n === 'Head' || r.has(n)); };
    // Head is only the anchor; the chain proper starts at the first hair bone
    for (const [prefix, count, params] of [['HairPony', 4, { stiffness: 14, damping: 4.0, gravity: 0.35, inertia: 1 }], ['HairLockL', 3, { stiffness: 60, damping: 9, gravity: 0.0, inertia: 0.8 }], ['HairLockR', 3, { stiffness: 60, damping: 9, gravity: 0.0, inertia: 0.8 }]] as const) {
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

  update(dt: number): void {
    dt = Math.min(dt, 0.1); this.tick(dt); const rig = this.rig, st = this.style, t = this.time, n = this.n as Record<string, Noise>;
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
    if (st.tremble > 0.001 && !st.grip) {
      const env = st.tremble * (0.55 + 0.45 * n.tr1!.at(t * 0.9)), w1 = Math.sin(t * 47) , w2 = Math.sin(t * 61 + 1.3), w3 = Math.sin(t * 39 + 2.1);
      for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) { rig.add(`${S}Hand`, w1 * 1.6 * env, w2 * 1.0 * env, sg * w3 * 1.4 * env); rig.add(`${S}ForeArm`, 0, w2 * 0.9 * env, 0); rig.add(`${S}Arm`, w3 * 0.6 * env, 0, w1 * 0.5 * env); rig.add(`${S}Shoulder`, 0, 0, w2 * 0.35 * env); }
      rig.add('Head', w1 * 0.25 * env, w3 * 0.3 * env, w2 * 0.2 * env);
    }
    // ---- micro movement and head look
    const yawIdle = n.head!.at(t) * 3.2 + n.head!.at(t * 2.3 + 5) * 1.0, pitchIdle = n.headp!.at(t) * 1.6, roll = n.neck!.at(t + 3) * 1.1;
    let yaw = yawIdle, pitch = pitchIdle;
    if (this.gaze) {
      const hp = rig.worldPos('Head', this._v), r = rig.root; const lp = r.worldToLocal(this.gaze.clone()), hl = r.worldToLocal(hp.clone());
      const dx = lp.x - hl.x, dy = lp.y - hl.y, dz = lp.z - hl.z; const ty = Math.atan2(dx, dz) * 180 / Math.PI, tp = -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI - (st.headBind ?? 0);
      yaw = yaw * (1 - this.gazeWeight) + clamp(ty, -75, 75) * this.gazeWeight; pitch = pitch * (1 - this.gazeWeight) + clamp(tp, -35, 30) * this.gazeWeight;
    }
    this.look.yaw = damp(this.look.yaw, this.look.vy, yaw, 5.5, dt); this.look.pitch = damp(this.look.pitch, this.look.vp, pitch, 6.5, dt);
    const ly = this.look.yaw, lp2 = this.look.pitch + st.headDown;
    // a big turn is shared by the whole spine (people turn the shoulders and back too), so the head never twists far past the chest
    rig.add('Spine', 0, ly * 0.07, 0); rig.add('Spine1', 0, ly * 0.10, 0); rig.add('Spine2', 0, ly * 0.14, 0); rig.add('Neck', lp2 * 0.35, ly * 0.26, roll * 0.5); rig.add('Head', lp2 * 0.65, ly * 0.43, roll * 0.5);
    // ---- legs: feet stay planted, the pelvis moves over them (or, once she moves, the gait takes the whole body)
    rig.update();
    const root = rig.root; const pole = this._w;
    this.gaitV += (this.speed - this.gaitV) * (1 - Math.exp(-dt / 0.18)); this.gaitW += (smoothstep(0.03, 0.4, this.gaitV) - this.gaitW) * (1 - Math.exp(-dt / 0.12));
    if (this.gaitW > 0.002) {
      this.gaitPhase = advancePhase(this.gaitPhase, dt, this.gaitV);
      const foot = { Left: this.footTarget.Left.clone(), Right: this.footTarget.Right.clone() }; foot.Left.x += st.stance; foot.Right.x -= st.stance;
      poseGait({ rig, root, foot, armBind: this.armBind, noArms: !!st.grip, kneeDir: this.kneeDir, toeOut: st.toeOut ?? this.toeOutDeg, layer: true }, this.gaitPhase, this.gaitV, { weight: this.gaitW, style: { ...styleFor(this.gaitV), ...st.gait } });
    } else {
    for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
      const tgt = this.footTarget[S].clone(); tgt.x += sg * st.stance; root.localToWorld(tgt);
      const kd = this.kneeDir[S]; if (kd) pole.copy(kd); else pole.set(sg * 0.18, 0, 1); root.localToWorld(pole); pole.sub(root.getWorldPosition(new Vector3())).normalize();
      solveLeg(rig, S, tgt, pole, sg * (st.toeOut ?? this.toeOutDeg));
    }
    }
    // ---- hair last: it follows the head and body as they ended up this frame
    if (this.hasHairChains) for (const c of this.hair) c.update(dt);
  }
}
