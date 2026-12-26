import { describe, expect, it } from 'vitest';
import { CLIMB, climbPose, fenceAhead } from '../../src/gameplay/FenceClimb';
import { CollisionWorld } from '../../src/physics/Collision2D';

describe('FenceClimb: over a tall board fence', () => {
  const top = 1.88, stand = 1.45;
  it('the eye comes up over the top, then down the far side, and ends standing past the fence', () => {
    let peak = -Infinity, peakAt = 0, low = Infinity;
    for (let i = 0; i <= 100; i++) { const p = climbPose(i / 100, top, stand, -0.7, 0); if (p.eye > peak) { peak = p.eye; peakAt = i / 100; } if (i / 100 > 0.75) low = Math.min(low, p.eye); }
    expect(peak).toBeGreaterThan(top + 0.2); expect(peak).toBeLessThan(top + 0.45); expect(peakAt).toBeGreaterThan(0.4); expect(peakAt).toBeLessThan(0.65);
    expect(low).toBeLessThan(stand - 0.25);                                     // the landing: knees bent
    const end = climbPose(1, top, stand, -0.7, 0); expect(end.s).toBeGreaterThan(0.4); expect(end.eye).toBeCloseTo(stand, 5); expect(end.hands).toBe(0);
    expect(climbPose(0, top, stand, -0.7, 12).s).toBeCloseTo(-0.7, 5); expect(climbPose(0, top, stand, -0.7, 12).pitch).toBeCloseTo(12, 5);
  });
  it('she is not past the fence until her eye is well over it, and her hands are on the top while she is low', () => {
    for (let i = 0; i <= 100; i++) {
      const p = climbPose(i / 100, top, stand, -0.7, 0);
      if (p.s > 0) expect(p.eye > top || i / 100 > 0.7).toBe(true);
      if (i / 100 > 0.2 && i / 100 < 0.56) expect(p.hands).toBeGreaterThan(0.9);
    }
  });
  it('the fall from the top takes about half a second, as a fall of a metre does', () => {
    const k = CLIMB.keys, a = k.find((q) => q.u === 0.7)!, b = k.find((q) => q.u === 0.84)!;
    const t = (b.u - a.u) * CLIMB.time; expect(t).toBeGreaterThan(0.4); expect(t).toBeLessThan(0.65);
  });
  it('a privacy fence in front, faced, is climbable; a picket fence, one behind her or at its end is not', () => {
    const w = new CollisionWorld(); const priv = w.addBox(0, 0, 3, 0.03, 0, 'fence'); (priv as { top?: number }).top = 1.88;
    const pick = w.addBox(0, 10, 3, 0.03, 0, 'fence'); (pick as { top?: number }).top = 1.2;
    const f = fenceAhead(w.query(0, -0.7, 2), 0, -0.7, 0, 1); expect(f).not.toBeNull(); expect(f!.nz).toBeCloseTo(1, 5); expect(f!.top).toBe(1.88);
    expect(fenceAhead(w.query(0, -0.7, 2), 0, -0.7, 0, -1)).toBeNull();          // facing away
    expect(fenceAhead(w.query(0, 9.3, 2), 0, 9.3, 0, 1)).toBeNull();               // a picket fence: vaulted, not climbed
    expect(fenceAhead(w.query(2.9, -0.7, 2), 2.9, -0.7, 0, 1)).toBeNull();         // at its end, by the post
    expect(fenceAhead(w.query(0, -1.6, 2), 0, -1.6, 0, 1)).toBeNull();             // too far
    const g = fenceAhead(w.query(0, 0.7, 2), 0, 0.7, 0, -1); expect(g!.nz).toBeCloseTo(-1, 5);   // from the other side
  });
});
