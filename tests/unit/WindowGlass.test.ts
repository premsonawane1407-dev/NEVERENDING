import { describe, expect, it } from 'vitest';
import { PlaneGeometry } from 'three';
import { reseed, tagPane, windowSeed, windowSpillGeometry } from '../../src/world/WindowGlass';
import { buildHouse } from '../../src/world/House';

describe('window glass', () => {
  it('gives every window of a house its own seed, the same each time, without changing the house', () => {
    const a = buildHouse({ kind: 'colonial', colorway: 1, seed: 108, garage: 'left', litWindows: 1 }), b = buildHouse({ kind: 'colonial', colorway: 1, seed: 108, garage: 'left', litWindows: 1 });
    expect(a.windowList.map((w) => w.seed)).toEqual(b.windowList.map((w) => w.seed));
    expect(new Set(a.windowList.map((w) => w.seed)).size).toBe(a.windowList.length);
    for (const w of a.windowList) { expect(w.seed).toBeGreaterThanOrEqual(0); expect(w.seed).toBeLessThan(1); }
    for (const g of Object.values(a.windows)) if (g) expect(g.getAttribute('aWin').itemSize).toBe(4);
  });
  it('reseeds a merged copy and stays inside 0..1', () => {
    const g = tagPane(new PlaneGeometry(1, 1.4), 0.9, 1, 1.4); reseed(g, 0.35);
    const a = g.getAttribute('aWin'); for (let i = 0; i < a.count; i++) { expect(a.getX(i)).toBeCloseTo(0.25, 5); expect(a.getY(i)).toBe(1); expect(a.getZ(i)).toBeCloseTo(1.4, 5); }
    expect(windowSeed(101, 2)).not.toBe(windowSeed(101, 3));
  });
  it('throws a pool of light on the ground out in front of the window, and no glow on the wall around it', () => {
    const w = { x: 2, y: 1.6, z: 4, w: 0.9, h: 1.3, ry: 0, seed: 0.3 }, g = windowSpillGeometry([w])!, p = g.getAttribute('position'), k = g.getAttribute('aWin');
    let pool = 0, haze = 0;
    for (let i = 0; i < p.count; i++) {
      if (k.getW(i) === 2) { pool++; expect(p.getY(i)).toBeCloseTo(0.03, 5); expect(p.getZ(i)).toBeGreaterThanOrEqual(4 - 1e-6); }      // on the ground, from the wall outward
      else { haze++; expect(p.getZ(i)).toBeCloseTo(4.06, 5); }                                                                  // just off the wall
    }
    expect(pool).toBeGreaterThan(0); expect(haze).toBe(0);
    expect(windowSpillGeometry([])).toBeNull();
  });
});
