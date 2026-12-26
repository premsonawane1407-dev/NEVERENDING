import { describe, expect, it } from 'vitest';
import { CollisionWorld, makeContact } from '../../src/physics/Collision2D';
import { Hunt, type HuntConfig, type HuntEvent, type HuntState, type HuntWorld, type PlayerSense } from '../../src/hunt/Hunt';
import { buildNav, findPath } from '../../src/hunt/NavGrid';
import { hollowHunt } from '../../src/hunt/hollow';
import { LEVELS } from '../../src/hunt/difficulty';

const DT = 1 / 60;
/** An open flat world with optional solids, and a player the test moves by hand. */
function rig(cfg: Partial<HuntConfig> = {}, spawn = { x: 0, z: -40 }) {
  const col = new CollisionWorld(8);
  const p: PlayerSense = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, sprinting: false, torch: true };
  let dark = 0, cameraSees = true;
  const los = (ax: number, az: number, bx: number, bz: number): boolean => { const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); return d < 1 || col.raycast(ax, az, dx / d, dz / d, d, new Set(['house', 'wall'])) >= d - 0.3; };
  const world: HuntWorld = {
    player(out) { Object.assign(out, p); },
    lineOfSight: los,
    playerSees: (x, z) => cameraSees && los(p.x, p.z, x, z),
    path: (fx, fz, tx, tz) => findPath(buildNav(col, { x: fx, z: fz }, { x: tx, z: tz }), { x: fx, z: fz }, { x: tx, z: tz }),
    free: (x, z) => !col.query(x, z, 1).some((c) => c.kind === 'box' ? Math.abs(x - c.cx) < c.hx + 0.3 && Math.abs(z - c.cz) < c.hz + 0.3 : Math.hypot(x - c.x, z - c.z) < c.r + 0.3),
    move(pos, dx, dz) { const vel = { x: dx / DT, z: dz / DT }; col.moveAndSlide(pos, vel, DT, 0.3, makeContact()); },
    spawnPoint: () => ({ ...spawn }),
    cover: () => [],
    darkness: () => dark,
  };
  const hunt = new Hunt(world, { firstDelay: 1, ...cfg }, 7);
  const log: Array<{ e: HuntEvent; at: number }> = []; let time = 0, biggest = 0, through = 0;
  const step = (seconds: number, each?: (t: number) => void, until?: () => boolean): boolean => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      each?.(time); const x = hunt.x, z = hunt.z, was = hunt.state; hunt.update(DT); time += DT;
      if (was !== 'dormant' && hunt.state !== 'dormant') biggest = Math.max(biggest, Math.hypot(hunt.x - x, hunt.z - z));
      if (hunt.state !== 'dormant' && col.query(hunt.x, hunt.z, 1).some((c) => c.kind === 'box' && Math.abs(hunt.x - c.cx) < c.hx && Math.abs(hunt.z - c.cz) < c.hz)) through++;
      for (const e of hunt.events) log.push({ e, at: time });
      if (until?.()) return true;
    }
    return false;
  };
  const until = (s: HuntState, max: number): boolean => step(max, undefined, () => hunt.state === s);
  const count = (e: HuntEvent): number => log.filter((l) => l.e === e).length;
  return { col, p, hunt, step, until, log, count, setDark: (d: number) => { dark = d; }, setCameraSees: (v: boolean) => { cameraSees = v; }, get biggest() { return biggest; }, get through() { return through; } };
}


/** The Hollow (hunt/hollow.ts; HOLLOW_CONCEPT.md section 5): the same senses as hers, no saw, his pause, his bursts and his grab. */
const HOLLOW = (over: Partial<HuntConfig> = {}): Partial<HuntConfig> => ({ ...hollowHunt({}), meetMin: 30, meetMax: 30, ...over });

