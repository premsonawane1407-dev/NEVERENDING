import { describe, expect, it } from 'vitest';
import { Bone, Group, Quaternion, Vector3 } from 'three';
import { Noise } from '../../src/characters/animation/Noise';
import { RigBones } from '../../src/characters/animation/RigBones';
import { solveLeg, solveTwoBone } from '../../src/characters/animation/LegIK';
import { advancePhase, gaitTerms, poseGait, RUN, stepLength, styleFor, WALK } from '../../src/characters/animation/Gait';
import { rotationVector } from '../../src/characters/realism/Correctives';

/** A minimal Mixamo-named skeleton (T-pose arms, straight legs 0.82 m, toes forward) to exercise the animation code without a GLB. */
function makeRig(): { root: Group; rig: RigBones; foot: { Left: Vector3; Right: Vector3 } } {
  const root = new Group(); const mk = (name: string, parent: Bone | Group, x: number, y: number, z: number): Bone => { const b = new Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b; };
  const hips = mk('Hips', root, 0, 0.92, 0), sp = mk('Spine', hips, 0, 0.1, 0), sp1 = mk('Spine1', sp, 0, 0.12, 0), sp2 = mk('Spine2', sp1, 0, 0.12, 0), neck = mk('Neck', sp2, 0, 0.15, 0); mk('Head', neck, 0, 0.1, 0);
  for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
    const sh = mk(`${S}Shoulder`, sp2, sg * 0.03, 0.1, 0), arm = mk(`${S}Arm`, sh, sg * 0.1, 0, 0), fore = mk(`${S}ForeArm`, arm, sg * 0.28, 0, 0); mk(`${S}Hand`, fore, sg * 0.25, 0, 0);
    const up = mk(`${S}UpLeg`, hips, sg * 0.09, -0.04, 0), leg = mk(`${S}Leg`, up, 0, -0.42, 0), foot = mk(`${S}Foot`, leg, 0, -0.40, 0); mk(`${S}ToeBase`, foot, 0, -0.05, 0.12);
  }
  root.updateMatrixWorld(true); const rig = new RigBones(root);
  const f = (S: string): Vector3 => rig.worldPos(`${S}Foot`, new Vector3());
  return { root, rig, foot: { Left: f('Left'), Right: f('Right') } };
}
const world = (rig: RigBones, n: string): Vector3 => rig.worldPos(n, new Vector3());

describe('Noise', () => {
  it('is deterministic and bounded to [-1, 1]', () => {
    const a = new Noise(7, 0.4), b = new Noise(7, 0.4); let mx = 0;
    for (let t = 0; t < 200; t += 0.137) { expect(a.at(t)).toBe(b.at(t)); mx = Math.max(mx, Math.abs(a.at(t))); }
    expect(mx).toBeLessThanOrEqual(1.0001); expect(mx).toBeGreaterThan(0.3);
  });
});

describe('two-bone IK', () => {
  it('reaches a target within reach and keeps both bone lengths', () => {
    const { rig } = makeRig(); const l1 = rig.bindPos.get('LeftLeg')!.length(), l2 = rig.bindPos.get('LeftFoot')!.length();
    const target = new Vector3(0.2, 0.25, 0.35); const r = solveTwoBone(rig, 'LeftUpLeg', 'LeftLeg', 'LeftFoot', target, new Vector3(0, 0, 1));
    expect(r.stretched).toBe(false);
    expect(world(rig, 'LeftFoot').distanceTo(target)).toBeLessThan(1e-4);
    expect(world(rig, 'LeftUpLeg').distanceTo(world(rig, 'LeftLeg'))).toBeCloseTo(l1, 5); expect(world(rig, 'LeftLeg').distanceTo(world(rig, 'LeftFoot'))).toBeCloseTo(l2, 5);
    expect(world(rig, 'LeftLeg').z).toBeGreaterThan(0.1);   // the knee bent toward the pole (forward)
  });
  it('straightens, without stretching, when the target is out of reach', () => {
    const { rig } = makeRig(); const r = solveTwoBone(rig, 'LeftUpLeg', 'LeftLeg', 'LeftFoot', new Vector3(0, -3, 0), new Vector3(0, 0, 1));
    expect(r.stretched).toBe(true); const hip = world(rig, 'LeftUpLeg'), end = world(rig, 'LeftFoot'); expect(hip.distanceTo(end)).toBeCloseTo(0.82, 3);
  });
  it('keeps the foot flat with the requested toe-out and pitch', () => {
    const { rig } = makeRig(); solveLeg(rig, 'Left', new Vector3(0.1, 0.2, 0.2), new Vector3(0, 0, 1), 10, 20);
    const q = rig.get('LeftFoot').getWorldQuaternion(new Quaternion()); const fwd = new Vector3(0, 0, 1).applyQuaternion(q);
    expect(Math.atan2(fwd.x, fwd.z) * 180 / Math.PI).toBeGreaterThan(5);   // yawed outward
    expect(fwd.y).toBeLessThan(-0.2);                                       // 20 degrees toes-down
  });
});

