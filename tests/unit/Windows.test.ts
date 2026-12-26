import { describe, expect, it } from 'vitest';
import { fits, windowGeom, WINDOWS } from '../../src/gameplay/Windows';
import type { HouseWindow } from '../../src/world/interiors/Furnisher';

const win = (o: Partial<HouseWindow> = {}): HouseWindow => ({ id: 'h:win0', house: 'h', x: 0, z: 0, y: 1.4, out: 0, w: 1.1, h: 1.3, sill: 0.74, floor: 0, ...o });

describe('escaping through a window', () => {
  it('a person fits through the lower half of an ordinary window (IRC R310 sizes)', () => {
    expect(fits(win())).toBe(true);
    expect(fits(win({ w: 0.4 }))).toBe(false);                  // too narrow
    expect(fits(win({ h: 0.9 }))).toBe(false);                  // the raised sash leaves too low an opening
    expect(fits(win({ sill: WINDOWS.maxSill + 0.1 }))).toBe(false);   // a sill higher than an escape window's
  });
  it('the climb goes through the wall\'s middle, head down under the raised sash', () => {
    const g = windowGeom(win({ out: Math.PI / 2 }));
    expect(g.nx).toBeCloseTo(1); expect(g.nz).toBeCloseTo(0);
    expect(g.mx).toBeCloseTo(-0.1);                             // the window is given at the wall's outer face
    expect(g.dip).toBeGreaterThanOrEqual(0.3); expect(g.dip).toBeLessThanOrEqual(0.75);
    expect(windowGeom(win({ h: 1.2, sill: 0.5 })).dip).toBeGreaterThan(g.dip);   // a lower opening, the head further down
  });
});
