import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CityWorld } from '../../src/city/CityWorld';
import { findSpawn } from '../../src/city/CityScene';
import { carriedQuat } from '../../src/hunt/armSaw';
import { findSafeHouse } from '../../src/hunt/SafeHouse';

const seeded = (s: number) => (): number => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

describe('the lit house you have to reach', () => {
  const world = new CityWorld(7001), from = findSpawn(world);
  it('is a few streets away, with its front walk facing the house', () => {
    for (let n = 1; n <= 6; n++) {
      const t0 = performance.now(), h = findSafeHouse(world, from, 150, 230, seeded(n * 991))!;
      console.info(`[safe house] ${n}: ${Math.hypot(h.x - from.x, h.z - from.z).toFixed(0)} m in ${(performance.now() - t0).toFixed(0)} ms`);
      expect(h).not.toBeNull();
      const d = Math.hypot(h.x - from.x, h.z - from.z); expect(d).toBeGreaterThanOrEqual(150); expect(d).toBeLessThanOrEqual(230);
      // the house stands behind the spot: its front (local +z) looks at it
      const front = new Vector3(Math.sin(h.house.yaw), 0, Math.cos(h.house.yaw)), to = new Vector3(h.x - h.house.x, 0, h.z - h.house.z);
      expect(front.dot(to)).toBeGreaterThan(2);
      expect(world.lib.variants[h.variant]!.glb).toBeFalsy();
    }
  }, 30000);
  it('gives up rather than inventing one', () => { expect(findSafeHouse(world, from, 0.1, 0.2, seeded(5))).toBeNull(); });
});

describe('the saw as she carries it', () => {
  it('points its bar (+x) where it is told and stays upright', () => {
    const q = carriedQuat(52, -24), bar = new Vector3(1, 0, 0).applyQuaternion(q), up = new Vector3(0, 1, 0).applyQuaternion(q), D = Math.PI / 180;
    expect(bar.x).toBeCloseTo(Math.sin(52 * D) * Math.cos(24 * D)); expect(bar.y).toBeCloseTo(-Math.sin(24 * D)); expect(bar.z).toBeCloseTo(Math.cos(52 * D) * Math.cos(24 * D));
    expect(up.y).toBeGreaterThan(0.85);
  });
});
