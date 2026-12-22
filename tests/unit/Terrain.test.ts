import { describe, expect, it } from 'vitest';
import { Terrain, noise2 } from '../../src/world/Terrain';
import { mulberry32 } from '../../src/core/Rng';

const T = new Terrain();

describe('Terrain: a pure world-space function', () => {
  it('is deterministic and depends on the seed', () => {
    const a = new Terrain({ seed: 5 }), b = new Terrain({ seed: 5 }), c = new Terrain({ seed: 6 });
    for (const [x, z] of [[0, 0], [123.4, -987.6], [-5000, 4200.5]] as const) { expect(a.height(x, z)).toBe(b.height(x, z)); expect(a.height(x, z)).not.toBe(c.height(x, z)); }
  });
  it('noise stays in about [-1, 1] and is smooth', () => {
    const r = mulberry32(1); let lo = 9, hi = -9, worst = 0;
    for (let i = 0; i < 20000; i++) { const x = r() * 500 - 250, y = r() * 500 - 250, v = noise2(x, y, 3); lo = Math.min(lo, v); hi = Math.max(hi, v); worst = Math.max(worst, Math.abs(noise2(x + 0.01, y, 3) - v) / 0.01); }
    expect(lo).toBeGreaterThan(-1.05); expect(hi).toBeLessThan(1.05); expect(worst).toBeLessThan(4);
  });
  it('flat when amplitude is 0', () => { const f = new Terrain({ amplitude: 0 }); expect(f.height(10, 20)).toBe(0); expect(f.grade(10, 20)).toBe(0); });

  it('has no seams: heights match across arbitrary chunk boundaries from either side', () => {
    const r = mulberry32(2); let worst = 0;
    for (const size of [32, 64, 96, 128, 250]) for (let k = 0; k < 400; k++) {
      const bx = Math.round((r() * 60 - 30)) * size, z = r() * 4000 - 2000, e = 1e-7;
      worst = Math.max(worst, Math.abs(T.height(bx - e, z) - T.height(bx + e, z)), Math.abs(T.height(z, bx - e) - T.height(z, bx + e)));
    }
    expect(worst).toBeLessThan(1e-5);
  });
  it('is Lipschitz-bounded: no cliffs or jumps anywhere (full surface incl. detail)', () => {
    const r = mulberry32(3); let worst = 0;
    for (let i = 0; i < 30000; i++) { const x = r() * 6000 - 3000, z = r() * 6000 - 3000, a = r() * 6.283, s = 0.25; worst = Math.max(worst, Math.abs(T.height(x + Math.cos(a) * s, z + Math.sin(a) * s) - T.height(x, z)) / s); }
    expect(worst).toBeLessThan(0.14);
  });
});

describe('Terrain: gentle streets, occasional hills', () => {
  const grades: number[] = []; const r = mulberry32(4);
  for (let i = 0; i < 40000; i++) grades.push(T.grade(r() * 6000 - 3000, r() * 6000 - 3000));
  grades.sort((a, b) => a - b); const q = (p: number): number => grades[Math.min(grades.length - 1, Math.floor(p * grades.length))] as number;
  it('most of the world is gentle', () => { expect(q(0.5)).toBeLessThan(0.019); expect(q(0.9)).toBeLessThan(0.034); });
  it('never exceeds the road grade limit', () => { expect(q(0.999)).toBeLessThan(0.06); expect(grades[grades.length - 1]).toBeLessThan(0.07); });
  it('hilly districts exist but are a minority', () => { const steep = grades.filter((g) => g > 0.04).length / grades.length; expect(steep).toBeGreaterThan(0.004); expect(steep).toBeLessThan(0.08); });
  it('districts differ: some 200 m stretches are almost flat, some are noticeably graded', () => {
    const means: number[] = []; for (let i = 0; i < 300; i++) { let s = 0; const x = r() * 6000 - 3000, z = r() * 6000 - 3000; for (let k = 0; k < 20; k++) s += Math.abs(T.gradeZ(x, z + k * 10)); means.push(s / 20); }
    means.sort((a, b) => a - b); expect(means[Math.floor(means.length * 0.1)]).toBeLessThan(0.008); expect(means[Math.floor(means.length * 0.95)]).toBeGreaterThan(0.017);
  });
  it('no mountains: street level stays within a few metres of the local mean over 300 m', () => {
    let worst = 0; for (let i = 0; i < 400; i++) { const x = r() * 6000 - 3000, z = r() * 6000 - 3000; let lo = 99, hi = -99; for (let k = 0; k < 30; k++) { const s = T.street(x, z + k * 10); lo = Math.min(lo, s); hi = Math.max(hi, s); } worst = Math.max(worst, hi - lo); }
    expect(worst).toBeLessThan(11);
  });
  it('lawn detail is subtle', () => { let m = 0; for (let i = 0; i < 5000; i++) m = Math.max(m, Math.abs(T.detail(r() * 2000, r() * 2000))); expect(m).toBeLessThan(0.2); });
});
