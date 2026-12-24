import { describe, expect, it } from 'vitest';
import { armYaw, CHASE, chasePosition, faceStep, wrap, type Cast, type Facing } from '../../src/player/chase';

const open: Cast = (_x, _z, _dx, _dz, max) => max;
const fresh = (heading = 0): Facing => ({ heading, backwards: false, turning: false });
/** run the body for `seconds` with the player's view yaw and a velocity given in the same world */
const run = (f: Facing, yaw: number, vx: number, vz: number, seconds = 1.5, sprinting = false): Facing => { for (let t = 0; t < seconds; t += 1 / 60) faceStep(f, yaw, vx, vz, Math.hypot(vx, vz), sprinting, 1 / 60); return f; };
/** looking down -z (yaw 0) is a heading of pi */
const AHEAD = Math.PI;

describe('the over-the-shoulder camera', () => {
  it('sits behind the right shoulder', () => {
    const at = { x: 0, y: 0, z: 0 }; const d = chasePosition(at, 0, 0, 0, 0, 0, CHASE.walk, open);
    expect(d).toBeCloseTo(CHASE.walk.back); expect(at.z).toBeCloseTo(CHASE.walk.back); expect(at.x).toBeCloseTo(CHASE.walk.side); expect(at.y).toBeCloseTo(CHASE.walk.height);
  });
  it('comes in when there is a wall behind, and never goes through it', () => {
    const wallAt = 0.8;                                                               // a wall across z = 0.8
    const cast: Cast = (_x, z, _dx, dz, max) => (dz > 0.01 ? Math.min(max, (wallAt - z) / dz) : max);
    const at = { x: 0, y: 0, z: 0 }; chasePosition(at, 0, 0, 0, 0, 0, CHASE.walk, cast);
    expect(at.z).toBeLessThan(wallAt); expect(at.z).toBeGreaterThan(0.4);
  });
  it('tucks in when there is a wall at the right shoulder', () => {
    const cast: Cast = (_x, _z, dx, _dz, max) => (dx > 0.9 ? 0.35 : max);
    const at = { x: 0, y: 0, z: 0 }; chasePosition(at, 0, 0, 0, 0, 0, CHASE.walk, cast);
    expect(at.x).toBeCloseTo(0.35 - CHASE.wall);
  });
  it('rises as you look down and stays above the ground as you look up', () => {
    const down = { x: 0, y: 0, z: 0 }, up = { x: 0, y: 0, z: 0 };
    chasePosition(down, 0, 0, 0, 0, -0.9, CHASE.walk, open); chasePosition(up, 0, 0, 0, 0, 0.9, CHASE.walk, open);
    expect(down.y).toBeGreaterThan(CHASE.walk.height + 0.7); expect(up.y).toBeGreaterThanOrEqual(0.35);
  });
});

describe('which way they face', () => {
  it('walks ahead facing ahead', () => { const f = run(fresh(0), 0, 0, -1.5); expect(Math.abs(wrap(f.heading - AHEAD))).toBeLessThan(0.01); expect(f.backwards).toBe(false); });
  it('backs away without turning round', () => { const f = run(fresh(AHEAD), 0, 0, 1.1); expect(f.backwards).toBe(true); expect(Math.abs(wrap(f.heading - AHEAD))).toBeLessThan(0.01); });
  it('turns only part of the way into a strafe, so the torch stays ahead', () => { const f = run(fresh(AHEAD), 0, 1.3, 0); expect(Math.abs(wrap(f.heading - AHEAD))).toBeCloseTo((55 * Math.PI) / 180, 2); });
  it('runs the way it runs', () => { const f = run(fresh(AHEAD), 0, 3, -1.5, 1.5, true); expect(Math.abs(wrap(f.heading - Math.atan2(3, -1.5)))).toBeLessThan(0.01); });
  it('standing, ignores a glance aside', () => { const f = run(fresh(AHEAD), 0.6, 0, 0); expect(f.heading).toBeCloseTo(AHEAD); });
  it('standing, comes all the way round once you have looked far enough', () => { const f = run(fresh(AHEAD), 1.54, 0, 0); expect(Math.abs(wrap(f.heading - (1.54 + Math.PI)))).toBeLessThan(0.11); });
  it('squares up to the view after a strafe', () => { const f = run(run(fresh(AHEAD), 0, 1.3, 0), 0, 0, 0); expect(Math.abs(wrap(f.heading - AHEAD))).toBeLessThan(0.11); });
  it('the arm goes only as far as a shoulder does', () => { expect(Math.abs(wrap(armYaw(0, 0) - 0))).toBeCloseTo((75 * Math.PI) / 180); });
});
