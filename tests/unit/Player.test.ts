import { describe, expect, it } from 'vitest';
import { FixedLoop } from '../../src/core/GameLoop';
import { CollisionWorld } from '../../src/physics/Collision2D';
import { DEFAULT_PLAYER, PlayerController, type GroundSample, type GroundSampler } from '../../src/player/PlayerController';

const DT = 1 / 120;
const flat: GroundSampler = { sample: (_x, _z, o: GroundSample) => { o.y = 0; o.surface = 'asphalt'; } };
const mk = (w = new CollisionWorld(), g: GroundSampler = flat): PlayerController => { const p = new PlayerController(w, g); p.teleport(0, 0, 0, 0); return p; };
const run = (p: PlayerController, secs: number, fwd: number, right: number, sprint: boolean): void => { for (let i = 0; i < Math.round(secs / DT); i++) p.step(DT, { fwd, right, sprint }); };

describe('FixedLoop', () => {
  it('runs the right number of steps for a frame time and carries the remainder as alpha', () => {
    const l = new FixedLoop(1 / 120); let n = 0; const s = (): void => { n++; };
    l.advance(1 / 60, s); expect(n).toBe(2); l.advance(0.0125, s); expect(n).toBe(3); expect(l.alpha).toBeGreaterThanOrEqual(0); expect(l.alpha).toBeLessThan(1);
  });
  it('clamps a huge frame (tab switch) so the simulation cannot spiral', () => {
    const l = new FixedLoop(1 / 120, 10); let n = 0; l.advance(30, () => { n++; }); expect(n).toBe(10);
  });
});

describe('PlayerController locomotion', () => {
  it('accelerates (not instant) to walk speed and never exceeds it', () => {
    const p = mk(); p.step(DT, { fwd: 1, right: 0, sprint: false }); expect(p.speed).toBeLessThan(0.2);
    run(p, 3, 1, 0, false); expect(p.speed).toBeCloseTo(DEFAULT_PLAYER.walkSpeed, 2); expect(p.speed).toBeLessThanOrEqual(DEFAULT_PLAYER.walkSpeed + 1e-6);
  });
  it('sprint is a plain speed multiplier and there is NO stamina: 10 minutes of sprinting holds full speed', () => {
    const p = mk(); run(p, 3, 1, 0, true); const v0 = p.speed; run(p, 600, 1, 0, true);
    expect(v0).toBeCloseTo(DEFAULT_PLAYER.walkSpeed * DEFAULT_PLAYER.sprintMultiplier, 2); expect(p.speed).toBeCloseTo(v0, 6);
  });
  it('diagonal movement is not faster than straight; backward and strafe are slower', () => {
    const f = mk(); run(f, 3, 1, 0, false); const d = mk(); run(d, 3, 1, 1, false); const b = mk(); run(b, 3, -1, 0, false); const s = mk(); run(s, 3, 0, 1, false);
    expect(d.speed).toBeLessThanOrEqual(f.speed + 1e-6); expect(b.speed).toBeLessThan(f.speed); expect(s.speed).toBeLessThan(f.speed);
  });
  it('sprint is ignored unless moving forward (no backward / strafe sprint)', () => {
    const b = mk(); run(b, 3, -1, 0, true); expect(b.speed).toBeLessThan(DEFAULT_PLAYER.walkSpeed); const s = mk(); run(s, 3, 0, 1, true); expect(s.speed).toBeLessThan(DEFAULT_PLAYER.walkSpeed);
  });
  it('decelerates to rest within a short, human stopping distance', () => {
    const p = mk(); run(p, 3, 1, 0, true); const z0 = p.z; run(p, 1, 0, 0, false);
    expect(p.speed).toBeLessThan(0.01); expect(Math.abs(p.z - z0)).toBeLessThan(1.2);
  });
  it('moves where it is facing (yaw 0 = -Z) and turns with the aim', () => {
    const p = mk(); run(p, 2, 1, 0, false); expect(p.z).toBeLessThan(-1); expect(Math.abs(p.x)).toBeLessThan(1e-9);
    const q = mk(); q.look(-Math.PI / 2 / DEFAULT_PLAYER.mouseSensitivity, 0); run(q, 2, 1, 0, false); expect(q.yaw).toBeCloseTo(Math.PI / 2, 6); expect(q.x).toBeLessThan(-1);
  });
});

describe('PlayerController aim (the latency-critical path)', () => {
  it('applies a mouse delta immediately and exactly — no smoothing or lag', () => {
    const p = mk(); p.look(100, -50); expect(p.yaw).toBeCloseTo(-100 * DEFAULT_PLAYER.mouseSensitivity, 12); expect(p.pitch).toBeCloseTo(50 * DEFAULT_PLAYER.mouseSensitivity, 12);
  });
  it('clamps pitch to the limit so the view can never flip', () => { const p = mk(); p.look(0, -1e6); expect(p.pitch).toBe(DEFAULT_PLAYER.pitchLimit); p.look(0, 2e6); expect(p.pitch).toBe(-DEFAULT_PLAYER.pitchLimit); });
  it('aim is independent of movement state (walking/sprinting/colliding never change yaw or pitch)', () => {
    const w = new CollisionWorld(); w.addBox(0, -5, 10, 0.5); const p = mk(w); p.look(33, 12); const y = p.yaw, pt = p.pitch; run(p, 8, 1, 0.5, true);
    expect(p.yaw).toBe(y); expect(p.pitch).toBe(pt);
  });
});

