import { describe, expect, it } from 'vitest';
import { ENDING, endingAt, herSpot, type EndingPlace } from '../../src/hunt/EndingShot';

const P: EndingPlace = { spot: { x: 0, y: 0, z: 0 }, out: { x: 0, z: 1 } };

describe('the endings\u2019 last shots', () => {
  it('Escape: from the porch, her across the street facing the house; it opens and closes in black', () => {
    const h = herSpot(P); expect(h.z).toBeGreaterThan(10); expect(Math.hypot(h.x, h.z)).toBeLessThan(20);
    const m = endingAt('escape', 3, P); expect(m.her).not.toBeNull(); expect(m.black).toBe(0); expect(m.cam.z).toBeLessThan(0.5);   // (on the porch, behind the front walk)
    expect(endingAt('escape', 0, P).black).toBe(1); expect(endingAt('escape', ENDING.escape.length, P).black).toBe(1);
  });
  it('Truth: no one in the street, the lights go out, then the screen whitens', () => {
    expect(endingAt('truth', 1, P).her).toBeNull(); expect(endingAt('truth', 1, P).lit).toBe(true); expect(endingAt('truth', ENDING.truth.lightsOut + 0.1, P).lit).toBe(false);
    expect(endingAt('truth', 3, P).white).toBe(0); expect(endingAt('truth', ENDING.truth.length - 0.2, P).white).toBeCloseTo(1, 1);
  });
});
