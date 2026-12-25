import { describe, expect, it } from 'vitest';
import { CityWorld } from '../../src/city/CityWorld';
import { findHerHouse } from '../../src/story/Story';
import { CORNER_LAYOUT, findCorner } from '../../src/story/Corner';

describe('place C: the street corner', () => {
  for (const seed of [7001, 42, 99, 2024]) {
    it(`city ${seed}: the nearest crossroads to her house, the three pieces where they fell (gutter, sidewalk, kerb), the same every time`, () => {
      const world = new CityWorld(seed), her = findHerHouse(world, { x: 0, z: 0 }); expect(her).not.toBeNull();
      const c = findCorner(world, her!); expect(c).not.toBeNull(); const k = c!;
      expect(Math.hypot(k.x - her!.x, k.z - her!.z)).toBeGreaterThanOrEqual(35);
      expect(k.spots.map((s) => s.id)).toEqual(CORNER_LAYOUT.map((l) => l.id));
      const g = { y: 0, surface: 'grass' as const as string };
      for (const [i, s] of k.spots.entries()) {
        world.surfaceAt(s.x, s.z, g as never); expect(g.surface).toBe(CORNER_LAYOUT[i]!.surface);
        expect(Math.abs(s.y - world.groundY(s.x, s.z))).toBeLessThan(1e-6);
        expect(Math.hypot(s.x - k.x, s.z - k.z)).toBeLessThan(20);                    // a few steps from the crossing
      }
      const again = findCorner(new CityWorld(seed), findHerHouse(new CityWorld(seed), { x: 0, z: 0 })!);
      expect(again!.node).toBe(k.node); expect(again!.spots[0]!.x).toBeCloseTo(k.spots[0]!.x, 9);
    });
  }
});
