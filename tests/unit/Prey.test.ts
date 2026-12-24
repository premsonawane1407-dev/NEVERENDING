import { describe, expect, it } from 'vitest';
import { CollisionWorld, makeContact } from '../../src/physics/Collision2D';
import { buildNav, findPath } from '../../src/hunt/NavGrid';
import { Prey, PREY, type HunterSense, type PreyWorld } from '../../src/hunt/Prey';

const DT = 1 / 60;
function rig(goal = { x: 0, z: 60 }, start = { x: 0, z: 0 }) {
  const col = new CollisionWorld(8);
  const world: PreyWorld = {
    path: (fx, fz, tx, tz) => findPath(buildNav(col, { x: fx, z: fz }, { x: tx, z: tz }), { x: fx, z: fz }, { x: tx, z: tz }),
    move(pos, dx, dz) { const vel = { x: dx / DT, z: dz / DT }; col.moveAndSlide(pos, vel, DT, 0.3, makeContact()); },
    lineOfSight: (ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); return d < 1 || col.raycast(ax, az, dx / d, dz / d, d, new Set(['house', 'wall'])) >= d - 0.3; },
    cover: () => [], free: () => true,
  };
  const prey = new Prey(world, goal, start, 5), hunter: HunterSense = { x: 0, z: -60, speed: 0, rev: 0 };
  const step = (seconds: number): void => { for (let i = 0; i < Math.round(seconds / DT); i++) prey.update(DT, hunter); };
  return { col, prey, hunter, step };
}

describe('the survivor you hunt', () => {
  it('walks to the lit house and gets in if nobody stops them', () => {
    const r = rig(); r.step(80); expect(r.prey.state).toBe('inside'); expect(r.prey.done).toBe(true);
  });
  it('runs from your saw, faster than a walk, and tires', () => {
    const r = rig({ x: 0, z: 400 }); r.step(2); expect(r.prey.state).toBe('walk');
    r.hunter.z = r.prey.z - 12; r.hunter.rev = 1; r.step(1.5); expect(r.prey.state).toBe('run'); expect(r.prey.speed).toBeGreaterThan(3);
    for (let i = 0; i < 20; i++) { r.hunter.z = r.prey.z - 12; r.step(0.5); }
    expect(r.prey.speed).toBeLessThan(PREY.tired + 0.4);
  });
  it('does not see you behind them in silence, but does in the torch', () => {
    const r = rig(); r.hunter.z = -12; r.step(0.5); expect(r.prey.notices(r.hunter)).toBe(false);
    r.hunter.z = r.prey.z + 12; expect(r.prey.notices(r.hunter)).toBe(true);
    r.col.addBox(0, r.prey.z + 6, 8, 0.4, 0, 'house'); expect(r.prey.notices(r.hunter)).toBe(false);
  });
  it('can be walked up on from behind, to within reach of the saw', () => {
    const r = rig({ x: 0, z: 400 }); r.step(1);
    r.hunter.z = r.prey.z - 1.8; r.hunter.speed = 1.45; expect(r.prey.notices(r.hunter)).toBe(false);
    expect(r.prey.struck(0, r.hunter.z, 0)).toBe(true);
  });
  it('the roar of your swing freezes them long enough to land it', () => {
    const r = rig({ x: 0, z: 400 }); r.step(1);
    r.hunter.z = r.prey.z - 1.8; r.hunter.rev = 1; const z = r.prey.z; r.step(0.6);
    expect(r.prey.state).toBe('run'); expect(r.prey.z - z).toBeLessThan(0.2); expect(r.prey.struck(0, r.hunter.z, 0)).toBe(true);
  });
  it('a swing only takes them within reach and in front of you', () => {
    const r = rig(); expect(r.prey.struck(0, -5, 0)).toBe(false); expect(r.prey.struck(0, -2, Math.PI)).toBe(false);
    expect(r.prey.struck(0, -2, 0)).toBe(true); expect(r.prey.state).toBe('down'); expect(r.prey.torch).toBe(false);
    r.step(5); expect(r.prey.z).toBe(0);
  });
});