describe('PlayerController footsteps, bumps and steps', () => {
  it('emits strides at the right cadence, alternating feet; none when standing', () => {
    const p = mk(); const feet: number[] = []; p.onFootstep = (f) => feet.push(f);
    run(p, 3, 0, 0, false); expect(feet.length).toBe(0);
    const d0 = p.totalDistance; run(p, 20, 1, 0, false); const dist = p.totalDistance - d0;
    expect(Math.abs(feet.length - dist / DEFAULT_PLAYER.strideWalk)).toBeLessThan(2); for (let i = 1; i < feet.length; i++) expect(feet[i]).not.toBe(feet[i - 1]);
  });
  it('sprinting takes longer strides at a higher rate of steps per second than walking', () => {
    const rate = (sprint: boolean): number => { const p = mk(); let n = 0; p.onFootstep = () => { n++; }; run(p, 4, 1, 0, sprint); n = 0; run(p, 10, 1, 0, sprint); return n / 10; };
    const w = rate(false), s = rate(true); expect(s).toBeGreaterThan(w); expect(s / w).toBeLessThan(DEFAULT_PLAYER.sprintMultiplier);
  });
  it('walking into a wall stops at one radius from it, slides along it, and reports the impact once', () => {
    const w = new CollisionWorld(); w.addBox(0, -4, 20, 0.5); const p = mk(w); let bumps = 0;
    for (let i = 0; i < 120 * 6; i++) { p.step(DT, { fwd: 1, right: 0, sprint: true }); if (p.bumpImpact > 0) bumps++; }
    expect(p.z).toBeCloseTo(-3.5 + DEFAULT_PLAYER.radius, 2); expect(bumps).toBeGreaterThan(0); expect(bumps).toBeLessThan(6);
    const z = p.z; p.yaw = -Math.PI / 4; const x0 = p.x; run(p, 2, 1, 0, false); expect(Math.abs(p.x - x0)).toBeGreaterThan(1); expect(p.z).toBeGreaterThanOrEqual(z - 0.01);
  });
  it('reports a step height change when crossing a curb, and the eye follows the ground', () => {
    const curb: GroundSampler = { sample: (_x, z, o: GroundSample) => { o.y = z < -2 ? 0.15 : 0; o.surface = z < -2 ? 'concrete' : 'asphalt'; } };
    const p = mk(new CollisionWorld(), curb); let seen = 0; for (let i = 0; i < 120 * 4; i++) { p.step(DT, { fwd: 1, right: 0, sprint: false }); if (p.stepDelta !== 0) seen += p.stepDelta; }
    expect(seen).toBeCloseTo(0.15, 6); expect(p.y).toBeCloseTo(0.15, 6); expect(p.surface).toBe('concrete');
    const e = { x: 0, y: 0, z: 0 }; p.eye(1, e); expect(e.y).toBeCloseTo(0.15 + DEFAULT_PLAYER.eyeHeight, 6);
  });
  it('a ground step is NOT interpolated across the frame (the camera step-layer relies on a discrete jump)', () => {
    const curb: GroundSampler = { sample: (_x, z, o: GroundSample) => { o.y = z < -2 ? 0.15 : 0; o.surface = 'asphalt'; } };
    const p = mk(new CollisionWorld(), curb); const e = { x: 0, y: 0, z: 0 }; let checked = false;
    for (let i = 0; i < 120 * 4 && !checked; i++) { p.step(DT, { fwd: 1, right: 0, sprint: false }); if (p.stepDelta !== 0) { p.eye(0, e); expect(e.y).toBeCloseTo(0.15 + DEFAULT_PLAYER.eyeHeight, 9); checked = true; } }
    expect(checked).toBe(true);
  });
  it('eye height is configurable and render interpolation is continuous between steps', () => {
    const w = new CollisionWorld(); const p = new PlayerController(w, flat, { eyeHeight: 1.2 }); p.teleport(0, 0); run(p, 1, 1, 0, false); const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    p.eye(0, a); p.eye(1, b); expect(a.y).toBeCloseTo(1.2, 9); expect(b.z).toBeLessThanOrEqual(a.z); const m = { x: 0, y: 0, z: 0 }; p.eye(0.5, m); expect(m.z).toBeCloseTo((a.z + b.z) / 2, 9);
  });
  it('is deterministic: replaying the same input script gives bit-identical state', () => {
    const script = (): PlayerController => { const w = new CollisionWorld(); w.addCircle(3, -6, 1); const p = mk(w); for (let i = 0; i < 4000; i++) { if (i % 300 === 0) p.look(((i / 300) % 5) * 40 - 80, 0); p.step(DT, { fwd: i % 700 < 500 ? 1 : 0, right: i % 900 < 200 ? 1 : 0, sprint: i % 1000 < 400 }); } return p; };
    const a = script(), b = script(); expect([a.x, a.z, a.vx, a.vz, a.stepPhase]).toEqual([b.x, b.z, b.vx, b.vz, b.stepPhase]);
  });
});
