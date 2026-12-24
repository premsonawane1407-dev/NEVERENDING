import { describe, expect, it } from 'vitest';
import { REVEAL_FROM, revealPose } from '../../src/player/HandReveal';
import { NEW_GAME, sampleNewGame } from '../../src/menu/NewGameSequence';

const D = NEW_GAME.handIn[1] - NEW_GAME.handIn[0];

describe('the hand coming up into view', () => {
  it('starts where it was told to (below and to the right of the frame, wrist turned down) and ends at the resting grip with every offset exactly 0', () => {
    const a = revealPose(0), b = revealPose(1);
    expect(a).toMatchObject({ dx: REVEAL_FROM.dx, dy: REVEAL_FROM.dy, dz: REVEAL_FROM.dz, pitch: REVEAL_FROM.pitch, yaw: REVEAL_FROM.yaw, roll: REVEAL_FROM.roll });
    expect(Object.values(b).every((x) => x === 0)).toBe(true);                                  // (-0 === 0)
    expect(revealPose(7)).toEqual(b); expect(revealPose(-3)).toEqual(a);                       // clamped
  });
  it('comes up from below the frame and in from the right: the way in is never reversed sideways or toward the eye, and it rises above the grip by only a few millimetres', () => {
    let prev = revealPose(0), top = 0;
    for (let u = 0.001; u <= 1.0001; u += 0.001) { const p = revealPose(u); expect(p.dx).toBeLessThanOrEqual(prev.dx + 1e-12); expect(p.dz).toBeLessThanOrEqual(prev.dz + 1e-12); expect(Math.abs(p.pitch)).toBeLessThanOrEqual(Math.abs(prev.pitch) + 1e-9); top = Math.max(top, p.dy); prev = p; }
    expect(top).toBeGreaterThan(0.004); expect(top).toBeLessThan(0.01);   // 4 - 10 mm above the grip, at its highest
  });
  it('never moves fast enough to be a jolt: at 60 and 120 frames a second every frame moves it under 5 mm (0.3 m/s) and turns it under 0.7 degrees', () => {
    for (const fps of [60, 120]) { let maxStep = 0, maxTurn = 0, p = revealPose(0); for (let i = 1; i <= Math.round(D * fps); i++) { const q = revealPose(i / (D * fps)); maxStep = Math.max(maxStep, Math.hypot(q.dx - p.dx, q.dy - p.dy, q.dz - p.dz)); maxTurn = Math.max(maxTurn, Math.abs(q.pitch - p.pitch), Math.abs(q.yaw - p.yaw), Math.abs(q.roll - p.roll)); p = q; }
      expect(maxStep).toBeLessThan(fps === 60 ? 0.005 : 0.0025); expect(maxTurn).toBeLessThan(fps === 60 ? 0.7 : 0.35); }
  });
  it('is quick off the mark and gentle at the end: no speed when it arrives (it comes to rest, it does not stop dead), and a stronger one when it starts', () => {
    const v = (u: number): number => { const h = 1e-4, a = revealPose(u - h), b = revealPose(u + h); return Math.hypot(b.dx - a.dx, b.dy - a.dy, b.dz - a.dz) / (2 * h) / D; };   // m/s
    expect(v(0.1)).toBeGreaterThan(0.1); expect(v(0.1)).toBeLessThan(0.3); expect(v(0.9995)).toBeLessThan(0.003); expect(v(0.99)).toBeLessThan(v(0.5));
  });
  it('the wrist comes level a little after the arm has lifted: the turn lags the position', () => {
    const u = 0.3, p = revealPose(u), pos = 1 - p.dx / REVEAL_FROM.dx, turn = 1 - p.pitch / REVEAL_FROM.pitch; expect(turn).toBeLessThan(pos);
  });
  it('is driven by NEW GAME: nothing before 2.0 s, finished at 3.5 s, linear in time between', () => {
    expect(sampleNewGame(1.99).hand).toBe(0); expect(sampleNewGame(3.5).hand).toBe(1); expect(sampleNewGame(2.75).hand).toBeCloseTo(0.5, 9); expect(sampleNewGame(3.0).hand).toBeCloseTo(2 / 3, 9);
  });
  it('writes into the object it is given (no allocation per frame)', () => { const o = { dx: 9, dy: 9, dz: 9, pitch: 9, yaw: 9, roll: 9 }; expect(revealPose(0.5, o)).toBe(o); expect(o.dx).not.toBe(9); });
});
