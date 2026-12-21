import { describe, expect, it } from 'vitest';
import { lumaStatsFromRGBA } from '../../src/core/Renderer';

const fill = (w: number, h: number, rgb: [number, number, number]): Uint8Array => {
  const b = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { b[i * 4] = rgb[0]; b[i * 4 + 1] = rgb[1]; b[i * 4 + 2] = rgb[2]; b[i * 4 + 3] = 255; }
  return b;
};

describe('lumaStatsFromRGBA (the shared statistic used for captures and reference images)', () => {
  it('black: zero luma, 100 % crushed, 0 % clipped', () => {
    const s = lumaStatsFromRGBA(fill(8, 8, [0, 0, 0]), 8, 8);
    expect(s.meanLuma).toBe(0); expect(s.crushedPct).toBe(100); expect(s.clippedPct).toBe(0); expect(s.meanSat).toBe(0);
  });
  it('white: full luma, 100 % clipped, zero saturation', () => {
    const s = lumaStatsFromRGBA(fill(8, 8, [255, 255, 255]), 8, 8);
    expect(s.meanLuma).toBeCloseTo(1, 6); expect(s.clippedPct).toBe(100); expect(s.crushedPct).toBe(0); expect(s.meanSat).toBe(0);
  });
  it('Rec.709 weights: pure green is brighter than pure red, which is brighter than pure blue', () => {
    const r = lumaStatsFromRGBA(fill(4, 4, [255, 0, 0]), 4, 4).meanLuma, g = lumaStatsFromRGBA(fill(4, 4, [0, 255, 0]), 4, 4).meanLuma, b = lumaStatsFromRGBA(fill(4, 4, [0, 0, 255]), 4, 4).meanLuma;
    expect(r).toBeCloseTo(0.2126, 3); expect(g).toBeCloseTo(0.7152, 3); expect(b).toBeCloseTo(0.0722, 3);
  });
  it('HSV saturation of a pure colour is 1; percentiles of a half-dark/half-light frame straddle the gap', () => {
    expect(lumaStatsFromRGBA(fill(4, 4, [255, 0, 0]), 4, 4).meanSat).toBe(1);
    const w = 10, h = 10, buf = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { const v = i < 50 ? 10 : 200; buf[i * 4] = buf[i * 4 + 1] = buf[i * 4 + 2] = v; buf[i * 4 + 3] = 255; }
    const s = lumaStatsFromRGBA(buf, w, h);
    expect(s.p5).toBeLessThan(0.1); expect(s.p95).toBeGreaterThan(0.7); expect(s.crushedPct).toBe(50);
  });
});
