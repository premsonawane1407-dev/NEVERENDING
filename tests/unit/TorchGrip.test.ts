import { describe, expect, it } from 'vitest';
import { GRIP, gripPoint, handFrame, wristTarget, type V3 } from '../../src/player/torchGrip';

const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
const deg = (a: V3, b: V3): number => (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b))))) * 180) / Math.PI;
const UP = { x: 0, y: 1, z: 0 };
/** facing +z, their right is -x (as in SurvivorFigure) */
const RIGHT = { x: -1, y: 0, z: 0 };
const aimAt = (yaw: number, pitch: number): V3 => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });

describe('torch grip (hammer grip, bent wrist)', () => {
  it('builds a proper right hand: unit axes, square to each other, thumb = back x fingers', () => {
    for (const [y, p] of [[0, 0], [0.6, -0.3], [-0.9, 0.5]] as const) {
      const f = handFrame(aimAt(y, p), RIGHT, UP);
      for (const v of [f.fingers, f.back, f.thumb, f.forearm]) expect(len(v)).toBeCloseTo(1, 6);
      expect(dot(f.fingers, f.back)).toBeCloseTo(0, 6); expect(dot(f.fingers, f.thumb)).toBeCloseTo(0, 6); expect(dot(f.back, f.thumb)).toBeCloseTo(0, 6);
    }
  });
  it('the barrel crosses the palm at the oblique angle, leaving out of the thumb side', () => {
    const aim = aimAt(0, -0.15), f = handFrame(aim, RIGHT, UP);
    expect(deg(aim, f.fingers)).toBeCloseTo(GRIP.oblique, 4);
    expect(dot(aim, f.thumb)).toBeGreaterThan(0);
    expect(Math.abs(dot(aim, f.back))).toBeLessThan(1e-6);                      // the barrel lies in the palm's plane, not through the back of the hand
  });
  it('the back of the hand faces out to their right and a little up (forearm turned over), never down', () => {
    const f = handFrame(aimAt(0, -0.1), RIGHT, UP);
    expect(dot(f.back, RIGHT)).toBeGreaterThan(0.8); expect(f.back.y).toBeGreaterThan(0.2);
  });
  it('the wrist stays inside its functional range, so the forearm never lines up with the torch', () => {
    const aim = aimAt(0.3, -0.2), f = handFrame(aim, RIGHT, UP);
    const bend = deg(f.forearm, f.fingers);
    expect(bend).toBeGreaterThan(10); expect(bend).toBeLessThan(40);              // functional wrist motion: about 40 degrees each way (Ryu et al. 1991)
    expect(deg(f.forearm, aim)).toBeGreaterThan(20);
  });
  it('the forearm slopes down from the beam: the hand is carried low and the torch tips up out of the fist', () => {
    const aim = aimAt(0, 0), f = handFrame(aim, RIGHT, UP);
    expect(f.forearm.y).toBeLessThan(aim.y + 0.05);
  });
  it('the wrist sits in front of the hip, out from the body a little, and rises with the beam', () => {
    const S = { x: -0.18, y: 1.4, z: 0 }, flat = { x: 0, y: 0, z: 1 };
    const level = wristTarget(S, flat, RIGHT, UP, 0), up = wristTarget(S, flat, RIGHT, UP, 0.6), down = wristTarget(S, flat, RIGHT, UP, -0.6);
    expect(level.z - S.z).toBeCloseTo(GRIP.reach, 6); expect(S.y - level.y).toBeCloseTo(GRIP.drop, 6);
    expect(up.y).toBeGreaterThan(level.y); expect(down.y).toBeLessThan(level.y);
    expect(level.y - down.y).toBeLessThan(up.y - level.y);                        // aiming down is mostly the wrist; aiming up lifts the arm
  });
  it('the grip point is out along the fingers and below the palm', () => {
    const f = handFrame(aimAt(0, 0), RIGHT, UP), w = { x: 0, y: 1, z: 0 }, g = gripPoint(w, f, 0.1);
    const d = { x: g.x - w.x, y: g.y - w.y, z: g.z - w.z };
    expect(dot(d, f.fingers)).toBeCloseTo(0.1 * GRIP.palm, 6); expect(dot(d, f.back)).toBeCloseTo(-GRIP.below, 6);
  });
});
