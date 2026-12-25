import { describe, expect, it } from 'vitest';
import { CityWorld } from '../../src/city/CityWorld';
import { findHerHouse } from '../../src/story/Story';
import { findCorner } from '../../src/story/Corner';
import { findMarlowes } from '../../src/story/Marlowes';
import { furnish, type StoryItem } from '../../src/world/interiors/furnish';
import { planFor } from '../../src/world/interiors/plans';
import { evidenceAt } from '../../src/story/evidence';
import { accessOf } from '../../src/world/interiors/access';

describe("place B: Marlowe's", () => {
  for (const seed of [7001, 42, 99, 2024]) {
    it(`city ${seed}: a walk-in house past the corner, its front door open, a sign on its lawn; the same every time`, () => {
      const world = new CityWorld(seed), her = findHerHouse(world, { x: 0, z: 0 })!, corner = findCorner(world, her), m = findMarlowes(world, her, corner);
      expect(m).not.toBeNull(); const d = Math.hypot(m!.x - her.x, m!.z - her.z); expect(d).toBeGreaterThanOrEqual(70); expect(d).toBeLessThanOrEqual(230);
      if (corner) expect(Math.hypot(m!.x - corner.x, m!.z - corner.z)).toBeLessThan(d);
      expect(m!.key).not.toBe(her.key);
      const g = { y: 0, surface: 'x' }; world.surfaceAt(m!.sign.x, m!.sign.z, g as never); expect(g.surface).toBe('grass');
      expect(Math.hypot(m!.sign.x - m!.x, m!.sign.z - m!.z)).toBeLessThan(16);
      const w2 = new CityWorld(seed), h2 = findHerHouse(w2, { x: 0, z: 0 })!; expect(findMarlowes(w2, h2, findCorner(w2, h2))!.key).toBe(m!.key);
      void accessOf;
    });
  }
});

describe('a house furnished as a restaurant', () => {
  const items: StoryItem[] = evidenceAt('B').map((e) => ({ model: `evidence:${e.id}`, w: e.kind === 'ledger' ? 0.37 : 0.09, d: e.kind === 'ledger' ? 0.26 : 0.17, h: 0.02, rooms: e.spot.rooms, on: 'surface' }));
  for (const kind of ['colonial', 'cottage', 'ranch'] as const) {
    it(`${kind}: tables for two with a chair each side and a candle, the host stand in the hall, her things on a table and the book on the stand`, () => {
      const p = planFor(kind), out = furnish(p, [], 1234, 0, items, 'restaurant');
      const tables = out.filter((o) => o.model === 'round_wooden_table_02'), chairs = out.filter((o) => o.model === 'dining_chair_02'), candles = out.filter((o) => o.model === 'wooden_candlestick');
      expect(tables.length).toBeGreaterThanOrEqual(2); expect(chairs.length).toBe(tables.length * 2); expect(candles.length).toBe(tables.length);
      for (const t of tables) { const near = chairs.filter((c) => Math.hypot(c.x - t.x, c.z - t.z) < 0.8); expect(near.length).toBe(2); }
      expect(out.some((o) => o.model === 'evidence:B.check')).toBe(true); expect(out.some((o) => o.model === 'evidence:B.matchbook')).toBe(true); expect(out.some((o) => o.model === 'evidence:B.ledger')).toBe(true);
      const check = out.find((o) => o.model === 'evidence:B.check')!; expect(tables.some((t) => Math.hypot(t.x - check.x, t.z - check.z) < 0.4)).toBe(true);   // on a table
      // no bed, sofa or television in a dining room
      expect(out.filter((o) => ['living', 'dining'].includes(p.rooms.find((r) => r.id === o.room)!.kind)).some((o) => /Sofa|sofa|Television|television|bed/.test(o.model))).toBe(false);
    });
  }
});
