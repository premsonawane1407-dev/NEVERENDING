import { describe, expect, it } from 'vitest';
import { Cylinder } from '../../src/gun/cylinder';
import { GunState, GUN_TIMES } from '../../src/gun/GunState';
import { AIM, aimSway, mechanicalSpread, type AimFeel } from '../../src/gun/aim';

const run = (g: GunState, secs: number, i: { toggle?: boolean; aim?: boolean; busy?: boolean }, dt = 1 / 60): void => {
  let first = true; for (let t = 0; t < secs; t += dt) { g.update(dt, { toggle: !!i.toggle && first, aim: !!i.aim, busy: !!i.busy }); first = false; }
};

describe('the revolver\'s chambers (src/gun/cylinder.ts)', () => {
  it('is found as the detective left it: four fired cases, two live rounds, and the next pull fires', () => {
    const c = Cylinder.found(2);
    expect(c.live()).toBe(2); expect(c.fired()).toBe(4);
    expect(c.pull()).toBe('bang'); expect(c.pull()).toBe('bang');
    for (let i = 0; i < 4; i++) expect(c.pull()).toBe('click');   // round the cylinder: only fired cases left
    expect(c.live()).toBe(0); expect(c.fired()).toBe(6);
  });
  it('Extreme leaves one round', () => { const c = Cylinder.found(1); expect(c.live()).toBe(1); expect(c.pull()).toBe('bang'); expect(c.pull()).toBe('click'); });
  it('turns one chamber a pull, the way a Colt turns: the chamber on the left comes up', () => {
    const c = new Cylinder(); c.top = 0; c.pull(); expect(c.top).toBe(5); c.pull(); expect(c.top).toBe(4);
  });
  it('cocking turns it at once, and the light pull then fires the chamber already under the hammer', () => {
    const c = new Cylinder(); c.chambers[5] = 'live'; c.top = 0;
    expect(c.cock()).toBe(true); expect(c.top).toBe(5); expect(c.cocked).toBe(true);
    expect(c.pull()).toBe('bang'); expect(c.top).toBe(5); expect(c.cocked).toBe(false);
  });
  it('does nothing swung out; the ejector drops only the fired cases; loose rounds go where the next pulls find them', () => {
    const c = Cylinder.found(2); c.pull();   // one live left, the hammer on a fired case
    c.swingOut(); expect(c.pull()).toBe(null);
    expect(c.eject()).toBe(5); expect(c.live()).toBe(1);
    const at = c.load(); expect(at).toBe((c.next() + 5) % 6);   // the round left from before comes up next; the new one goes in the chamber after it
    c.close(); expect(c.pull()).toBe('bang');
    expect(c.pull()).toBe('bang');
    expect(c.pull()).toBe('click');
  });
  it('cannot load shut or full', () => { const c = new Cylinder(); expect(c.load()).toBe(-1); c.swingOut(); for (let i = 0; i < 6; i++) expect(c.load()).toBeGreaterThanOrEqual(0); expect(c.load()).toBe(-1); expect(c.hasRoom()).toBe(false); });
});

describe('the gun in the hands (src/gun/GunState.ts)', () => {
  it('does nothing until it is had', () => { const g = new GunState(); run(g, 1, { toggle: true }); expect(g.phase).toBe('away'); });
  it('draws to a low ready, raises while the button is held, lowers when it is let go, and is put away', () => {
    const g = new GunState(); g.owned = true;
    run(g, GUN_TIMES.draw / 2, { toggle: true }); expect(g.phase).toBe('drawing'); expect(g.drawn).toBeGreaterThan(0.3); expect(g.drawn).toBeLessThan(0.7);
    run(g, GUN_TIMES.draw, {}); expect(g.phase).toBe('lowered'); expect(g.drawn).toBe(1); expect(g.aim).toBe(0);
    run(g, GUN_TIMES.raise + 0.05, { aim: true }); expect(g.phase).toBe('aimed'); expect(g.ready).toBe(true);
    run(g, 0.5, { aim: true }); expect(g.held).toBeGreaterThan(0.4);
    run(g, GUN_TIMES.lower + 0.05, {}); expect(g.phase).toBe('lowered');
    run(g, GUN_TIMES.stow + 0.05, { toggle: true }); expect(g.phase).toBe('away'); expect(g.drawn).toBe(0);
  });
  it('lowers when the hands are needed, and cannot be raised meanwhile', () => {
    const g = new GunState(); g.owned = true; run(g, 2, { toggle: true }); run(g, 1, { aim: true }); expect(g.phase).toBe('aimed');
    run(g, 0.5, { aim: true, busy: true }); expect(g.phase).toBe('lowered');
  });
  it('a raise let go halfway comes down from where it was, without a jump', () => {
    const g = new GunState(); g.owned = true; run(g, 2, { toggle: true });
    run(g, GUN_TIMES.raise / 2, { aim: true }); const k = g.aim; g.update(1 / 600, { toggle: false, aim: false, busy: false });
    expect(Math.abs(g.aim - k)).toBeLessThan(0.15);
  });
});

describe('the aim\'s wander (src/gun/aim.ts)', () => {
  const base: AimFeel = { time: 0, fear: 0, breathRate: 14, debt: 0, pulse: 0, heart: 0, held: 3, pull: 0, cocked: false, crouch: 0, speed: 0 };
  const spread = (f: Partial<AimFeel>, phaseRate = 14): number => {
    let m = 0, ph = 0; for (let t = 0; t < 20; t += 1 / 60) { ph = (ph + phaseRate / 60 / 60) % 1; const s = aimSway({ ...base, ...f, time: t }, ph); m = Math.max(m, Math.hypot(s.yaw, s.pitch)); } return m;
  };
  it('a calm, steady hold wanders well under a degree', () => { expect(spread({})).toBeLessThan(0.8); });
  it('fear and being out of breath make it worse; crouching steadies it', () => {
    const calm = spread({}), afraid = spread({ fear: 1 }), winded = spread({ debt: 1, breathRate: 44 }, 44), low = spread({ debt: 1, breathRate: 44, crouch: 1 }, 44);
    expect(afraid).toBeGreaterThan(calm * 1.5); expect(winded).toBeGreaterThan(calm * 1.5); expect(low).toBeLessThan(winded);
  });
  it('just raised, it overshoots and settles within about a second', () => {
    const at = (held: number): number => Math.abs(aimSway({ ...base, held, time: 0 }, 0).pitch);
    expect(at(0)).toBeGreaterThan(AIM.settle.amp * 0.8); expect(at(1.2)).toBeLessThan(0.4);
  });
  it('a heavy double-action pull drags the shot low and left; cocked, it barely moves', () => {
    const da = aimSway({ ...base, pull: 1 }, 0.25), sa = aimSway({ ...base, pull: 1, cocked: true }, 0.25), none = aimSway({ ...base, pull: 0 }, 0.25);
    expect(da.pitch).toBeLessThan(none.pitch - 0.5); expect(da.yaw).toBeLessThan(none.yaw - 0.3); expect(Math.abs(sa.pitch - none.pitch)).toBeLessThan(0.2);
  });
  it('the gun itself groups within about 1.5 mrad', () => { for (const [u, v] of [[0, 0], [1, 0.3], [0.5, 0.8]] as const) { const s = mechanicalSpread(u, v); expect(Math.hypot(s.yaw, s.pitch)).toBeLessThanOrEqual(0.0015 + 1e-9); } });
});
