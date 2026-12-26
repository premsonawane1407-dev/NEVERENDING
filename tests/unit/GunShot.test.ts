import { describe, expect, it } from 'vitest';
import { bulletPasses, followShot, hitCylinder, partAt, recoilCurve, RECOIL, SHOT, shotDirection, type Capsule } from '../../src/gun/shot';
import { GunHost, TRIGGER } from '../../src/gun/GunHost';
import { aimSway, mechanicalSpread } from '../../src/gun/aim';
import { Cylinder } from '../../src/gun/cylinder';
import { CollisionWorld } from '../../src/physics/Collision2D';

const her = (x: number, z: number): Capsule => ({ x, y: 0, z, r: SHOT.her.r, foot: SHOT.her.foot, height: SHOT.her.height });
const open = (): number => Infinity;
const noWalls = (_ox: number, _oz: number, _dx: number, _dz: number, maxH: number): number => maxH;
const eye = { x: 0, y: 1.62, z: 0 };

describe('where a shot goes (src/gun/shot.ts)', () => {
  it('leaves along the view, turned by the wander the way it is drawn (+ right, + up)', () => {
    const d = shotDirection(0, 0, 0, 0, 0, 0); expect(d.z).toBeCloseTo(-1); expect(d.x).toBeCloseTo(0);
    const r = shotDirection(0, 0, 2, 0, 0, 0); expect(r.x).toBeGreaterThan(0);        // a wander to the right goes right
    const u = shotDirection(0, 0, 0, 2, 0, 0); expect(u.y).toBeGreaterThan(0);
    const l = shotDirection(Math.PI / 2, 0, 0, 0, 0, 0); expect(l.x).toBeCloseTo(-1);   // yaw + turns left, as the player's
    expect(Math.hypot(r.x, r.y, r.z)).toBeCloseTo(1);
  });

  it('a steady aim at her middle hits her body; high hits the head, low the legs', () => {
    const at = (pitchDeg: number): ReturnType<typeof followShot> => { const d = shotDirection(0, 0, 0, pitchDeg, 0, 0); return followShot(eye, d, 0, her(0, -7), noWalls); };
    const mid = at(Math.atan2(1.1 - 1.62, 7) * 180 / Math.PI); expect(mid.stop).toBe('her'); expect(mid.part).toBe('body'); expect(mid.t).toBeCloseTo(7 - SHOT.her.r, 1);
    const hd = at(Math.atan2(1.72 - 1.62, 7) * 180 / Math.PI); expect(hd.part).toBe('head');
    const lg = at(Math.atan2(0.5 - 1.62, 7) * 180 / Math.PI); expect(lg.part).toBe('legs');
    expect(partAt(1.75, 1.86)).toBe('head'); expect(partAt(1.0, 1.86)).toBe('body'); expect(partAt(0.4, 1.86)).toBe('legs');
  });

  it('a shot past her side or over her head misses; one through a wall in front of her does not reach her', () => {
    const wide = shotDirection(0, 0, 3, -4, 0, 0); expect(followShot(eye, wide, 0, her(0, -7), noWalls).stop).not.toBe('her');   // 3 degrees at 7 m is 37 cm
    const high = shotDirection(0, 0, 0, 3, 0, 0); expect(followShot(eye, high, 0, her(0, -7), noWalls).stop).toBe('nothing');
    const wall = followShot(eye, shotDirection(0, 0, 0, -4, 0, 0), 0, her(0, -7), (_ox, _oz, _dx, _dz, maxH) => Math.min(maxH, 4));
    expect(wall.stop).toBe('wall'); expect(wall.t).toBeCloseTo(4 / Math.cos(4 * Math.PI / 180), 2);
  });

  it('a shot down at the floor stops on it', () => {
    const d = shotDirection(0, -0.5, 0, 0, 0, 0), o = followShot(eye, d, 0, null, noWalls);
    expect(o.stop).toBe('ground'); expect(o.point.y).toBeCloseTo(0, 5);
  });

  it('the cylinder test: inside it from above, beside it, and behind the shooter', () => {
    const c = her(0, -5);
    expect(hitCylinder({ x: 0, y: 3, z: -5 }, { x: 0, y: -1, z: 0 }, c, 10)?.h).toBeCloseTo(c.height);   // straight down onto her head
    expect(hitCylinder({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, c, 10)).toBeNull();                     // a metre to the side
    expect(hitCylinder(eye, { x: 0, y: 0, z: 1 }, c, 10)).toBeNull();                                        // she is behind
  });

  it('a bullet goes over a low fence and a car\'s roof, through a bush, and is stopped by a house or a privacy fence', () => {
    expect(bulletPasses('fence', 1.0, undefined, 1.4)).toBe(true);
    expect(bulletPasses('fence', 1.9, undefined, 1.4)).toBe(false);
    expect(bulletPasses('car', undefined, undefined, 1.6)).toBe(true); expect(bulletPasses('car', undefined, undefined, 1.0)).toBe(false);
    expect(bulletPasses('bush', undefined, undefined, 0.5)).toBe(true);
    expect(bulletPasses('house', undefined, undefined, 1.5)).toBe(false);
    // and through the street's collision itself: a low fence between, then a house
    const w = new CollisionWorld(8); const f = w.addBox(0, -3, 2, 0.05, 0, 'fence'); (f as { top?: number }).top = 1.0; w.addBox(0, -10, 4, 1, 0, 'house');
    const t = w.raycast(0, 0, 0, -1, 30, undefined, (c) => bulletPasses(c.tag, c.top, c.ceiling, 1.5)); expect(t).toBeCloseTo(9, 3);
    const low = w.raycast(0, 0, 0, -1, 30, undefined, (c) => bulletPasses(c.tag, c.top, c.ceiling, 0.6)); expect(low).toBeCloseTo(2.95, 3);
  });

  it('where shots go under a frightened person\'s sway: most hit her body at 5 m, few at 15 m (the plan\'s aim)', () => {
    const rate = (dist: number, fear: number): number => {
      let hits = 0; const N = 400;
      for (let i = 0; i < N; i++) {
        const t = i * 0.37 + 0.13, s = aimSway({ time: t, fear, breathRate: 30, debt: 0.4, pulse: 0.5, heart: fear, held: 1.2, pull: 1, cocked: false, crouch: 0, speed: 0 }, (i * 0.618) % 1);
        const sp = mechanicalSpread((i * 0.31) % 1, (i * 0.77) % 1), aimAt = Math.atan2(1.15 - 1.62, dist) * 180 / Math.PI;
        const o = followShot(eye, shotDirection(0, 0, s.yaw, s.pitch + aimAt, sp.yaw, sp.pitch), 0, her(0, -dist), noWalls);
        if (o.stop === 'her') hits++;
      }
      return hits / N;
    };
    expect(rate(5, 0.8)).toBeGreaterThan(0.6);
    expect(rate(15, 0.8)).toBeLessThan(rate(5, 0.8));
    expect(rate(5, 0)).toBeGreaterThanOrEqual(rate(5, 0.8));
    void open;
  });

  it('the recoil: up at once, the top at about 60 ms, back down by a third of a second', () => {
    expect(recoilCurve(0)).toBe(0); expect(recoilCurve(RECOIL.peak)).toBeCloseTo(1);
    expect(recoilCurve(0.02)).toBeGreaterThan(0.5); expect(recoilCurve(0.35)).toBeLessThan(0.06);
  });
});

const calm = { fear: 0, effort: 0, crouch: 0, speed: 0, hiding: false };
/** a GunHost drawn and up, ready to fire */
function ready(live = 2): GunHost {
  const g = new GunHost(); g.give(live); const step = (aim: boolean, toggle = false): void => { g.update(1 / 60, toggle ? ['Digit1'] : [], toggle ? 1 : 0, { aim, fire: false, busy: false }, calm); };
  step(false, true); for (let i = 0; i < 70; i++) step(false); for (let i = 0; i < 40; i++) step(true); expect(g.state.ready).toBe(true); return g;
}
const frames = (g: GunHost, secs: number, fire: boolean, keys: string[] = []): number => {
  let bangs = 0; const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) { g.update(1 / 60, i === 0 ? keys : [], i === 0 ? keys.length : 0, { aim: true, fire, busy: false }, calm); if (g.shot?.result === 'bang') bangs++; }
  return bangs;
};

