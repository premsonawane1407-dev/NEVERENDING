import { describe, expect, it } from 'vitest';
import { hash32, mulberry32, segmentRng } from '../../src/core/Rng';

describe('Rng', () => {
  it('hash32 is deterministic and sensitive to every input', () => {
    expect(hash32(1, 2, 3)).toBe(hash32(1, 2, 3));
    const base = hash32(1, 2, 3);
    expect(hash32(2, 2, 3)).not.toBe(base);
    expect(hash32(1, 3, 3)).not.toBe(base);
    expect(hash32(1, 2, 4)).not.toBe(base);
  });

  it('same segment + layer reproduces the same stream; different layers differ', () => {
    const a = segmentRng(1234, 42, 0);
    const b = segmentRng(1234, 42, 0);
    const c = segmentRng(1234, 42, 1);
    const sa = Array.from({ length: 8 }, () => a());
    const sb = Array.from({ length: 8 }, () => b());
    const sc = Array.from({ length: 8 }, () => c());
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
  });

  it('negative segment indices (walking back past the start) are valid and stable', () => {
    const a = segmentRng(7, -5, 2);
    const b = segmentRng(7, -5, 2);
    expect(a()).toBe(b());
  });

  it('mulberry32 stays in [0,1) and is roughly uniform', () => {
    const r = mulberry32(99);
    const n = 20000;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / n).toBeGreaterThan(0.48);
    expect(sum / n).toBeLessThan(0.52);
  });
});
