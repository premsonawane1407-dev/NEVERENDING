import { describe, expect, it } from 'vitest';
import { Reload, RELOAD } from '../../src/gun/reload';
import { Cylinder } from '../../src/gun/cylinder';
import { GunHost } from '../../src/gun/GunHost';

const DT = 1 / 60;
function drive(r: Reload, c: Cylinder, secs: number, o: { press?: boolean; held?: boolean; stop?: boolean; fear?: number }, pocket: { n: number }): string[] {
  const ev: string[] = []; const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) { r.update(DT, { press: !!o.press && i === 0, held: !!o.held, stop: !!o.stop, fear: o.fear ?? 0 }, true, c, () => pocket.n, () => (pocket.n > 0 ? (pocket.n--, true) : false)); ev.push(...r.events); }
  return ev;
}

describe('checking and reloading (src/gun/reload.ts)', () => {
  it('a short press checks: the cylinder swings out, a look, and shut; nothing changes in it', () => {
    const r = new Reload(), c = Cylinder.found(2), pocket = { n: 1 }; const before = [...c.chambers];
    const ev = drive(r, c, 0.05, { press: true, held: true }, pocket); expect(c.open).toBe(true); expect(ev).toContain('opened');
    const ev2 = drive(r, c, 2.5, {}, pocket); expect(ev2).toContain('closed'); expect(ev2).toContain('done'); expect(r.active).toBe(false);
    expect(c.open).toBe(false); expect(c.chambers).toEqual(before); expect(pocket.n).toBe(1);
  });

  it('held, it reloads: the empties out, the loose round in, shut; the live ones stay', () => {
    const r = new Reload(), c = Cylinder.found(2), pocket = { n: 1 };
    const ev = drive(r, c, 8, { press: true, held: true }, pocket);
    expect(ev).toContain('ejected'); expect(ev).toContain('loaded'); expect(ev.at(-1)).toBe('done');
    expect(r.dropped).toBe(4); expect(c.live()).toBe(3); expect(c.fired()).toBe(0); expect(pocket.n).toBe(0); expect(c.open).toBe(false);
  });

  it('each round takes about 1.2 s, longer frightened', () => {
    const time = (fear: number): number => { const r = new Reload(), c = Cylinder.found(0), pocket = { n: 6 }; let t = 0; drive(r, c, DT, { press: true, held: true, fear }, pocket); while (r.active && t < 30) { drive(r, c, DT, { held: true, fear }, pocket); t += DT; } return t; };
    const calm = time(0), scared = time(1);
    expect(calm).toBeGreaterThan(6 * 1.1); expect(calm).toBeLessThan(6 * 1.2 + 3.5); expect(scared).toBeGreaterThan(calm + 6 * 0.6);
    expect(RELOAD.fetch + RELOAD.insert).toBeCloseTo(1.2);
  });

  it('stopped part way, the rounds already in stay in and the cylinder is shut', () => {
    const r = new Reload(), c = Cylinder.found(0), pocket = { n: 6 };
    drive(r, c, 4.4, { press: true, held: true }, pocket); const mid = c.live(); expect(mid).toBeGreaterThanOrEqual(1);
    drive(r, c, 3, { stop: true }, pocket); expect(r.active).toBe(false); expect(c.open).toBe(false); expect(c.live()).toBeGreaterThanOrEqual(mid); expect(c.live()).toBeLessThan(6);
  });

  it('with nothing to do, holding R is only a check', () => {
    const r = new Reload(), c = new Cylinder(); for (let i = 0; i < 6; i++) c.chambers[i] = 'live'; const pocket = { n: 2 };
    const ev = drive(r, c, 3, { press: true, held: true }, pocket); expect(ev).not.toContain('ejected'); expect(r.mode).toBe('check'); expect(pocket.n).toBe(2);
  });
});

describe('the reload in the hands (GunHost)', () => {
  const calm = { fear: 0, effort: 0, crouch: 0, speed: 0, hiding: false };
  it('works only with the gun lowered; nothing fires while the cylinder is open; raising it stops the reload', () => {
    const g = new GunHost(); g.give(2, 1); const up = (aim: boolean, keys: string[] = [], reload = false, fire = false): void => { g.update(DT, keys, keys.length, { aim, fire, busy: false, reload }, calm); };
    up(false, ['KeyR'], true); expect(g.reload.active).toBe(false);                     // not in the hand yet
    up(false, ['Digit1']); for (let i = 0; i < 80; i++) up(false); expect(g.state.phase).toBe('lowered');
    up(false, ['KeyR'], true); for (let i = 0; i < 60; i++) up(false, [], true, true); expect(g.cylinder.open).toBe(true); expect(g.shots).toBe(0);
    for (let i = 0; i < 30; i++) up(true, [], true); expect(g.reload.active).toBe(true);           // the aim waits for the cylinder to shut
    for (let i = 0; i < 90; i++) up(true); expect(g.reload.active).toBe(false); expect(g.cylinder.open).toBe(false);
    for (let i = 0; i < 40; i++) up(true); expect(g.state.phase).toBe('aimed');
  });
});