describe('the trigger (src/gun/GunHost.ts)', () => {
  it('a double-action pull takes 0.3 s and fires the next live round; the trigger then has to be let go', () => {
    const g = ready(2); expect(frames(g, 0.2, true)).toBe(0); expect(g.triggerTravel).toBeGreaterThan(0.5);
    expect(frames(g, 0.15, true)).toBe(1); expect(g.cylinder.live()).toBe(1);
    expect(frames(g, 1.5, true)).toBe(0);                                                   // held down: nothing more
    frames(g, 0.3, false); expect(frames(g, 0.4, true)).toBe(1); expect(g.cylinder.live()).toBe(0);
    frames(g, 0.3, false); frames(g, 0.7, true); expect(g.clicks).toBe(1); expect(g.shots).toBe(2);   // the third pull: a fired case, a click
  });

  it('no second shot before the gun is back down (half a second), however fast the finger', () => {
    const g = ready(6); frames(g, 0.35, true); frames(g, 0.02, false);
    let bangs = 0; for (let k = 0; k < 4; k++) { bangs += frames(g, 0.32, true); bangs += frames(g, 0.02, false); }
    // four quick pulls in 1.36 s after the first shot: each needs 0.5 s of recovery plus its own 0.3 s pull
    expect(bangs).toBeLessThanOrEqual(2);
    expect(TRIGGER.da).toBeCloseTo(0.3);
  });

  it('let go early, nothing turns past where it got; let go after the lock, the cylinder has turned one chamber without a shot', () => {
    const g = ready(2); const top0 = g.cylinder.top;
    frames(g, 0.1, true); frames(g, 0.3, false); expect(g.cylinder.top).toBe(top0); expect(g.cylinder.live()).toBe(2);
    frames(g, 0.26, true); expect(g.triggerTravel).toBeGreaterThan(TRIGGER.lock); frames(g, 0.3, false);
    expect(g.cylinder.top).toBe((top0 + 5) % 6); expect(g.cylinder.live()).toBe(2);   // a live round went past under the hammer, not fired
  });

  it('cocked by thumb, the turn is done and a short light pull fires; the hammer goes down by itself when the gun is put away', () => {
    const g = ready(2); frames(g, 0.05, false, ['Mouse1']); expect(g.cylinder.cocked).toBe(true);
    expect(frames(g, 0.1, true)).toBe(1); expect(g.cylinder.cocked).toBe(false);
    const h = ready(2); frames(h, 0.05, false, ['Mouse1']);
    for (let i = 0; i < 60; i++) h.update(1 / 60, i === 0 ? ['Digit1'] : [], i === 0 ? 1 : 0, { aim: false, fire: false, busy: false }, calm);
    expect(h.cylinder.cocked).toBe(false); expect(h.cylinder.live()).toBe(2);
  });

  it('nothing fires while the gun is lowered or the hands are busy', () => {
    const g = new GunHost(); g.give(2); for (let i = 0; i < 90; i++) g.update(1 / 60, i === 0 ? ['Digit1'] : [], i === 0 ? 1 : 0, { aim: false, fire: true, busy: false }, calm);
    expect(g.shots).toBe(0);
    const h = ready(2); for (let i = 0; i < 40; i++) h.update(1 / 60, [], 0, { aim: true, fire: true, busy: true }, calm); expect(h.shots).toBe(0);
  });

  it('the shot frame: the flash is up for that frame and faintly the next, the recoil rises, the cylinder shown ends on the fired chamber', () => {
    const g = ready(2); let flashFrame = -1, i = 0;
    for (; i < 40; i++) { g.update(1 / 60, [], 0, { aim: true, fire: true, busy: false }, calm); if (g.shot) { flashFrame = i; expect(g.pose.flash).toBe(1); break; } }
    expect(flashFrame).toBeGreaterThan(0);
    g.update(1 / 60, [], 0, { aim: true, fire: true, busy: false }, calm); expect(g.pose.flash).toBeCloseTo(0.3);
    g.update(1 / 60, [], 0, { aim: true, fire: true, busy: false }, calm); expect(g.pose.flash).toBe(0);
    expect(g.pose.recoil).toBeGreaterThan(0.3); expect(g.kick.pitch).toBeGreaterThan(0);
    for (let k = 0; k < 60; k++) g.update(1 / 60, [], 0, { aim: true, fire: false, busy: false }, calm);
    expect(g.pose.turn).toBeCloseTo((6 - g.cylinder.top) % 6, 1);
    expect(g.pose.chambers.filter((c) => c === 'fired').length).toBe(5);   // the empties stay in until it is opened
  });

  it('the found gun as the plan says: the first pull fires', () => { const c = Cylinder.found(2); expect(c.pull()).toBe('bang'); });
});

