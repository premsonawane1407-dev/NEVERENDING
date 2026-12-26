import { describe, expect, it } from 'vitest';
import { CollisionWorld, makeContact } from '../../src/physics/Collision2D';
import { Hunt, type HuntConfig, type HuntEvent, type HuntState, type HuntWorld, type PlayerSense } from '../../src/hunt/Hunt';
import { buildNav, findPath } from '../../src/hunt/NavGrid';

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

describe('pathfinding', () => {
  it('walks straight across open ground and goes round a wall without ever crossing it', () => {
    const col = new CollisionWorld(8);
    const open = findPath(buildNav(col, { x: 0, z: 0 }, { x: 10, z: 0 }), { x: 0, z: 0 }, { x: 10, z: 0 });
    expect(open.reached).toBe(true); expect(open.points.length).toBe(1); expect(open.points[0]).toEqual({ x: 10, z: 0 });
    col.addBox(5, 0, 0.3, 6, 0, 'wall');
    const g = buildNav(col, { x: 0, z: 0 }, { x: 10, z: 0 }), round = findPath(g, { x: 0, z: 0 }, { x: 10, z: 0 });
    expect(round.reached).toBe(true); expect(round.points.length).toBeGreaterThan(1); expect(Math.max(...round.points.map((q) => Math.abs(q.z)))).toBeGreaterThan(6.2);
    let at = { x: 0, z: 0 }; for (const q of round.points) { expect(g.clear(at, q)).toBe(true); at = q; }
  });
  it('gets as near as it can to a goal that is walled in, and says so', () => {
    const col = new CollisionWorld(8); for (const [x, z, hx, hz] of [[10, -2, 2, 0.3], [10, 2, 2, 0.3], [8, 0, 0.3, 2], [12, 0, 0.3, 2]] as const) col.addBox(x, z, hx, hz, 0, 'wall');
    const path = findPath(buildNav(col, { x: 0, z: 0 }, { x: 10, z: 0 }), { x: 0, z: 0 }, { x: 10, z: 0 });
    expect(path.reached).toBe(false); expect(path.points.at(-1)!.x).toBeLessThan(8);
  });
});

