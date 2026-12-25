import { describe, expect, it } from 'vitest';
import { Bone, Group, Vector3 } from 'three';
import { Crouch, CROUCH_CFG, type CrouchState } from '../../src/player/locomotion/Crouch';
import { Locomotion, wishFromKeys, wrapAngle, type Wish } from '../../src/player/locomotion/Locomotion';
import { PlayerController, type GroundSample, type GroundSampler } from '../../src/player/PlayerController';
import { CollisionWorld } from '../../src/physics/Collision2D';
import { HumanAnimator } from '../../src/characters/animation/HumanAnimator';
import { FootPlanter } from '../../src/characters/animation/FootPlanter';
import { RigBones } from '../../src/characters/animation/RigBones';

const DT = 1 / 120;
const C = CROUCH_CFG;

/** step the crouch on its own: `speed` m/s, shift `fast`, an overhang `headroom` m up */
function run(c: Crouch, seconds: number, speed = 0, fast = false, headroom = Infinity, each?: (c: Crouch) => void): Set<CrouchState> {
  const seen = new Set<CrouchState>(); for (let i = 0; i < Math.round(seconds / DT); i++) { seen.add(c.update(DT, speed, fast, headroom)); each?.(c); } return seen;
}

describe('crouch states and posture', () => {
  it('going down passes through CROUCH_ENTER to CROUCH_IDLE; the knees go first and the trunk a beat later', () => {
    const c = new Crouch(); run(c, 0.5); expect(c.state).toBe('STANDING_IDLE');
    c.toggle(); let kneesHalf = -1, trunkHalf = -1, t = 0;
    const seen = run(c, 1.2, 0, false, Infinity, (x) => { t += DT; if (kneesHalf < 0 && x.posture.drop > C.drop.idle / 2) kneesHalf = t; if (trunkHalf < 0 && x.posture.trunk > C.trunk.idle / 2) trunkHalf = t; });
    expect(seen.has('CROUCH_ENTER')).toBe(true); expect(c.state).toBe('CROUCH_IDLE');
    expect(kneesHalf).toBeGreaterThan(0); expect(trunkHalf).toBeGreaterThan(kneesHalf + 0.03);
    expect(c.posture.drop).toBeCloseTo(C.drop.idle, 2); expect(c.posture.head).toBeGreaterThan(0.6 * (C.hips.idle + C.trunk.idle));   // the head comes back up to look ahead
    expect(c.posture.stagger).toBeGreaterThan(0.9 * C.stagger);                                                                         // one foot back, on its toes
    expect(c.height).toBeLessThan(C.crouchHeight + 0.01);
  });

  it('walking and moving fast crouched: CROUCH_WALK then CROUCH_FAST, higher and more bent over the faster she goes, the feet no longer split', () => {
    const c = new Crouch(); c.toggle(); run(c, 1.2);
    run(c, 1, 0.85); expect(c.state).toBe('CROUCH_WALK'); const walk = { ...c.posture };
    run(c, 1, 1.7, true); expect(c.state).toBe('CROUCH_FAST'); const fast = { ...c.posture };
    expect(walk.drop).toBeLessThan(C.drop.idle); expect(fast.drop).toBeLessThan(walk.drop); expect(fast.trunk).toBeGreaterThan(walk.trunk);
    expect(walk.stagger).toBeLessThan(0.05 * C.stagger);
  });

  it('getting up goes through CROUCH_EXIT, tips the trunk forward first, rises a hair past standing and settles back', () => {
    const c = new Crouch(); c.toggle(); run(c, 1.5); c.toggle();
    let peakTrunk = c.posture.trunk, over = 0; const start = c.posture.trunk;
    const seen = run(c, 1.5, 0, false, Infinity, (x) => { peakTrunk = Math.max(peakTrunk, x.posture.trunk); over = Math.min(over, x.posture.drop); });
    expect(seen.has('CROUCH_EXIT')).toBe(true); expect(c.state).toBe('STANDING_IDLE');
    expect(peakTrunk).toBeGreaterThan(start + 1); expect(over).toBeLessThan(-0.002); expect(Math.abs(c.posture.drop)).toBeLessThan(0.005);
    expect(c.height).toBeCloseTo(C.standHeight, 2);
  });

  it('pressing C over and over never jumps the body: each part only ever moves as fast as a person can', () => {
    const c = new Crouch(); let worst = 0, prev = { ...c.posture };
    for (let i = 0; i < 600; i++) {
      if (i % 7 === 0) c.toggle(); c.update(DT, (i % 90) / 60, i % 50 < 10, Infinity);
      const P = c.posture; for (const v of Object.values(P)) expect(Number.isFinite(v)).toBe(true);
      worst = Math.max(worst, Math.abs(P.drop - prev.drop) / DT); prev = { ...P };
    }
    expect(worst).toBeLessThan(3);   // m/s of the pelvis: a quick crouch is about 1.5 m/s at its fastest
  });

  it('a sprint or a blow stands her up, but not under an overhang', () => {
    const c = new Crouch(); c.toggle(); run(c, 1);
    c.update(DT, 0, false, 1.4, true); run(c, 1, 0, false, 1.4); expect(c.crouched).toBe(true);
    c.update(DT, 0, false, Infinity, true); run(c, 1); expect(c.crouched).toBe(false); expect(c.state).toBe('STANDING_IDLE');
  });
});

