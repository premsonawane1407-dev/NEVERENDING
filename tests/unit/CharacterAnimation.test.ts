import { describe, expect, it } from 'vitest';
import { Bone, Group, Quaternion, Vector3 } from 'three';
import { Noise } from '../../src/characters/animation/Noise';
import { RigBones } from '../../src/characters/animation/RigBones';
import { solveLeg, solveTwoBone } from '../../src/characters/animation/LegIK';
import { advancePhase, gaitTerms, legTiming, poseGait, RUN, stepLength, styleFor, WALK, type GaitStyle } from '../../src/characters/animation/Gait';
import { paceFactor } from '../../src/characters/encounter/Sighting';
import { CHAINSAW, CRYING, HUNTER, HumanAnimator, WEEPER } from '../../src/characters/animation/HumanAnimator';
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
  /** the yaw of the toes (ToeBase - Foot) in the character's own frame: 0 = straight ahead, + = toward her left */
  const toeYaw = (root: Group, rig: RigBones, S: 'Left' | 'Right'): number => { const d = world(rig, `${S}ToeBase`).sub(world(rig, `${S}Foot`)); d.applyQuaternion(root.getWorldQuaternion(new Quaternion()).invert()); return Math.atan2(d.x, d.z) * 180 / Math.PI; };
  it('turns the foot with the character, not with the world (she walks in every direction)', () => {
    for (const heading of [0, 1.2, 3.0, -2.2]) {
      const { root, rig } = makeRig(); root.rotation.y = heading; root.updateMatrixWorld(true);
      const tg = new Vector3(0.1, 0.0, 0.1).applyQuaternion(root.getWorldQuaternion(new Quaternion())).add(root.position);
      solveLeg(rig, 'Left', tg, new Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new Quaternion())), 0);
      expect(toeYaw(root, rig, 'Left')).toBeCloseTo(0, 0);       // toes straight ahead at every heading
      solveLeg(rig, 'Left', tg, new Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new Quaternion())), 10);
      expect(toeYaw(root, rig, 'Left')).toBeCloseTo(10, 0);      // and a requested toe-out is relative to her heading too
    }
  });
  it('points the toes exactly where asked even when the model\'s own foot bone is turned in its bind pose', () => {
    const root = new Group(); const mk = (name: string, parent: Bone | Group, x: number, y: number, z: number): Bone => { const b = new Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b; };
    const hips = mk('Hips', root, 0, 0.92, 0), up = mk('LeftUpLeg', hips, 0.09, -0.04, 0), leg = mk('LeftLeg', up, 0, -0.42, 0), foot = mk('LeftFoot', leg, 0, -0.40, 0);
    foot.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 8 * Math.PI / 180);              // a foot bone that points 8 degrees outward in the bind pose
    const toe = mk('LeftToeBase', foot, 0, -0.05, 0.12); toe.position.applyQuaternion(foot.quaternion);
    root.updateMatrixWorld(true); const rig = new RigBones(root);
    solveLeg(rig, 'Left', new Vector3(0.1, 0.0, 0.1), new Vector3(0, 0, 1), 0);
    expect(Math.abs(toeYaw(root, rig, 'Left'))).toBeLessThan(0.5);
  });
  it('a walking gait: a planted foot points straight ahead, the swinging foot turns in only a little, and the knee always agrees with the foot (any heading)', () => {
    for (const heading of [0, 1.2, 3.0]) for (const ph of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.7, 0.8, 0.9]) {
      const { root, rig, foot } = makeRig(); root.rotation.y = heading; root.updateMatrixWorld(true); rig.update();
      poseGait({ rig, root, foot, armBind: { Left: 0, Right: 0 } }, ph, 1.3);
      for (const S of ['Left', 'Right'] as const) {
        const legPhase = S === 'Left' ? ph : (ph + 0.5) % 1, planted = legPhase < WALK.stance - 0.02, toe = toeYaw(root, rig, S);
        if (planted) expect(Math.abs(toe)).toBeLessThan(0.6);                                  // on the ground: exactly front
        expect(Math.abs(toe)).toBeLessThan(WALK.hipIn + 0.6);                                  // never more than the hip's own inward turn
        expect(toe * (S === 'Left' ? 1 : -1)).toBeLessThan(0.6);                              // and never toe-out: inward only
        const toLocal = (n: string): Vector3 => root.worldToLocal(world(rig, n)); const h = toLocal(`${S}UpLeg`), k = toLocal(`${S}Leg`), f = toLocal(`${S}Foot`);
        const u = f.clone().sub(h).normalize(), off = k.clone().sub(h); off.addScaledVector(u, -off.dot(u));
        expect(Math.abs(Math.atan2(off.x, off.z) * 180 / Math.PI - toe)).toBeLessThan(3.5);   // the knee points where the foot points: it does not collapse in or bow out
      }
    }
  });
  it('the swinging foot passes closer to the midline than the planted one, and the stance is a narrower track than standing', () => {
    const lat = (ph: number): { sw: number; pl: number } => { const { root, rig, foot } = makeRig(); poseGait({ rig, root, foot, armBind: { Left: 0, Right: 0 } }, ph, 1.3); return { sw: Math.abs(world(rig, 'LeftFoot').x), pl: Math.abs(world(rig, 'RightFoot').x) }; };
    const mid = lat(0.81);                       // the left foot is in mid-swing (leg phase 0.81 of 0.62..1)
    expect(mid.sw).toBeLessThan(mid.pl - 0.015);
    const standing = Math.abs(makeRig().foot.Left.x); expect(lat(0.3).pl).toBeLessThan(standing);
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
    expect(stepLength(0.9)).toBeGreaterThan(0.35); expect(stepLength(0.9)).toBeLessThan(0.5); expect(stepLength(1.4)).toBeGreaterThan(stepLength(0.9)); expect(stepLength(9)).toBeLessThanOrEqual(1.45);
    expect(stepLength(2)).toBeCloseTo(0.8, 6); expect(stepLength(1.999)).toBeCloseTo(stepLength(2.001), 2);   // no jump where the run's step length takes over
  });
  it('a run has a real cadence: 170 to 205 steps a minute from a jog to a sprint (not a shuffle of 5 steps a second)', () => {
    for (const v of [3, 3.5, 4, 4.5]) { const spm = 60 * v / stepLength(v); expect(spm).toBeGreaterThan(170); expect(spm).toBeLessThan(205); }
  });
  it('completes one stride in 2 steps worth of time', () => {
    const v = 1.0, T = 2 * stepLength(v) / v; let ph = 0; const dt = 1 / 240; for (let t = 0; t < T / 2; t += dt) ph = advancePhase(ph, dt, v);
    expect(ph).toBeCloseTo(0.5, 2);
  });
  it('blends from the walk style to the run style with speed', () => {
    expect(styleFor(0.9).stance).toBeCloseTo(WALK.stance, 6); expect(styleFor(3.4).stance).toBeCloseTo(RUN.stance, 6); const mid = styleFor(2.35).stance; expect(mid).toBeLessThan(WALK.stance); expect(mid).toBeGreaterThan(RUN.stance);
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

describe('the limp, the run, the pace', () => {
  const ctx = (m: ReturnType<typeof makeRig>, extra: object = {}) => ({ rig: m.rig, root: m.root, foot: m.foot, armBind: { Left: 0, Right: 0 }, ...extra });
  const limping = (limp: number, side = 1): GaitStyle => ({ ...styleFor(0.95), limp, limpSide: side });
  it('a limp is uneven in time: the bad leg is short on the ground, the sound leg long, the step onto the sound side comes early, and it fades with the gait weight and out in a run', () => {
    const even = legTiming(styleFor(0.95), 1, 0.95); expect(even.stance.Left).toBeCloseTo(even.stance.Right, 9); expect(even.offset).toBeCloseTo(0.5, 9); expect(even.k).toBe(0);
    const L = legTiming(limping(1, 1), 1, 0.95), R = legTiming(limping(1, -1), 1, 0.95);
    expect(L.stance.Left).toBeLessThan(L.stance.Right - 0.05); expect(L.offset).toBeLessThan(0.5); expect(R.stance.Right).toBeLessThan(R.stance.Left - 0.05); expect(R.offset).toBeGreaterThan(0.5);   // (mirrored for the other leg)
    expect(legTiming(limping(1), 0.5, 0.95).k).toBeCloseTo(0.5, 9); expect(legTiming(limping(1), 1, 3.5).k).toBeLessThan(0.35);
    for (const l of [L, R]) { const sl = l.stance.Left, sr = l.stance.Right; expect(Math.min(sl, sr)).toBeGreaterThan(0.5); expect(Math.max(sl, sr)).toBeLessThan(0.7); }   // still a walk: double support, never a flight phase
  });
  it('a limp does not skate: each foot moves back at exactly the body speed during its own stance, and the two step lengths differ', () => {
    const v = 0.95, T = 2 * stepLength(v) / v, eps = 1e-3, st = limping(1, 1), lt = legTiming(st, 1, v);
    for (const [name, S, off] of [['left', lt.stance.Left, 0], ['right', lt.stance.Right, lt.offset]] as const) for (const f of [0.2, 0.5, 0.75]) {
      const ph = off + S * f, a = gaitTerms(ph, v, 1, st)[name].dz, b = gaitTerms(ph + eps, v, 1, st)[name].dz; expect((b - a) / (eps * T)).toBeCloseTo(-v, 2);
    }
    const at = (ph: number): { l: number; r: number } => { const g = gaitTerms(ph, v, 1, st); return { l: g.left.dz, r: g.right.dz }; };
    const stepToSound = at(lt.offset).r - at(lt.offset).l, stepToBad = at(0).l - at(0).r;   // right heel strikes at the offset, the left one at 0
    expect(Math.abs(stepToSound - stepToBad)).toBeGreaterThan(0.03);
  });
  it('the bad foot swings low with the toes down and out in an arc; the sound foot does not', () => {
    // (peaks are the TOE's height: the ankle also rises with the heel)
    const v = 0.95, st = limping(1, 1); let badPeak = 0, goodPeak = 0, badPitch = 0, goodPitch = -9; const lt = legTiming(st, 1, v);
    for (let ph = 0; ph < 1; ph += 0.01) { const g = gaitTerms(ph, v, 1, st), g0 = gaitTerms(ph, v, 1, { ...st, limp: 0 }); badPeak = Math.max(badPeak, g.left.lift - 0.15 * Math.sin(Math.max(0, g.left.pitch) * Math.PI / 180)); goodPeak = Math.max(goodPeak, g.right.lift - 0.15 * Math.sin(Math.max(0, g.right.pitch) * Math.PI / 180)); badPitch = Math.max(badPitch, g.left.pitch); goodPitch = Math.max(goodPitch, g.right.pitch); void g0; }
    expect(badPeak).toBeLessThan(goodPeak * 0.8); void badPitch; void goodPitch;
    const midSwing = (S: number, off: number): number => off + S + (1 - S) * 0.5, tL = gaitTerms(midSwing(lt.stance.Left, 0), v, 1, st).left.pitch, tR = gaitTerms(midSwing(lt.stance.Right, lt.offset), v, 1, st).right.pitch;
    expect(tL).toBeGreaterThan(18); expect(tR).toBeLessThan(10);   // mid-swing: the bad foot trails with the toes pointing down, the sound one is flat
    const m = makeRig(); const lateral = (ph: number): number => { m.rig.reset(); m.rig.update(); poseGait(ctx(m), ph, v, { style: st }); return world(m.rig, 'LeftFoot').x - m.foot.Left.x; };
    let out = 0; for (let ph = 0; ph < 1; ph += 0.02) out = Math.max(out, lateral(ph)); expect(out).toBeGreaterThan(0.02);   // the bad (left) foot swings out past where it stands
  });
  it('a limp widens the sideways motion of the trunk and holds the head and trunk toward the bad side; nothing of the kind without a limp', () => {
    const v = 0.95, headX = (st: GaitStyle): number[] => { const xs: number[] = []; for (let ph = 0; ph < 1; ph += 0.02) { const m = makeRig(); m.rig.reset(); m.rig.update(); poseGait(ctx(m), ph, v, { style: st }); xs.push(world(m.rig, 'Head').x); } return xs; };
    const r = (xs: number[]): number => Math.max(...xs) - Math.min(...xs), mean = (xs: number[]): number => xs.reduce((p, q) => p + q, 0) / xs.length;
    const none = headX(limping(0)), left = headX(limping(1, 1)), right = headX(limping(1, -1));
    expect(r(left)).toBeGreaterThan(r(none) + 0.015); expect(mean(left) - mean(none)).toBeGreaterThan(0.01); expect(mean(right) - mean(none)).toBeLessThan(-0.01);   // (+x is her left)
    expect(Math.abs(mean(none))).toBeLessThan(0.004);
  });
  it('the bad side\'s arm is held in, the other swings wider', () => {
    const v = 0.95, swing = (st: GaitStyle, S: string): number => { let lo = 9, hi = -9; for (let ph = 0; ph < 1; ph += 0.05) { const m = makeRig(); m.rig.reset(); m.rig.update(); poseGait(ctx(m), ph, v, { style: st }); const z = world(m.rig, `${S}Hand`).z - world(m.rig, `${S}Shoulder`).z; lo = Math.min(lo, z); hi = Math.max(hi, z); } return hi - lo; };
    const st = limping(1, 1); expect(swing(st, 'Left')).toBeLessThan(swing(st, 'Right') * 0.75);
  });
  it('a run: forefoot landing under the body (no heel strike), a high heel kick, no overstretched leg, a pelvis that never jumps, and elbows near 90 degrees', () => {
    for (const v of [3.0, 3.8, 4.5]) {
      const st = styleFor(v), m = makeRig(); let hi = -9, lo = 9, prev: number | null = null, worst = 0, kick = 0;
      for (let ph = 0; ph < 1; ph += 0.005) {
        m.rig.reset(); m.rig.update(); poseGait(ctx(m), ph, v);
        for (const S of ['Left', 'Right']) { expect(world(m.rig, `${S}UpLeg`).distanceTo(world(m.rig, `${S}Foot`))).toBeLessThanOrEqual(0.82 + 1e-3); }
        const y = world(m.rig, 'Hips').y; hi = Math.max(hi, y); lo = Math.min(lo, y); if (prev !== null) worst = Math.max(worst, Math.abs(y - prev)); prev = y; kick = Math.max(kick, world(m.rig, 'LeftFoot').y - m.foot.Left.y);
      }
      expect(hi - lo).toBeGreaterThan(0.03); expect(hi - lo).toBeLessThan(0.14); expect(worst).toBeLessThan(0.012); expect(kick).toBeGreaterThan(0.16);   // (the pelvis moves 1.2 cm at most between phase steps of 1/200 of a stride)
      const g = gaitTerms(0, v); expect(g.left.pitch).toBeGreaterThanOrEqual(0); expect(g.left.dz).toBeLessThan(g.h * 0.8); expect(g.left.dz).toBeGreaterThan(0); void st;   // lands with the toes down, and not far ahead of the pelvis
      const t0 = gaitTerms(0.05, v).left.dz, tOff = gaitTerms(RUN.stance - 0.02, v).left.dz; expect(-tOff).toBeGreaterThan(t0 * 1.4);   // pushes off further behind than it lands in front
    }
    const elbow = (layer: boolean, v: number): number => { const m = makeRig(); m.rig.reset(); m.rig.update(); poseGait(ctx(m, layer ? { layer: true, elbowBase: 14 } : {}), 0.3, v); const s = world(m.rig, 'LeftArm'), e = world(m.rig, 'LeftForeArm'), h = world(m.rig, 'LeftHand'); return Math.acos(Math.max(-1, Math.min(1, e.clone().sub(s).normalize().dot(h.clone().sub(e).normalize())))) * 180 / Math.PI; };
    expect(elbow(true, 3.8)).toBeGreaterThan(60); expect(elbow(true, 0.95)).toBeLessThan(35); expect(elbow(false, 3.8)).toBeGreaterThan(60);   // (layered on a relaxed arm too: the idle elbow no longer caps the run's bend)
  });
  it('the hunter and the chainsaw woman keep their own walk but run like runners: their walking overrides do not cancel the heel kick or the lean', () => {
    for (const c of [HUNTER, CHAINSAW]) {
      const walk = styleFor(0.95, { ...WALK, ...c.gait }, { ...RUN, ...c.runGait }), run = styleFor(3.4, { ...WALK, ...c.gait }, { ...RUN, ...c.runGait });
      expect(walk.clearance).toBeLessThan(0.07); expect(run.clearance).toBeGreaterThan(0.15); expect(run.lean).toBeGreaterThan(walk.lean + 6); expect(run.stance).toBeLessThan(0.4); expect(walk.limp).toBeGreaterThan(0.5); expect(run.limp).toBeGreaterThan(0.5);
    }
  });
  it('pace wanders slowly, stays within its bounds, and is the same every time; no pace = a steady walk', () => {
    let lo = 9, hi = 0, sum = 0, n = 0; for (let t = 0; t < 60; t += 0.05) { const f = paceFactor(t, 0.13); lo = Math.min(lo, f); hi = Math.max(hi, f); sum += f; n++; expect(paceFactor(t, 0.13)).toBe(f); expect(paceFactor(t, 0)).toBe(1); }
    expect(lo).toBeGreaterThan(0.86); expect(hi).toBeLessThan(1.14); expect(hi - lo).toBeGreaterThan(0.15); expect(Math.abs(sum / n - 1)).toBeLessThan(0.03);
    for (let t = 0; t < 30; t += 0.05) expect(Math.abs(paceFactor(t + 0.05, 0.13) - paceFactor(t, 0.13))).toBeLessThan(0.02);   // slow: it never jerks
  });
});

/** The T-pose test rig with both arms bent up so the hands rest against the face (elbows low and in front, wrists beside the nose): the crying bind pose in miniature. */
function makeFaceRig(): ReturnType<typeof makeRig> {
  const m = makeRig();
  for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) { m.rig.get(`${S}ForeArm`).position.set(sg * 0.02, -0.2, 0.12); m.rig.get(`${S}Hand`).position.set(-sg * 0.12, 0.2, 0.05); }
  m.root.updateMatrixWorld(true); return { ...m, rig: new RigBones(m.root) };
}

describe('crying: hands pressed to the face', () => {
  const handInHead = (a: HumanAnimator, S: string): Vector3 => a.rig.get('Head').worldToLocal(world(a.rig, `${S}Hand`));
  const run = (a: HumanAnimator, secs: number, each?: () => void): void => { for (let i = 0; i < secs * 60; i++) { a.update(1 / 60); each?.(); } };
  it('keeps each wrist on the same spot of her head through sobbing, breathing and trembling, and never stretches an arm', () => {
    const m = makeFaceRig(), a = new HumanAnimator(m.root, 5); a.style = { ...CRYING }; a.update(1 / 60); m.rig.update();
    const start = { Left: handInHead(a, 'Left'), Right: handInHead(a, 'Right') }; const l1 = m.rig.bindPos.get('LeftForeArm')!.length(), l2 = m.rig.bindPos.get('LeftHand')!.length();
    let drift = 0, lo = 9, hi = -9; run(a, 12, () => { for (const S of ['Left', 'Right'] as const) drift = Math.max(drift, handInHead(a, S).distanceTo(start[S])); const y = world(m.rig, 'Head').y; lo = Math.min(lo, y); hi = Math.max(hi, y);
      expect(world(m.rig, 'LeftArm').distanceTo(world(m.rig, 'LeftForeArm'))).toBeCloseTo(l1, 4); expect(world(m.rig, 'LeftForeArm').distanceTo(world(m.rig, 'LeftHand'))).toBeCloseTo(l2, 4); });
    expect(drift).toBeLessThan(0.005);   // the hands press and release by a few millimetres, no more
    expect(hi - lo).toBeGreaterThan(0.002);   // ... while the body (and head) really moves with the heaves
  });
  it('turns the hands with the head, so the palms stay on her face', () => {
    const m = makeFaceRig(), a = new HumanAnimator(m.root, 2); a.style = { ...CRYING }; a.update(1 / 60); m.rig.update(); const rel = (): Quaternion => m.rig.get('Head').getWorldQuaternion(new Quaternion()).invert().multiply(m.rig.get('LeftHand').getWorldQuaternion(new Quaternion()));
    const q0 = rel(); let worst = 0; run(a, 8, () => { worst = Math.max(worst, q0.angleTo(rel()) * 180 / Math.PI); }); expect(worst).toBeLessThan(0.5);
  });
  it('blendTo: the hands come up to the face as one smooth movement, the arms keep their length, and a plain style assignment snaps instead', () => {
    const m = makeFaceRig(), a = new HumanAnimator(m.root, 6); expect(a.armIK).toBe(true);
    a.style = { ...WEEPER }; expect(a.faceW).toBe(0); a.update(1 / 60); m.rig.update();
    const l1 = m.rig.bindPos.get('LeftForeArm')!.length(), l2 = m.rig.bindPos.get('LeftHand')!.length(), d = (): number => world(m.rig, 'LeftHand').distanceTo(world(m.rig, 'Head'));
    const down = d(); a.blendTo({ ...CRYING }, 1.2); const seen: number[] = [], ws: number[] = [];
    run(a, 1.6, () => { seen.push(d()); ws.push(a.faceW); expect(world(m.rig, 'LeftArm').distanceTo(world(m.rig, 'LeftForeArm'))).toBeCloseTo(l1, 4); expect(world(m.rig, 'LeftForeArm').distanceTo(world(m.rig, 'LeftHand'))).toBeCloseTo(l2, 4); });
    expect(ws[ws.length - 1]).toBe(1); for (let i = 1; i < ws.length; i++) expect(ws[i]!).toBeGreaterThanOrEqual(ws[i - 1]! - 1e-9);   // faceW only rises
    expect(seen[0]!).toBeGreaterThan(down * 0.8); expect(seen[seen.length - 1]!).toBeLessThan(down * 0.6);   // the hand really travelled from beside her to her face
    let jump = 0; for (let i = 1; i < seen.length; i++) jump = Math.max(jump, Math.abs(seen[i]! - seen[i - 1]!)); expect(jump).toBeLessThan(0.03);   // no frame moves the hand more than 3 cm
    a.style = { ...WEEPER }; expect(a.faceW).toBe(0);   // an assignment is not a blend
  });
  it('ignores where she is told to look (her hands cover her eyes) and does not need the arms free to walk', () => {
    const mk = (gaze: boolean): HumanAnimator => { const m = makeFaceRig(), a = new HumanAnimator(m.root, 9); a.style = { ...CRYING }; if (gaze) { a.gaze = new Vector3(5, 1.5, 2); a.gazeWeight = 1; } run(a, 2); return a; };
    const q = (a: HumanAnimator): Quaternion => a.rig.get('Head').getWorldQuaternion(new Quaternion()); expect(q(mk(true)).angleTo(q(mk(false)))).toBeLessThan(1e-6);
    const m = makeFaceRig(), a = new HumanAnimator(m.root, 4); a.style = { ...CRYING }; a.update(1 / 60); m.rig.update(); const start = handInHead(a, 'Right'); a.speed = 1.0; let drift = 0; run(a, 6, () => { drift = Math.max(drift, handInHead(a, 'Right').distanceTo(start)); }); expect(drift).toBeLessThan(0.005);
  });
});