describe('rotationVector', () => {
  it('is zero at rest and equals axis * angle for a single rotation', () => {
    const { rig } = makeRig(); const v = rotationVector(rig, 'LeftArm', [0, 0, 0]); expect(Math.hypot(...v)).toBeLessThan(1e-9);
    rig.add('LeftArm', 0, 0, 40); const w = rotationVector(rig, 'LeftArm', [0, 0, 0]); expect(w[2]).toBeCloseTo(40, 3);   // degrees expect(Math.abs(w[0]) + Math.abs(w[1])).toBeLessThan(1e-6);
  });
});

describe('gait timing', () => {
  it('has a short step that grows with speed, capped', () => {
    expect(stepLength(0.9)).toBeGreaterThan(0.35); expect(stepLength(0.9)).toBeLessThan(0.5); expect(stepLength(1.4)).toBeGreaterThan(stepLength(0.9)); expect(stepLength(9)).toBeLessThanOrEqual(0.8);
  });
  it('completes one stride in 2 steps worth of time', () => {
    const v = 1.0, T = 2 * stepLength(v) / v; let ph = 0; const dt = 1 / 240; for (let t = 0; t < T / 2; t += dt) ph = advancePhase(ph, dt, v);
    expect(ph).toBeCloseTo(0.5, 2);
  });
  it('blends from the walk style to the run style with speed', () => {
    expect(styleFor(0.9).stance).toBeCloseTo(WALK.stance, 6); expect(styleFor(3.5).stance).toBeCloseTo(RUN.stance, 6); const mid = styleFor(2.35).stance; expect(mid).toBeLessThan(WALK.stance); expect(mid).toBeGreaterThan(RUN.stance);
  });
  it('does not skate: a planted foot moves back exactly as fast as the body moves forward, and heel strikes are one step apart', () => {
    for (const v of [0.6, 0.95, 1.4]) {
      const st = styleFor(v), step = stepLength(v), T = 2 * step / v, eps = 1e-3;
      for (const ph of [0.1, 0.25, 0.4]) {   // inside the stance of the left foot
        const a = gaitTerms(ph, v).left.dz, b = gaitTerms(ph + eps, v).left.dz; expect((b - a) / (eps * T)).toBeCloseTo(-v, 2);
      }
      const t0 = gaitTerms(0, v); expect(t0.left.dz - t0.right.dz).toBeCloseTo(step, 5); expect(st.stance).toBeGreaterThan(0.5);
    }
  });
  it('lifts only the swinging foot, and by a small clearance', () => {
    const v = 0.95; let peak = 0; for (let ph = 0; ph < 1; ph += 0.01) { const g = gaitTerms(ph, v); peak = Math.max(peak, g.left.lift); if (ph < 0.5) expect(g.left.lift).toBeLessThan(0.1); }
    expect(peak).toBeGreaterThan(0.05); expect(peak).toBeLessThan(0.16);
  });
});