describe('crouching against the world: speeds, overhangs, slopes, directions', () => {
  const flat: GroundSampler = { sample: (_x, _z, o: GroundSample) => { o.y = 0; o.surface = 'asphalt'; } };
  function rig(world: CollisionWorld, ground = flat): { p: PlayerController; l: Locomotion; go: (s: number, fwd: number, right?: number, sprint?: boolean) => void } {
    const p = new PlayerController(world, ground); p.teleport(0, 0, Math.PI, 0); const l = new Locomotion(); l.reset(0);
    const w: Wish = { x: 0, z: 0, sprint: false, focus: false, viewYaw: p.yaw }, b = { vx: 0, vz: 0, speed: 0, sprinting: false };
    const go = (s: number, fwd: number, right = 0, sprint = false): void => {
      for (let i = 0; i < Math.round(s / DT); i++) {
        wishFromKeys(fwd, right, p.yaw, w); w.sprint = sprint; w.viewYaw = p.yaw; b.vx = p.vx; b.vz = p.vz; b.speed = p.speed; b.sprinting = p.sprinting;
        l.headroom = world.headroomAt(p.x, p.z, p.cfg.radius); const d = l.step(DT, w, b); p.height = l.crouch.height; p.step(DT, { fwd, right, sprint, world: d });
      }
    };
    return { p, l, go };
  }

  it('a low overhang (1.5 m) stops her standing and lets her through crouched; under it she cannot stand up, and out from under it she does', () => {
    const world = new CollisionWorld(); world.addCeiling(0, 3, 2, 1, 0, 1.5);
    const a = rig(world); a.go(4, 1); expect(a.p.z).toBeLessThan(2 - a.p.cfg.radius + 0.02);        // walked into it, standing: stopped at its edge
    const b = rig(world); b.l.crouching = true; b.go(1, 0); b.go(3, 1); expect(b.p.z).toBeGreaterThan(2.2); expect(world.headroomAt(b.p.x, b.p.z, 0.3)).toBe(1.5);  // crouched: under it
    b.go(0.3, 0); b.l.crouch.toggle(); b.go(1, 0); expect(b.l.crouch.crouched).toBe(true); expect(b.l.crouch.blocked).toBe(true);   // C under it: she stays down
    expect(b.l.crouch.height).toBeLessThan(1.5);
    b.go(3, 1); b.go(1, 0); expect(b.p.z).toBeGreaterThan(4.3); expect(b.l.crouch.crouched).toBe(false); expect(b.l.crouch.state).toBe('STANDING_IDLE');   // out the far side: up
    expect(world.headroomAt(0, 3, 0.3)).toBe(1.5); expect(world.headroomAt(0, 8, 0.3)).toBe(Infinity);
  });

  it('a high overhang (2.2 m) does not stop her at all', () => {
    const world = new CollisionWorld(); world.addCeiling(0, 3, 2, 1, 0, 2.2); const a = rig(world); a.go(5, 1); expect(a.p.z).toBeGreaterThan(5);
  });

  it('up and down a slope she keeps her crouched speed', () => {
    const slope: GroundSampler = { sample: (_x, z, o: GroundSample) => { o.y = 0.18 * z; o.surface = 'asphalt'; } };
    const a = rig(new CollisionWorld(), slope); a.l.crouching = true; a.go(3, 1); expect(a.p.speed).toBeGreaterThan(0.8); expect(a.p.speed).toBeLessThan(0.9);
    expect(a.p.y).toBeCloseTo(0.18 * a.p.z, 1); expect(a.l.crouch.state).toBe('CROUCH_WALK');
  });

  it('in the focus mode she moves crouched in every direction: forwards, backwards, sideways and on the diagonals, slower backwards and sideways', () => {
    const speeds: Record<string, number> = {};
    for (const [name, fwd, right] of [['fwd', 1, 0], ['back', -1, 0], ['side', 0, 1], ['diag', 1, 1]] as const) {
      const p = new PlayerController(new CollisionWorld(), flat); p.teleport(0, 0, 0, 0); const l = new Locomotion(); l.reset(Math.PI); l.crouching = true;
      const w: Wish = { x: 0, z: 0, sprint: false, focus: true, viewYaw: p.yaw };
      for (let i = 0; i < 240; i++) { wishFromKeys(fwd, right, p.yaw, w); l.step(DT, w, { vx: p.vx, vz: p.vz, speed: p.speed, sprinting: false }); const d = l.crouchDrive(false); p.step(DT, { fwd, right, sprint: false, speed: d?.speed, accel: d?.accel, decel: d?.decel }); }
      speeds[name] = p.speed;
    }
    expect(speeds.fwd).toBeCloseTo(C.walk, 2); expect(speeds.back!).toBeLessThan(speeds.fwd!); expect(speeds.side!).toBeLessThan(speeds.fwd!); expect(speeds.diag).toBeCloseTo(C.walk * 0.92, 1);
  });

  it('she brakes harder than she gets going, crouched (people stop sooner than they start, Crouch speeds)', () => {
    const a = rig(new CollisionWorld()); a.l.crouching = true; a.go(1, 0); let t = 0; while (a.p.speed < C.walk * 0.95 && t < 2) { a.go(DT, 1); t += DT; }
    let u = 0; while (a.p.speed > 0.05 && u < 2) { a.go(DT, 0); u += DT; } expect(u).toBeLessThan(t);
  });
});

