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

import { beamPitch, handOnForearm, solveArm, wristFor } from '../../src/player/torchGrip';
describe('torch carries (lowered, carry, raised) and the arm solve', () => {
  const S = { x: -0.18, y: 1.4, z: 0 }, flat = { x: 0, y: 0, z: 1 };
  it('the hand rises from beside the thigh to the hip to the shoulder as the raise goes 0 -> 0.5 -> 1', () => {
    const lo = wristFor(0, S, flat, RIGHT, UP, 0), mid = wristFor(0.5, S, flat, RIGHT, UP, 0), hi = wristFor(1, S, flat, RIGHT, UP, 0);
    expect(lo.y).toBeLessThan(mid.y); expect(mid.y).toBeLessThan(hi.y); expect(S.y - hi.y).toBeLessThan(0.12);
  });
  it('lowered, the beam goes to the ground; carried or raised it goes where you look', () => {
    expect(beamPitch(0, 0)).toBeCloseTo(GRIP.loweredPitch, 6); expect(beamPitch(0.5, 0.1)).toBeCloseTo(0.1, 6); expect(beamPitch(1, 0.3)).toBeCloseTo(0.3, 6);
  });
  it('the elbow keeps both bone lengths and bends toward the pole; an out-of-reach wrist is pulled in', () => {
    const pole = { x: 0, y: -1, z: 0 }, r = solveArm(S, { x: -0.2, y: 1.38, z: 0.25 }, 0.28, 0.26, pole);
    const d = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    expect(d(S, r.elbow)).toBeCloseTo(0.28, 5); expect(d(r.elbow, r.wrist)).toBeCloseTo(0.26, 5); expect(r.elbow.y).toBeLessThan(1.38);
    const far = solveArm(S, { x: -0.18, y: 1.4, z: 2 }, 0.28, 0.26, pole); expect(d(S, far.wrist)).toBeLessThan(0.54);
  });
  it('the hand on a placed forearm is a proper right hand, holds the barrel at the grip angle, and keeps the wrist within its limit', () => {
    for (const fa of [{ x: 0, y: 0.8, z: 0.6 }, { x: 0.1, y: -0.5, z: 0.86 }, { x: -0.3, y: 0.2, z: 0.93 }]) {
      const aim = { x: 0, y: 0, z: 1 }, h = handOnForearm(aim, fa);
      expect(dot(h.fingers, h.back)).toBeCloseTo(0, 5); expect(dot(h.back, h.thumb)).toBeCloseTo(0, 5);
      const c = { x: h.back.y * h.fingers.z - h.back.z * h.fingers.y, y: h.back.z * h.fingers.x - h.back.x * h.fingers.z, z: h.back.x * h.fingers.y - h.back.y * h.fingers.x };
      expect(dot(c, h.thumb)).toBeCloseTo(1, 5);                                    // thumb = back x fingers: a right hand
      expect(deg(h.barrel, h.fingers)).toBeCloseTo(GRIP.oblique, 3); expect(dot(h.barrel, h.thumb)).toBeGreaterThan(0);
      expect(deg(h.barrel, aim)).toBeLessThan(90);
    }
  });
  it('raised with the forearm slanting up, the torch can still point level ahead (the wrist takes it)', () => {
    const h = handOnForearm({ x: 0, y: 0, z: 1 }, { x: 0, y: 0.6, z: 0.8 }); expect(deg(h.barrel, { x: 0, y: 0, z: 1 })).toBeLessThan(12);
  });
});