describe('whole-body gait pose', () => {
  const ctx = (m: ReturnType<typeof makeRig>) => ({ rig: m.rig, root: m.root, foot: m.foot, armBind: { Left: 0, Right: 0 } });
  const at = (m: ReturnType<typeof makeRig>, ph: number, v: number, weight = 1): void => { m.rig.reset(); m.rig.update(); poseGait(ctx(m), ph, v, { weight }); };

  it('weight 0 leaves the standing pose alone', () => {
    const m = makeRig(); const hips = world(m.rig, 'Hips').clone(); const lf = world(m.rig, 'LeftFoot').clone(); at(m, 0.37, 1, 0);
    expect(world(m.rig, 'Hips').distanceTo(hips)).toBeLessThan(1e-4); expect(world(m.rig, 'LeftFoot').distanceTo(lf)).toBeLessThan(1e-3);
  });
  it('never overstretches a leg and keeps the planted foot on the ground', () => {
    const m = makeRig(); const L = 0.82; let lowest = 9, highest = -9;
    for (let ph = 0; ph < 1; ph += 0.02) {
      at(m, ph, 0.95); for (const S of ['Left', 'Right']) { const d = world(m.rig, `${S}UpLeg`).distanceTo(world(m.rig, `${S}Foot`)); expect(d).toBeLessThanOrEqual(L + 1e-3); }
      const h = world(m.rig, 'Hips').y; lowest = Math.min(lowest, h); highest = Math.max(highest, h);
      const stanceFoot = ph < 0.3 ? 'LeftFoot' : ph > 0.55 && ph < 0.8 ? 'RightFoot' : null; if (stanceFoot) expect(world(m.rig, stanceFoot).y).toBeLessThan(m.foot.Left.y + 0.03);
    }
    expect(highest - lowest).toBeGreaterThan(0.015); expect(highest - lowest).toBeLessThan(0.07);   // the pelvis bobs a few centimetres
  });
  it('swings each arm against the opposite leg', () => {
    const m = makeRig(); const fwd = (S: string): number => world(m.rig, `${S}Hand`).z - world(m.rig, `${S}Shoulder`).z;
    at(m, 0.0, 1.2); const l0 = fwd('Left'), r0 = fwd('Right'); at(m, 0.5, 1.2); const l5 = fwd('Left'), r5 = fwd('Right');
    expect(l0 * r0).toBeLessThan(0); expect(l5 * r5).toBeLessThan(0); expect(l0 * l5).toBeLessThan(0);   // opposite arms opposite, and each arm changes direction over a step
    at(m, 0.0, 1.2); expect(world(m.rig, 'LeftFoot').z).toBeGreaterThan(world(m.rig, 'RightFoot').z); expect(l0).toBeLessThan(0);   // left foot forward, left arm back
  });
  it('turns the pelvis and the shoulders against each other and keeps the head more level than the chest', () => {
    const m = makeRig(); at(m, 0.0, 1.2);
    const yawOf = (n: string): number => { const d = world(m.rig, `Left${n}`).sub(world(m.rig, `Right${n}`)); return Math.atan2(-d.z, d.x) * 180 / Math.PI; };
    const pelvis = yawOf('UpLeg'), shoulders = yawOf('Shoulder'); expect(pelvis * shoulders).toBeLessThan(0); expect(Math.abs(shoulders)).toBeGreaterThan(2);
    const headFwd = new Vector3(0, 0, 1).applyQuaternion(m.rig.get('Head').getWorldQuaternion(new Quaternion())), chestFwd = new Vector3(0, 0, 1).applyQuaternion(m.rig.get('Spine2').getWorldQuaternion(new Quaternion()));
    expect(Math.abs(Math.atan2(headFwd.x, headFwd.z))).toBeLessThan(Math.abs(Math.atan2(chestFwd.x, chestFwd.z)));
  });
  it('leans the trunk forward when moving, and more when running', () => {
    const m = makeRig(); const lean = (): number => { const d = world(m.rig, 'Head').sub(world(m.rig, 'Hips')); return Math.atan2(d.z, d.y) * 180 / Math.PI; };
    at(m, 0.3, 0.9); const w = lean(); at(m, 0.3, 3.4); const r = lean(); expect(w).toBeGreaterThan(1); expect(r).toBeGreaterThan(w + 2);
  });
  it('holds the arms still on a prop (noArms)', () => {
    const m = makeRig(); m.rig.reset(); m.rig.update(); const rel = (): number => world(m.rig, 'LeftHand').distanceTo(world(m.rig, 'LeftShoulder')); const before = rel(); poseGait({ ...ctx(m), noArms: true }, 0.5, 1.2, { weight: 1 });
    // the whole trunk moves, but the arm chain stays rigid with it: the hand does not swing about the shoulder
    expect(rel()).toBeCloseTo(before, 5);
  });
});
