import { describe, expect, it } from 'vitest';
import { makeSpring, springKick, springStep } from '../../src/camera/Spring';

/** Reference: tiny-step semi-implicit Euler of the same ODE. */
function reference(x0: number, v0: number, target: number, w: number, z: number, T: number): number {
  const dt = 1e-5; let x = x0, v = v0;
  for (let t = 0; t < T; t += dt) { v += (-2 * z * w * v - w * w * (x - target)) * dt; x += v * dt; }
  return x;
}

describe('springStep (analytic damped spring)', () => {
  it('matches a fine-step numerical integration for under-, critically- and over-damped springs', () => {
    for (const z of [0.3, 1, 2.5]) {
      const s = makeSpring(1, 0.5); springStep(s, 0, 14, z, 0.25);
      expect(s.x).toBeCloseTo(reference(1, 0.5, 0, 14, z, 0.25), 3);
    }
  });
  it('is stable for ANY step size: huge dt never explodes or goes NaN', () => {
    for (const z of [0.2, 1, 4]) for (const dt of [0.001, 0.016, 0.5, 5, 600]) {
      const s = makeSpring(3, 40); springStep(s, 0, 25, z, dt);
      expect(Number.isFinite(s.x) && Number.isFinite(s.v)).toBe(true);
      expect(Math.abs(s.x)).toBeLessThan(200);
    }
  });
  it('converges to the target and settles', () => {
    const s = makeSpring(5, -3);
    for (let i = 0; i < 1200; i++) springStep(s, 2, 12, 0.6, 1 / 120);
    expect(s.x).toBeCloseTo(2, 6); expect(Math.abs(s.v)).toBeLessThan(1e-6);
  });
  it('critical damping never overshoots; under-damping does; over-damping is slower than critical', () => {
    const run = (z: number): { max: number; at1: number } => { const s = makeSpring(1, 0); let max = 1; let at1 = 0; for (let i = 0; i < 240; i++) { springStep(s, 0, 10, z, 1 / 120); max = Math.min(max, s.x); if (i === 119) at1 = s.x; } return { max, at1 }; };
    expect(run(1).max).toBeGreaterThanOrEqual(-1e-9);
    expect(run(0.4).max).toBeLessThan(-0.01);
    expect(run(3).at1).toBeGreaterThan(run(1).at1);
  });
  it('is step-size independent (one big step == many small ones) because the solution is exact', () => {
    const a = makeSpring(1, 2), b = makeSpring(1, 2);
    springStep(a, 0.3, 9, 0.5, 1.0); for (let i = 0; i < 1000; i++) springStep(b, 0.3, 9, 0.5, 0.001);
    expect(a.x).toBeCloseTo(b.x, 8); expect(a.v).toBeCloseTo(b.v, 8);
  });
  it('a velocity kick produces a bounded excursion that decays (landing / bump behaviour)', () => {
    const s = makeSpring(); springKick(s, -1.2); let peak = 0;
    for (let i = 0; i < 600; i++) { springStep(s, 0, 18, 0.55, 1 / 120); peak = Math.max(peak, Math.abs(s.x)); }
    expect(peak).toBeGreaterThan(0.01); expect(peak).toBeLessThan(0.2); expect(Math.abs(s.x)).toBeLessThan(1e-4);
  });
  it('omega = 0 just coasts; dt <= 0 is a no-op', () => {
    const s = makeSpring(1, 2); springStep(s, 0, 0, 1, 0.5); expect(s.x).toBeCloseTo(2, 9);
    springStep(s, 0, 5, 1, 0); springStep(s, 0, 5, 1, -1); expect(s.x).toBeCloseTo(2, 9);
  });
});
