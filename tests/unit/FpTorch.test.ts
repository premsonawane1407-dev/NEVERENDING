import { describe, expect, it } from 'vitest';
import { FP, fpOffsets, type FpFeel } from '../../src/player/fpTorch';

const calm: FpFeel = { pitch: 0, fear: 0, startle: 0, crouch: 0, inspect: 0, sprint: 0, time: 0.37 };
/** the largest tremor swing over a second, degrees (yaw carries only the tremor) */
const peak = (f: Partial<FpFeel>): number => { let m = 0; for (let i = 0; i < 400; i++) m = Math.max(m, Math.abs(fpOffsets({ ...calm, ...f, time: i / 400 }).yaw)); return m; };

describe('first-person torch reactions', () => {
  it('standing calm: in place, fully loose, a tremor too small to see (well under half a degree)', () => {
    const o = fpOffsets(calm); expect(o.dy).toBeCloseTo(0, 9); expect(o.dz).toBeCloseTo(0, 9); expect(o.loose).toBe(1);
    expect(peak({})).toBeLessThan(0.2);
  });
  it('fear makes the shake several times larger, and panic while sprinting larger still, but never a wild swing', () => {
    const rest = peak({}), afraid = peak({ fear: 1 }), panic = peak({ fear: 1, sprint: 1 });
    expect(afraid).toBeGreaterThan(rest * 5); expect(panic).toBeGreaterThan(afraid); expect(panic).toBeLessThan(2.5);
  });
  it('the shake sits in the 8 - 12 Hz band: about ten zero crossings each way a second', () => {
    let crossings = 0, prev = fpOffsets({ ...calm, fear: 1, time: 0 }).yaw;
    for (let i = 1; i <= 1000; i++) { const y = fpOffsets({ ...calm, fear: 1, time: i / 1000 }).yaw; if (Math.sign(y) !== Math.sign(prev)) crossings++; prev = y; }
    expect(crossings / 2).toBeGreaterThan(7); expect(crossings / 2).toBeLessThan(13);
  });
  it('looking up the hand sinks in the picture and the forearm tips down (the wrist takes it); looking down it comes up and forward', () => {
    const up = fpOffsets({ ...calm, pitch: 0.8 }), down = fpOffsets({ ...calm, pitch: -0.8 });
    expect(up.dy).toBeLessThan(0); expect(up.wristPitch).toBeLessThan(0);
    expect(down.dy).toBeGreaterThan(0); expect(down.dz).toBeLessThan(0); expect(down.wristPitch).toBeGreaterThan(0);
  });
  it('a fright jolts the hand in toward the body and up, kicks the beam up and stiffens the hand', () => {
    const o = fpOffsets({ ...calm, startle: 1, time: 0 }), base = fpOffsets({ ...calm, time: 0 });
    expect(o.dz).toBeCloseTo(FP.jolt.back, 6); expect(o.dy).toBeCloseTo(FP.jolt.up, 6); expect(o.pitch - base.pitch).toBeCloseTo(FP.jolt.pitch, 6); expect(o.loose).toBeLessThan(0.6);
  });
  it('crouched the hand is lower and the beam drops to the ground; looking closely it reaches out and steadies', () => {
    const c = fpOffsets({ ...calm, crouch: 1, time: 0 }), i = fpOffsets({ ...calm, inspect: 1, time: 0 }), base = fpOffsets({ ...calm, time: 0 });
    expect(c.dy).toBeLessThan(0); expect(c.pitch - base.pitch).toBeLessThan(-5);
    expect(i.dz).toBeLessThan(-0.04); expect(peak({ inspect: 1, fear: 1 })).toBeLessThan(peak({ fear: 1 }) * 0.5);
  });
});