describe('the hunt', () => {
  it('appears only after its delay, watches, yanks the cord three times, then comes for you', () => {
    const r = rig();
    r.step(0.9); expect(r.hunt.state).toBe('dormant'); r.step(0.3); expect(r.hunt.state).toBe('observe'); expect(r.hunt.z).toBe(-40); expect(r.hunt.rev).toBe(0);
    expect(r.until('stalk', 20)).toBe(true);
    expect(r.count('seen')).toBe(1); expect(r.count('yank')).toBe(3); expect(r.count('catch')).toBe(1);
    const order = r.log.map((l) => l.e); expect(order.indexOf('spawn')).toBeLessThan(order.indexOf('yank')); expect(order.indexOf('yank')).toBeLessThan(order.indexOf('catch'));
    const d0 = r.hunt.distance; r.step(3); expect(r.hunt.distance).toBeLessThan(d0 - 2.5);
  });
  it('charges, wounds with the first swing, kills with the second, then a retry quiets everything; she never jumps', () => {
    const r = rig();
    expect(r.until('charge', 60)).toBe(true); expect(r.hunt.distance).toBeGreaterThan(25); expect(r.hunt.distance).toBeLessThan(32);   // ten seconds of walking at you, then her patience breaks
    expect(r.until('attack', 20)).toBe(true); expect(r.hunt.distance).toBeLessThan(2.0);
    expect(r.until('stagger', 3)).toBe(true); expect(r.hunt.wounds).toBe(1); expect(r.count('wound')).toBe(1);
    expect(r.until('capture', 20)).toBe(true); expect(r.count('kill')).toBe(1);
    r.step(1.0); expect(r.hunt.distance).toBeCloseTo(1.05, 1);
    expect(r.until('dead', 4)).toBe(true); expect(r.count('dead')).toBe(1);
    expect(r.biggest).toBeLessThan(0.085);
    r.hunt.retry(); expect(r.hunt.state).toBe('dormant'); expect(r.hunt.wounds).toBe(0); r.step(20); expect(r.hunt.state).toBe('dormant');
    expect(r.hunt.checkpoint).toEqual({ x: 0, z: 0, yaw: 0 });
  });
  it('once you have got away she stays gone, until a new game brings her back after the first delay', () => {
    const r = rig();
    expect(r.until('stalk', 30)).toBe(true);
    r.hunt.stop(); expect(r.hunt.state).toBe('dormant'); r.step(30); expect(r.hunt.state).toBe('dormant'); expect(r.hunt.visible).toBe(false);
    r.hunt.restart(); r.step(0.9); expect(r.hunt.state).toBe('dormant'); r.step(0.3); expect(r.hunt.state).toBe('observe');
  });
  it('rushes as soon as you are within 13 m, or if you run within 24 m', () => {
    const near = rig({}, { x: 0, z: -22 }); expect(near.until('charge', 40)).toBe(true); expect(near.hunt.distance).toBeGreaterThan(11); expect(near.hunt.distance).toBeLessThan(13.1);
    const run = rig({}, { x: 0, z: -22 }); expect(run.until('stalk', 40)).toBe(true); run.p.sprinting = true; run.p.speed = 3.5; run.step(0.1); expect(run.hunt.state).toBe('charge');
  });
  it('with hitsToKill 1 the first swing is the last', () => {
    const r = rig({ hitsToKill: 1 }); expect(r.until('dead', 90)).toBe(true); expect(r.count('wound')).toBe(0); expect(r.count('kill')).toBe(1);
  });
  it('a swing you step out of misses', () => {
    const r = rig(); expect(r.until('attack', 60)).toBe(true);
    r.p.z = r.hunt.z + (r.p.z - r.hunt.z) * 3.2; r.step(1.2);
    expect(r.count('miss')).toBe(1); expect(r.hunt.wounds).toBe(0);
  });
  it('once you are behind a house she works from where she last saw you, searches, gives up and leaves unseen', () => {
    const r = rig({ sprintFor: 4.5 }); expect(r.until('stalk', 30)).toBe(true); r.hunt.met = true;
    // a long wall drops between them, and the player slips away silently
    r.col.addBox(0, -6, 30, 0.4, 0, 'house'); r.p.x = 6; r.p.z = 12;
    const last = { ...r.hunt.lastSeen }; r.step(0.5); expect(r.hunt.seeing).toBe(false); expect(r.hunt.lastSeen.x).toBe(last.x); expect(r.hunt.lastSeen.z).toBe(last.z);
    expect(r.until('search', 10)).toBe(true); expect(r.count('lost')).toBe(1);
    r.p.z = 80;                                                        // long gone
    expect(r.until('patrol', 40)).toBe(true); expect(r.hunt.mind).toBe('patrol');   // the trail went cold: she walks the area a while
    expect(r.until('leave', 60)).toBe(true); expect(r.hunt.mind).toBe('cooldown'); r.setCameraSees(false); expect(r.until('dormant', 40)).toBe(true); expect(r.count('despawn')).toBe(1);
    expect(r.through).toBe(0); expect(r.biggest).toBeLessThan(0.085);
  });
  it('hears you run behind a wall and heads for the noise; standing still gives nothing away', () => {
    const r = rig(); expect(r.until('stalk', 30)).toBe(true); r.hunt.met = true;
    r.col.addBox(0, r.hunt.z + 4, 30, 0.4, 0, 'house'); r.p.x = 0; r.p.z = r.hunt.z + 10; r.step(0.2); expect(r.hunt.seeing).toBe(false); expect(r.hunt.hearing).toBe(false);
    r.p.sprinting = true; r.p.speed = 3.5; r.step(0.2); expect(r.hunt.hearing).toBe(true);
    // she places the noise, not the player: near them, not on them (a sound 10 m off is placed to within a few metres)
    const off = Math.hypot(r.hunt.lastSeen.x - r.p.x, r.hunt.lastSeen.z - r.p.z); expect(off).toBeLessThan(4.5); expect(r.hunt.lastSeen.z).toBeGreaterThan(r.hunt.z + 4);
  });
  it('in the dark a lit torch gives you away from far off, and switching it off hides you', () => {
    const r = rig({}, { x: 0, z: -25 }); r.setDark(1); r.step(3.2); expect(['observe', 'startSaw']).toContain(r.hunt.state); expect(r.hunt.seeing).toBe(true);
    r.p.torch = false; r.step(0.1); expect(r.hunt.seeing).toBe(false);
    r.setDark(0); r.step(0.1); expect(r.hunt.seeing).toBe(true);
  });
  it('until you have had a look at her she knows where you are, even through a wall', () => {
    const r = rig(); r.setCameraSees(false); expect(r.until('stalk', 30)).toBe(true);
    r.col.addBox(0, -20, 6, 0.4, 0, 'house'); r.p.x = 8; r.step(8);
    expect(r.hunt.met).toBe(false); expect(r.hunt.state).not.toBe('search');
    expect(r.hunt.lastSeen.x).toBeCloseTo(8, 5); expect(r.hunt.distance).toBeLessThan(34);
  });
  it('before you have seen her she neither charges nor swings: she waits a few metres off, and your first look buys a moment', () => {
    const r = rig(); r.setCameraSees(false); expect(r.until('stalk', 30)).toBe(true); r.step(60);
    expect(r.count('charge')).toBe(0); expect(r.hunt.state).toBe('stalk'); expect(r.hunt.distance).toBeGreaterThan(7.5); expect(r.hunt.distance).toBeLessThan(9.5);
    r.setCameraSees(true); r.step(2.5); expect(r.hunt.met).toBe(true); expect(r.count('charge')).toBe(0);
    expect(r.until('charge', 2)).toBe(true);
  });
  it('left behind unseen she slips away and comes back ahead; once seen she is met for the rest of the game', () => {
    const r = rig({ patience: 999 }, { x: 0, z: -30 }); r.setCameraSees(false); expect(r.until('stalk', 30)).toBe(true);
    r.p.z = 20;                                                      // facing -z at yaw 0, so she is now ahead: no reason to leave
    r.step(7); expect(r.hunt.state).not.toBe('dormant');
    r.p.yaw = Math.PI; expect(r.until('dormant', 8)).toBe(true); expect(r.count('despawn')).toBe(1);
    expect(r.until('observe', 6)).toBe(true);                        // back within seconds, not minutes
    r.setCameraSees(true); r.p.x = 0; r.p.z = r.hunt.z + 20; r.step(1); expect(r.hunt.met).toBe(true);
    r.hunt.retry(); expect(r.hunt.met).toBe(true); r.hunt.restart(); expect(r.hunt.met).toBe(false);
  });
  it('the saw stays quiet while she only watches, and screams when she charges and swings', () => {
    const r = rig(); r.step(2); expect(r.hunt.rev).toBe(0); expect(r.hunt.lift).toBe(0);
    expect(r.until('charge', 60)).toBe(true); r.step(0.5); expect(r.hunt.rev).toBe(1); expect(r.hunt.lift).toBe(1);
    expect(r.until('attack', 20)).toBe(true); r.step(0.5); expect(r.hunt.lift).toBeGreaterThan(1.6);
  });
});