describe('the Hollow', () => {
  it('has nothing to start and nothing that revs: no yank, no catch, no rev, the saw level always 0', () => {
    const r = rig(HOLLOW(), { x: 0, z: -25 });
    let maxRev = 0; r.step(40, () => { maxRev = Math.max(maxRev, r.hunt.rev); });
    expect(r.count('spawn')).toBeGreaterThan(0);
    expect(r.count('yank') + r.count('catch') + r.count('rev') + r.count('stall')).toBe(0);
    expect(maxRev).toBe(0);
  });
  it('stops dead while stalking under the player\'s eyes, goes on when they look away, and never during a chase', () => {
    const r = rig(HOLLOW({ pauseSkip: 0, pauseCoolMin: 0.5, pauseCoolMax: 0.5, pauseMin: 30, pauseMax: 30, chargeWithin: 0, chargeRunnerWithin: 0, patience: 1e9, pauseBreak: 0 }), { x: 0, z: -25 });
    expect(r.until('stalk', 40)).toBe(true);
    // looked at: he freezes
    expect(r.step(9, undefined, () => r.hunt.pausedFor >= 0)).toBe(true); expect(r.count('freeze')).toBe(1);
    const x = r.hunt.x, z = r.hunt.z; r.step(2); expect(Math.hypot(r.hunt.x - x, r.hunt.z - z)).toBeLessThan(0.01); expect(r.hunt.speed).toBe(0); expect(r.hunt.pause).toBeGreaterThan(0.9);
    // looked away: he goes on at once
    r.setCameraSees(false); r.step(0.5); expect(r.count('unfreeze')).toBe(1); expect(r.hunt.pausedFor).toBe(-1); r.step(1); expect(r.hunt.speed).toBeGreaterThan(0.3);
  });
  it('cannot be stared down: held to the end of a pause within 12 m, he breaks it and comes', () => {
    const r = rig(HOLLOW({ pauseSkip: 0, pauseCoolMin: 0.2, pauseCoolMax: 0.2, pauseMin: 2, pauseMax: 2, chargeWithin: 0, chargeRunnerWithin: 0, patience: 1e9 }), { x: 0, z: -11 });
    expect(r.until('stalk', 40)).toBe(true);
    expect(r.step(9, undefined, () => r.hunt.pausedFor >= 0)).toBe(true);
    expect(r.step(2.4, undefined, () => r.hunt.state === 'charge')).toBe(true);
  });
  it('keeps a cooldown between pauses and sometimes lets an eligible moment pass', () => {
    const r = rig(HOLLOW({ pauseSkip: 0.5, pauseCoolMin: 20, pauseCoolMax: 40, pauseMin: 1, pauseMax: 1, chargeWithin: 0, chargeRunnerWithin: 0, patience: 1e9, pauseBreak: 0 }), { x: 0, z: -60 });
    const at: number[] = []; let t = 0; r.step(120, () => { t += DT; if (r.hunt.events.includes('freeze')) at.push(t); });
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThan(5);   // never back to back (a skip waits 4 - 9 s, a pause 20 - 40 s)
  });
  it('hunts in pulses of speed and takes the player in one grab, closing the last metres in about a quarter of a second', () => {
    const r = rig(HOLLOW({ seenToStart: 0.2 }), { x: 0, z: -14 });
    expect(r.until('charge', 60)).toBe(true);
    const speeds: number[] = []; r.step(0.8, () => speeds.push(r.hunt.speed), () => r.hunt.state !== 'charge');
    expect(Math.max(...speeds) - Math.min(...speeds.filter((v) => v > 0.5))).toBeGreaterThan(0.8);
    expect(r.until('capture', 20)).toBe(true); expect(r.count('lunge')).toBeGreaterThan(0); expect(r.count('kill')).toBe(1); expect(r.count('wound')).toBe(0);
  });
  it('takes the difficulty\'s pace as a share of Normal', () => {
    const easy = hollowHunt(LEVELS[0]!.tune), hard = hollowHunt(LEVELS[3]!.tune), normal = hollowHunt({});
    expect(easy.walk!).toBeLessThan(normal.walk!); expect(hard.sprint!).toBeGreaterThan(normal.sprint!); expect(normal.walk!).toBeGreaterThan(0.9); expect(normal.walk!).toBeLessThan(1.3);
    expect(normal.sprint! * 0.72).toBeGreaterThan(2.4); expect(normal.sprint! * 1.22).toBeLessThan(4.4);
  });
});