import { SoundEvents } from '../../src/gameplay/SoundEvents';
import { level, GUN_BY_LEVEL } from '../../src/hunt/difficulty';

describe('the shot in the street\'s sound record (G3)', () => {
  it('carries about 400 m in the open and through walls far better than other sounds; a click only a few metres', () => {
    const s = new SoundEvents(); const shot = s.emit('shot', 0, 0, 1, true, 0.4), slam = s.emit('slam', 0, 0, 1, true, 0.4), click = s.emit('click', 0, 0, 0.6, true, 0.1);
    expect(s.heard(shot, 350, 0)).toBeGreaterThan(0); expect(s.heard(shot, 410, 0)).toBe(0);
    expect(s.heard(shot, 60, 0, 2)).toBeGreaterThan(0.5); expect(s.heard(slam, 20, 0, 2)).toBe(0);   // two walls: the shot is still plain, a slam is gone
    expect(s.heard(click, 2, 0)).toBeGreaterThan(0); expect(s.heard(click, 4, 0)).toBe(0);
  });
  it('the difficulty sets how far it carries, how long she reels and whether she withdraws', () => {
    const s = new SoundEvents(); s.carryOver.shot = level('easy').tune.shotCarry!; const e = s.emit('shot', 0, 0, 1, true);
    expect(e.radius).toBe(300);
    expect(level('extreme').tune.withdrawWithin).toBe(0); expect(level('easy').tune.shotStun).toBe(3.5); expect(level('difficult').tune.shotStun).toBe(2.5);
    expect(GUN_BY_LEVEL.normal.inGun + GUN_BY_LEVEL.normal.loose).toBe(3); expect(GUN_BY_LEVEL.easy.inGun + GUN_BY_LEVEL.easy.loose).toBe(5); expect(GUN_BY_LEVEL.extreme.inGun).toBe(1);
  });
});