describe('the revolver against her (GUN_PLAN.md, G3)', () => {
  /** her out there, met, the saw running, stalking from 15 m */
  const hunting = (cfg: Partial<HuntConfig> = {}) => { const r = rig(cfg, { x: 0, z: -15 }); expect(r.until('stalk', 30)).toBe(true); r.hunt.met = true; expect(r.hunt.sawOn).toBe(true); return r; };

  it('a hit folds her for about three seconds and stalls the saw; she pulls it into life again and comes for where the shot came from', () => {
    const r = hunting(); const revBefore = r.hunt.rev;
    expect(r.hunt.shot(r.p.x, r.p.z)).toBe('stunned'); r.step(DT);
    expect(r.hunt.state).toBe('stagger'); expect(r.hunt.sawOn).toBe(false); expect(r.count('stall')).toBe(1); expect(r.count('shotHit')).toBe(1);
    r.step(0.3); expect(r.hunt.rev).toBeLessThan(Math.max(revBefore, 0.25)); r.step(0.6); expect(r.hunt.rev).toBeLessThan(0.02);   // the engine dies
    r.step(1.5); expect(r.hunt.state).toBe('stagger');                                                                                   // still folded at 2.4 s
    expect(r.until('startSaw', 2)).toBe(true); const at = r.log.length;                                                                  // 2.5 .. 3.5 s
    expect(r.until('charge', 6)).toBe(true); expect(r.hunt.sawOn).toBe(true);
    const yanks = r.log.slice(at).filter((l) => l.e === 'yank').length; expect(yanks).toBeGreaterThanOrEqual(1); expect(yanks).toBeLessThanOrEqual(3);
  });

  it('a second hit within 15 s sends her away, saw dead, and she stays away longer; nothing turns her back on the way', () => {
    const r = hunting(); r.hunt.shot(0, 0); r.step(5); expect(r.hunt.state === 'startSaw' || r.hunt.state === 'charge' || r.hunt.state === 'stalk').toBe(true);
    expect(r.hunt.shot(0, 0)).toBe('withdraw');
    expect(r.until('leave', 5)).toBe(true); expect(r.count('withdraw')).toBe(1); expect(r.hunt.sawOn).toBe(false);
    r.step(4); expect(r.hunt.state).toBe('leave');                        // seen all the while, she does not turn on them
    r.setCameraSees(false); r.p.z = 30; expect(r.until('dormant', 40)).toBe(true);
    expect(r.hunt.returnIn).toBeGreaterThan(25 * 1.8 / r.hunt.angerK - 0.01);
  });

  it('two hits far apart are two stuns, not a withdrawal; on Extreme she never withdraws', () => {
    const r = hunting(); r.hunt.shot(0, 0); r.p.z = 300; r.setCameraSees(false); r.step(16); expect(r.hunt.state).not.toBe('dormant'); expect(r.hunt.shot(0, 300)).toBe('stunned');
    const x = hunting({ withdrawWithin: 0 }); x.hunt.shot(0, 0); x.step(4); expect(x.hunt.shot(0, 0)).toBe('stunned');
  });

  it('each hit makes her angrier for the rest of the run: less patient, longer searching, sooner back; a new run forgets it', () => {
    const r = hunting(); expect(r.hunt.angerK).toBe(1); r.hunt.shot(0, 0); r.hunt.shot(0, 0); expect(r.hunt.angerK).toBeCloseTo(1.24);
    for (let i = 0; i < 6; i++) r.hunt.shot(0, 0); expect(r.hunt.angerK).toBeCloseTo(1 + 0.12 * 4);   // counted up to four hits
    r.hunt.retry(); expect(r.hunt.anger).toBe(8); r.hunt.restart(); expect(r.hunt.anger).toBe(0);
  });

  it('nothing happens to her when she is not out there; a shot heard while she is away brings her back soon', () => {
    const r = rig(); r.hunt.met = true; r.step(0.1); expect(r.hunt.state).toBe('dormant'); expect(r.hunt.shot(0, 0)).toBe('none');
    const w = rig({ firstDelay: 60 }); w.hunt.met = true; w.step(1); w.hunt.heardShot(); expect(w.hunt.returnIn).toBeLessThanOrEqual(6);
    const u = rig({ firstDelay: 60 }); u.step(1); u.hunt.heardShot(); expect(u.hunt.returnIn).toBeGreaterThan(50);   // not before the first meeting
  });
});
