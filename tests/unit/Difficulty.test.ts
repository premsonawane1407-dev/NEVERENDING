import { describe, expect, it } from 'vitest';
import { level, LEVELS } from '../../src/hunt/difficulty';
import { Hunt, HUNT_DEFAULTS, type HuntConfig, type HuntWorld } from '../../src/hunt/Hunt';

const world = {} as HuntWorld;                                        // tuning does not look at the street
const cfg = (id: (typeof LEVELS)[number]['id']): HuntConfig => { const h = new Hunt(world); h.tune(level(id).tune); return h.cfg; };

describe('difficulty', () => {
  it('offers Easy to Extreme, and Normal is the hunt as it was', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(['easy', 'normal', 'difficult', 'extreme']);
    expect(cfg('normal')).toEqual(HUNT_DEFAULTS);
  });
  it('gets harder step by step in what she can do', () => {
    const all = LEVELS.map((l) => cfg(l.id));
    const up: Array<keyof HuntConfig> = ['walk', 'sprint', 'lurch', 'hearRun', 'hearWalk', 'searchFor', 'sight', 'loseSightAfter', 'chargeWithin'];
    const down: Array<keyof HuntConfig> = ['hitsToKill', 'windup', 'returnMin', 'returnMax', 'patience', 'meetGrace'];
    for (let i = 1; i < all.length; i++) {
      for (const k of up) expect(all[i]![k], `${k} at ${LEVELS[i]!.id}`).toBeGreaterThanOrEqual(all[i - 1]![k]);
      for (const k of down) expect(all[i]![k], `${k} at ${LEVELS[i]!.id}`).toBeLessThanOrEqual(all[i - 1]![k]);
    }
    expect(all.map((c) => c.hitsToKill)).toEqual([3, 2, 2, 1]);
    for (const c of all) expect(c.strikeAt).toBeGreaterThan(c.windup);
  });
  it('can always be outrun on Easy, and her burst cannot be on Extreme', () => {
    const you = 3.45;                                                 // your sprint (m/s)
    const mean = (c: HuntConfig): number => (c.sprint * c.sprintFor + c.lurch * c.lurchFor) / (c.sprintFor + c.lurchFor);
    expect(mean(cfg('easy'))).toBeLessThan(you * 0.85);
    expect(cfg('extreme').sprint).toBeGreaterThan(you * 1.3);
    expect(mean(cfg('extreme'))).toBeGreaterThan(you);
  });
  it('changing back leaves nothing behind, and what the hunt was built with still wins', () => {
    const h = new Hunt(world, { returnMin: 15 });
    h.tune(level('extreme').tune); expect(h.cfg.returnMin).toBe(15); expect(h.cfg.hitsToKill).toBe(1);
    h.tune(level('normal').tune); expect(h.cfg).toEqual({ ...HUNT_DEFAULTS, returnMin: 15 });
  });
});
