/**
 * The deformation test scenarios: the poses that show whether a rigged body still reads as flesh (volume at the joints, no collapsed elbows, no hands
 * through the body) or as a mannequin. They are plain functions of the rig, so the look-dev viewer, a unit test and the game can all pose a character the
 * same way. Contact poses (hands joined, arms folded, hands on the face) are solved with two-bone IK to targets measured from the mesh itself, so they fit
 * every state of the character without hand-tuned numbers.
 */
import { Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';
import type { RigBones } from './RigBones';
import { solveLeg, solveTwoBone } from './LegIK';
import { advancePhase, poseGait } from './Gait';

export interface BodyDims {
  /** how far forward the body's front surface is at height y, near the midline (metres, character frame) */
  frontAt(y: number, halfWidth?: number): number;
  /** body midline x */ cx: number;
}
export interface ScenarioCtx { rig: RigBones; root: Object3D; armBind: { Left: number; Right: number }; body: BodyDims; t: number; dt: number; foot: { Left: Vector3; Right: Vector3 };
  /** the arms are held on a prop (the chainsaw): scenarios may move the torso and legs, the shoulder-to-fingers chain stays as it is */ noArms?: boolean }
export interface Scenario { label: string; /** seconds of simulated time before the pose is final (dynamic scenarios) */ duration?: number; pose(c: ScenarioCtx): void }

/** Measure the bind-pose mesh (LOD0) for the numbers the contact poses need. */
export function measureBody(root: Object3D, rig: RigBones): BodyDims {
  let g: BufferGeometry | null = null; root.traverse((o) => { if (o.name === 'LOD0' && (o as Mesh).isMesh) g = (o as Mesh).geometry; });
  const cx = rig.bindPos.get('Hips')?.x ?? 0; const P = g ? (g as BufferGeometry).getAttribute('position') : null;
  return { cx, frontAt(y, hw = 0.08) { if (!P) return 0.1; let z = -9; for (let i = 0; i < P.count; i++) { if (Math.abs(P.getY(i) - y) < 0.02 && Math.abs(P.getX(i) - cx) < hw) z = Math.max(z, P.getZ(i)); } return z < -8 ? 0.1 : z; } };
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SG = { Left: 1, Right: -1 } as const; const SIDES = ['Left', 'Right'] as const;

/** Raise an upper arm: first level it with the ground (undo the bind droop), then `up` degrees above horizontal. */
function raise(c: ScenarioCtx, S: 'Left' | 'Right', up: number): void { if (up > 80) c.rig.add(`${S}Shoulder`, 0, 0, SG[S] * (up - 80) * 0.28); c.rig.add(`${S}Arm`, 0, 0, SG[S] * (c.armBind[S] + up)); }   // above shoulder height the collarbone lifts too
function forward(c: ScenarioCtx, S: 'Left' | 'Right', deg: number): void { raise(c, S, 0); c.rig.add(`${S}Arm`, 0, -SG[S] * deg, 0); }
function curl(c: ScenarioCtx, S: 'Left' | 'Right', k: number): void { const sg = SG[S]; for (const F of ['Index', 'Middle', 'Ring', 'Pinky']) for (let j = 1; j <= 3; j++) c.rig.add(`${S}Hand${F}${j}`, 0, 0, -sg * [75, 85, 55][j - 1]! * k); for (let j = 1; j <= 3; j++) c.rig.add(`${S}HandThumb${j}`, [8, 14, 10][j - 1]! * (0.5 + k), 0, 0); }

/** Put the wrist on `target` (character frame), elbow toward `pole`, and aim the hand's fingers at `aimAt`, palm rolled by `roll` degrees. */
function reach(c: ScenarioCtx, S: 'Left' | 'Right', target: Vector3, pole: Vector3, aimAt: Vector3, roll: number): void {
  const r = c.rig, root = c.root; const p = pole.clone().transformDirection(root.matrixWorld);
  // this character's arms are short (shoulder to wrist ~0.30 m): a target out of reach is pulled in along the line from the shoulder, so the hand gets as close as it can
  const sh = root.worldToLocal(r.worldPos(`${S}Arm`, new Vector3())), reachLen = r.bindPos.get(`${S}ForeArm`)!.length() + r.bindPos.get(`${S}Hand`)!.length(), off = target.clone().sub(sh); if (off.length() > reachLen * 0.97) target = sh.clone().addScaledVector(off.normalize(), reachLen * 0.97);
  const t = root.localToWorld(target.clone());
  solveTwoBone(r, `${S}Arm`, `${S}ForeArm`, `${S}Hand`, t, p); r.add(`${S}Hand`, roll * SG[S], 0, 0);
  const child = r.has(`${S}HandMiddle2`) ? `${S}HandMiddle2` : `${S}Hand`; if (child !== `${S}Hand`) { const w = r.worldPos(`${S}Hand`, new Vector3()); r.aim(`${S}Hand`, child, root.localToWorld(aimAt.clone()).sub(w)); }
}

/** Standing legs: feet where the bind pose has them, the pelvis free to move. */
function plantFeet(c: ScenarioCtx, lift: { Left?: Vector3; Right?: Vector3 } = {}, yaw = 0): void {
  for (const S of SIDES) { const sg = SG[S], tgt = c.foot[S].clone().add(lift[S] ?? new Vector3()); c.root.localToWorld(tgt); const pole = new Vector3(sg * 0.15, 0, 1).transformDirection(c.root.matrixWorld); solveLeg(c.rig, S, tgt, pole, sg * yaw); }
}
const spine = (c: ScenarioCtx, x: number, y: number, z: number): void => { c.rig.add('Spine', x * 0.36, y * 0.36, z * 0.36); c.rig.add('Spine1', x * 0.34, y * 0.34, z * 0.34); c.rig.add('Spine2', x * 0.30, y * 0.30, z * 0.30); };

/**
 * Locomotion at root speed `v` (m/s): the root travels, the gait (Gait.ts) poses the whole body. The gait's own speed follows the root's with a short lag, so a sudden stop
 * settles over a few steps' worth of motion instead of freezing mid-stride. State lives in root.userData (reset when t = 0).
 */
function locomote(c: ScenarioCtx, v: number, extraLean = 0): void {
  const u = c.root.userData as { s?: number; ph?: number; gv?: number };
  if (c.t < 1e-9) { u.s = 0; u.ph = 0; u.gv = 0; }
  u.s = (u.s ?? 0) + v * c.dt; u.gv = (u.gv ?? 0) + (v - (u.gv ?? 0)) * (1 - Math.exp(-c.dt / 0.18)); u.ph = advancePhase(u.ph ?? 0, c.dt, u.gv); c.root.position.z = u.s;
  poseGait({ rig: c.rig, root: c.root, foot: c.foot, armBind: c.armBind, noArms: c.noArms }, u.ph, u.gv, { weight: smooth(0.02, 0.5, u.gv), extraLean });
}

export const SCENARIOS: Record<string, Scenario> = {
  'arms-raised': { label: 'arms raised overhead', pose: (c) => { for (const S of SIDES) { raise(c, S, 100); curl(c, S, 0.15); } plantFeet(c); } },
  'arms-forward': { label: 'arms forward', pose: (c) => { for (const S of SIDES) { forward(c, S, 90); curl(c, S, 0.2); } plantFeet(c); } },
  'arms-lowered': { label: 'arms lowered', pose: (c) => { for (const S of SIDES) { c.rig.add(`${S}Arm`, 0, 0, -SG[S] * (85 - c.armBind[S])); curl(c, S, 0.25); } plantFeet(c); } },
  'elbows-bent': { label: 'elbows fully bent', pose: (c) => { for (const S of SIDES) { const sg = SG[S]; forward(c, S, 35); c.rig.add(`${S}Arm`, 0, 0, -sg * 45); c.rig.add(`${S}ForeArm`, 0, -sg * 145, 0); curl(c, S, 0.4); } plantFeet(c); } },
  'hands-joined': { label: 'hands joined at the chest', pose: (c) => { const y = 1.30, z = c.body.frontAt(y) + 0.05, cx = c.body.cx;
      for (const S of SIDES) { const sg = SG[S]; reach(c, S, new Vector3(cx + sg * 0.035, y, z), new Vector3(sg * 0.7, -1, -0.2), new Vector3(cx - sg * 0.03, y + 0.02, z + 0.10), 70); curl(c, S, 0.3); } plantFeet(c); } },
  'fingers-interlocked': { label: 'fingers interlocked (approximate: fingers curl, they do not weave)', pose: (c) => { const y = 1.28, z = c.body.frontAt(y) + 0.06, cx = c.body.cx;
      for (const S of SIDES) { const sg = SG[S]; reach(c, S, new Vector3(cx + sg * 0.05, y, z), new Vector3(sg * 0.7, -1, -0.2), new Vector3(cx - sg * 0.02, y - 0.015, z + 0.10), 78); curl(c, S, 0.55); } plantFeet(c); } },
  'arms-folded': { label: 'arms folded (short arms: forearms stacked across the lower chest, hands at the midline)', pose: (c) => { const cx = c.body.cx; const yl = 1.215, yr = 1.275;
      reach(c, 'Left', new Vector3(cx - 0.025, yl, c.body.frontAt(yl) + 0.04), new Vector3(0.3, -1, 0.0), new Vector3(cx - 0.12, yl - 0.005, c.body.frontAt(yl) + 0.05), 88);
      reach(c, 'Right', new Vector3(cx + 0.025, yr, c.body.frontAt(yr) + 0.075), new Vector3(-0.3, -1, 0.2), new Vector3(cx + 0.12, yr - 0.005, c.body.frontAt(yr) + 0.08), 88); curl(c, 'Left', 0.2); curl(c, 'Right', 0.2); plantFeet(c); } },
  'hands-on-face': { label: 'hands on the face', pose: (c) => { const cx = c.body.cx, y = 1.455, z = c.body.frontAt(1.5, 0.05) - 0.03;
      for (const S of SIDES) { const sg = SG[S]; reach(c, S, new Vector3(cx + sg * 0.062, y, z), new Vector3(sg * 0.9, -0.6, -0.2), new Vector3(cx + sg * 0.03, y + 0.12, z + 0.01), 100); curl(c, S, 0.12); } c.rig.add('Head', 4, 0, 0); plantFeet(c); } },
  'torso-forward': { label: 'torso bent forward', pose: (c) => { spine(c, 58, 0, 0); c.rig.add('Neck', -12, 0, 0); c.rig.add('Head', -10, 0, 0); for (const S of SIDES) c.rig.add(`${S}Arm`, 0, 0, -SG[S] * (80 - c.armBind[S])); plantFeet(c); } },
  'torso-back': { label: 'torso bent back', pose: (c) => { spine(c, -34, 0, 0); c.rig.add('Neck', 12, 0, 0); for (const S of SIDES) c.rig.add(`${S}Arm`, 0, 0, -SG[S] * (80 - c.armBind[S])); plantFeet(c); } },
  'torso-side': { label: 'torso bent sideways', pose: (c) => { spine(c, 0, 0, 30); c.rig.add('Neck', 0, 0, -8); for (const S of SIDES) c.rig.add(`${S}Arm`, 0, 0, -SG[S] * (80 - c.armBind[S])); plantFeet(c); } },
  'squat': { label: 'squat', pose: (c) => { const h = c.rig.get('Hips'); h.position.y -= 0.40; h.position.z -= 0.08; spine(c, 24, 0, 0); for (const S of SIDES) { forward(c, S, 60); curl(c, S, 0.2); } plantFeet(c, {}, 8); } },
  'walk': { label: 'walk (full-body gait: short step, arm swing against the legs, pelvis and shoulders turning, lean)', duration: 5, pose: (c) => locomote(c, 0.95 * smooth(0, 0.8, c.t)) },
  'run': { label: 'run', duration: 4, pose: (c) => locomote(c, 3.4 * smooth(0, 1.2, c.t)) },
  /** Dynamic: accelerate to a run, then stop dead. The root moves, so the soft tissue gets real accelerations (jiggle on the start, overshoot and settle after the stop). */
  'run-stop': { label: 'run, then a sudden stop', duration: 2.8, pose: (c) => {
      const t = c.t, v = 3.4 * smooth(0, 1.1, t) * (t < 2.0 ? 1 : 1 - smooth(2.0, 2.1, t)), bump = t > 2.0 ? Math.sin(Math.min(1, (t - 2.0) / 0.4) * Math.PI) : 0;   // the trunk pitches forward as she checks herself
      locomote(c, v, 8 * bump); } },
};

/** Apply a scenario for the rig at its current state (call `rig.reset()` first). */
export function applyScenario(name: string, c: ScenarioCtx): void {
  const s = SCENARIOS[name]; if (!s) throw new Error(`no scenario "${name}"`); s.pose(c);
  if (c.noArms) for (const [n, b] of c.rig.bones) if (/^(Left|Right)(Shoulder|Arm|ForeArm|ForeArmTwist|Hand)/.test(n)) b.quaternion.copy(c.rig.bindQuat.get(n)!);
  c.rig.update();
}