/** a minimal Mixamo-named skeleton (straight legs 0.82 m), as in CharacterAnimation.test */
function makeRig(): { root: Group; rig: RigBones } {
  const root = new Group(); const mk = (name: string, parent: Bone | Group, x: number, y: number, z: number): Bone => { const b = new Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b; };
  const hips = mk('Hips', root, 0, 0.92, 0), sp = mk('Spine', hips, 0, 0.1, 0), sp1 = mk('Spine1', sp, 0, 0.12, 0), sp2 = mk('Spine2', sp1, 0, 0.12, 0), neck = mk('Neck', sp2, 0, 0.15, 0); mk('Head', neck, 0, 0.1, 0);
  for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
    const sh = mk(`${S}Shoulder`, sp2, sg * 0.03, 0.1, 0), arm = mk(`${S}Arm`, sh, sg * 0.1, 0, 0), fore = mk(`${S}ForeArm`, arm, sg * 0.28, 0, 0); mk(`${S}Hand`, fore, sg * 0.25, 0, 0);
    const up = mk(`${S}UpLeg`, hips, sg * 0.09, -0.04, 0), leg = mk(`${S}Leg`, up, 0, -0.42, 0), foot = mk(`${S}Foot`, leg, 0, -0.40, 0); mk(`${S}ToeBase`, foot, 0, -0.05, 0.12);
  }
  root.updateMatrixWorld(true); return { root, rig: new RigBones(root) };
}

describe('the crouch on the body', () => {
  function body(slope = 0): { a: HumanAnimator; root: Group; c: Crouch; step: (s: number, speed?: number) => void; w: (n: string) => Vector3 } {
    const { root } = makeRig(), a = new HumanAnimator(root, 3), c = new Crouch(); a.planter = new FootPlanter(); a.ground = (_x, z) => slope * z; a.posture = c.posture;
    const step = (s: number, speed = 0): void => { for (let i = 0; i < Math.round(s / DT); i++) { c.update(DT, speed, false, Infinity); a.speed = speed; a.update(DT); root.updateMatrixWorld(true); } };
    return { a, root, c, step, w: (n) => a.rig.worldPos(n, new Vector3()) };
  }

  it('crouched still: the head comes well down, the knees bend forward, the rear foot is back and up on its toes, and the legs never stretch', () => {
    const b = body(); b.step(1); const head0 = b.w('Head').y, ankle0 = b.w('LeftFoot').y;
    b.c.toggle(); b.step(2.5);
    expect(head0 - b.w('Head').y).toBeGreaterThan(0.35);
    for (const S of ['Left', 'Right'] as const) { const hip = b.w(`${S}UpLeg`), knee = b.w(`${S}Leg`), ank = b.w(`${S}Foot`); expect(knee.z).toBeGreaterThan((hip.z + ank.z) / 2 + 0.05); expect(hip.distanceTo(knee) + knee.distanceTo(ank)).toBeLessThan(0.8205); }
    expect(b.w('RightFoot').z).toBeLessThan(b.w('LeftFoot').z - 0.1);                // the feet split, the right one back
    expect(b.w('LeftFoot').y).toBeCloseTo(ankle0, 2); expect(b.w('RightFoot').y).toBeGreaterThan(ankle0 + 0.04);   // the front foot flat on the ground, the rear heel up
    expect(b.w('Hips').z).toBeLessThan(0);                                            // the pelvis back behind the feet
  });

  it('on a slope both feet stay on the ground under them, crouched as standing', () => {
    const b = body(0.15); b.step(1); b.c.toggle(); b.step(2.5);
    const front = b.w('LeftFoot'); expect(front.y - 0.15 * front.z).toBeGreaterThan(0.03); expect(front.y - 0.15 * front.z).toBeLessThan(0.11);
  });

  it('crouched walking: the swinging foot is kept low and the pelvis stays down', () => {
    const b = body(); b.c.toggle(); b.step(1.5); let hi = -9, hips = 9;
    b.step(0.2, 0.85); const ankle0 = Math.min(b.w('LeftFoot').y, b.w('RightFoot').y);
    for (let i = 0; i < 240; i++) { b.step(DT, 0.85); hi = Math.max(hi, b.w('LeftFoot').y - ankle0, b.w('RightFoot').y - ankle0); hips = Math.min(hips, b.w('Hips').y); }
    expect(hi).toBeLessThan(0.075); expect(hips).toBeLessThan(0.92 - C.drop.walk + 0.08);
  });

  it('wraps an angle the short way round (helper sanity)', () => { expect(Math.abs(wrapAngle(3 * Math.PI))).toBeCloseTo(Math.PI, 5); });
});
