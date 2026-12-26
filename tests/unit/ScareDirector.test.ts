import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/audio/rng';
import { level, LEVELS } from '../../src/hunt/difficulty';
import { Hunt, type HuntWorld, type PlayerSense } from '../../src/hunt/Hunt';
import { buildNav, findPath } from '../../src/hunt/NavGrid';
import { CollisionWorld, makeContact } from '../../src/physics/Collision2D';
import { ALL_KINDS, isAppearance, PACING, ScareDirector, type Scare, type ScareKind, type ScareSituation } from '../../src/hunt/scares/ScareDirector';
import type { Difficulty } from '../../src/core/Settings';

/** A scare that lasts `len` seconds, and finds a place for itself `odds` of the time. */
class FakeScare implements Scare {
  busy = false; left = 0; starts = 0;
  constructor(private readonly len: number, private readonly odds: number, private readonly rnd: () => number) {}
  start(): boolean { if (this.rnd() > this.odds) return false; this.busy = true; this.left = this.len; this.starts++; return true; }
  update(dt: number): void { this.left -= dt; if (this.left <= 0) this.busy = false; }
  stop(): void { this.busy = false; }
}
const LENGTH: Record<ScareKind, number> = { peek: 10, hide: 8, doorway: 12, silhouette: 15, window: 9, weeping: 40, lamp: 5, door: 3, behind: 3, fog: 18, phone: 24 };
const scaresFor = (rnd: () => number): Record<ScareKind, FakeScare> =>
  Object.fromEntries(ALL_KINDS.map((k) => [k, new FakeScare(LENGTH[k], 0.8, rnd)])) as Record<ScareKind, FakeScare>;

/** Her comings and goings with the real timings of each difficulty: away for the return delay, then out there for 35 to 65 s (watch, saw, stalk, search, leave). */
class FakeHunt {
  idle = true; met = false; wait: number; out = 0; leftAt = -1e9; time = 0; returns = 0;
  private readonly min: number; private readonly max: number;
  constructor(d: Difficulty, private readonly rnd: () => number) {
    const h = new Hunt({} as HuntWorld); h.tune(level(d).tune); this.min = h.cfg.returnMin; this.max = h.cfg.returnMax; this.wait = h.cfg.firstDelay;
  }
  update(dt: number, hold: boolean): void {
    this.time += dt;
    if (this.idle) { this.wait -= dt; if (this.wait <= 0 && !hold) { this.idle = false; this.out = 35 + 30 * this.rnd(); this.returns++; } if (this.wait < 0) this.wait = 0; }
    else { this.out -= dt; if (this.out <= 0) { this.idle = true; this.met = true; this.leftAt = this.time; this.wait = this.min + (this.max - this.min) * this.rnd(); } }
  }
}

interface Run { starts: Array<{ t: number; kind: ScareKind }>; overlap: number; beforeMet: number; inBreather: number; dueSoon: number; returnsHeld: number }
function walk(d: Difficulty, seed: number, seconds = 600): Run {
  const rnd = mulberry32(seed), scares = scaresFor(rnd), hunt = new FakeHunt(d, rnd), dir = new ScareDirector(scares, PACING[d], rnd), dt = 1 / 60;
  const run: Run = { starts: [], overlap: 0, beforeMet: 0, inBreather: 0, dueSoon: 0, returnsHeld: 0 };
  let was = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const held = dir.holdHunt && hunt.idle && hunt.wait <= 0; if (held) run.returnsHeld++;
    hunt.update(dt, dir.holdHunt);
    const s: ScareSituation = { idle: hunt.idle, met: hunt.met, returnIn: hunt.wait, paused: false, goalDistance: 200 };
    dir.update(dt, s);
    if (dir.count > was) {
      was = dir.count; const k = dir.active!; run.starts.push({ t: hunt.time, kind: k });
      if (!hunt.met) run.beforeMet++;
      if (hunt.time - hunt.leftAt < PACING[d].breather - 1e-6) run.inBreather++;
      if (hunt.wait < PACING[d].dueSoon) run.dueSoon++;
    }
    if (dir.active && !hunt.idle) run.overlap++;
    if (Object.values(scares).some((sc) => sc.busy) && !hunt.idle) run.overlap++;
  }
  return run;
}

describe('street scares: the director', () => {
  it('gives a ten-minute walk on Normal several scares', () => {
    for (let seed = 1; seed <= 20; seed++) expect(walk('normal', seed).starts.length, `seed ${seed}`).toBeGreaterThanOrEqual(4);
  });
  it('gives every difficulty some, and more on Difficult than on Easy', () => {
    const mean = (d: Difficulty): number => { let n = 0; for (let s = 1; s <= 20; s++) n += walk(d, s).starts.length; return n / 20; };
    const m = Object.fromEntries(LEVELS.map((l) => [l.id, mean(l.id)])) as Record<Difficulty, number>;
    for (const l of LEVELS) expect(m[l.id], l.id).toBeGreaterThanOrEqual(2);
    expect(m.difficult).toBeGreaterThan(m.easy);
  });
  it('never runs a scare while she is out there, on any difficulty', () => {
    for (const l of LEVELS) for (let seed = 1; seed <= 20; seed++) expect(walk(l.id, seed).overlap, `${l.id} seed ${seed}`).toBe(0);
  });
  it('never repeats a kind twice in a row', () => {
    for (const l of LEVELS) for (let seed = 1; seed <= 20; seed++) {
      const s = walk(l.id, seed).starts; for (let i = 1; i < s.length; i++) expect(s[i]!.kind, `${l.id} seed ${seed} #${i}`).not.toBe(s[i - 1]!.kind);
    }
  });
  it('waits for the first meeting, for the breather after she leaves, and not when she is due back', () => {
    for (const l of LEVELS) for (let seed = 1; seed <= 20; seed++) { const r = walk(l.id, seed); expect([r.beforeMet, r.inBreather, r.dueSoon], `${l.id} seed ${seed}`).toEqual([0, 0, 0]); }
  });
  it('keeps her appearances apart and mixes in more street events', () => {
    let her = 0, events = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = walk('normal', seed, 1800).starts, apps = s.filter((x) => isAppearance(x.kind));
      for (let i = 1; i < apps.length; i++) expect(apps[i]!.t - apps[i - 1]!.t).toBeGreaterThanOrEqual(PACING.normal.appearanceEvery - 1e-6);
      her += apps.length; events += s.length - apps.length;
    }
    expect(her).toBeGreaterThan(0); expect(events).toBeGreaterThan(her);
  });
  it('holds her return while a scare runs', () => {
    let held = 0; for (let seed = 1; seed <= 20; seed++) held += walk('extreme', seed).returnsHeld;
    expect(held).toBeGreaterThan(0);                                             // it happened, and the overlap test shows it worked
  });
  it('starts nothing while paused or near the lit house, and stops a scare if the hunt begins anyway', () => {
    const rnd = mulberry32(5), scares = scaresFor(() => 0), dir = new ScareDirector(scares, PACING.normal, rnd), dt = 1 / 60;
    const s: ScareSituation = { idle: true, met: true, returnIn: 100, paused: true, goalDistance: 200 };
    dir.trigger(); for (let i = 0; i < 600; i++) dir.update(dt, s); expect(dir.count).toBe(0);
    s.paused = false; s.goalDistance = 20; for (let i = 0; i < 600; i++) dir.update(dt, s); expect(dir.count).toBe(0);
    s.goalDistance = 200; for (let i = 0; i < 120; i++) dir.update(dt, s); expect(dir.count).toBe(1); expect(dir.busy).toBe(true);
    s.idle = false; dir.update(dt, s); expect(dir.busy).toBe(false); expect(Object.values(scares).some((x) => x.busy)).toBe(false);
  });
  it('tries another kind when one has no place here', () => {
    const scares = scaresFor(() => 0); for (const k of ALL_KINDS) if (k !== 'fog') (scares[k] as unknown as { start: () => boolean }).start = () => false;
    const dir = new ScareDirector(scares, PACING.normal, mulberry32(2)); dir.trigger();
    dir.update(1 / 60, { idle: true, met: true, returnIn: 100, paused: false, goalDistance: 200 });
    expect(dir.active).toBe('fog');
  });
});

describe('street scares: with the real hunt', () => {
  /** The hunt's own state machine on open ground with a few houses, coupled to the director the way HuntHost.ts couples them; the player wanders, is caught, retries. */
  function play(d: Difficulty, seed: number, seconds = 600) {
    const DT = 1 / 60, col = new CollisionWorld(8); for (let i = 0; i < 6; i++) col.addBox(-60 + i * 24, -18, 5, 4, 0, 'house');
    const p: PlayerSense = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, sprinting: false, torch: true }, rnd = mulberry32(seed);
    const los = (ax: number, az: number, bx: number, bz: number): boolean => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); return l < 1 || col.raycast(ax, az, dx / l, dz / l, l, new Set(['house'])) >= l - 0.3; };
    const world: HuntWorld = {
      player(out) { Object.assign(out, p); }, lineOfSight: los, playerSees: (x, z) => los(p.x, p.z, x, z) && Math.hypot(x - p.x, z - p.z) < 40,
      path: (fx, fz, tx, tz) => findPath(buildNav(col, { x: fx, z: fz }, { x: tx, z: tz }), { x: fx, z: fz }, { x: tx, z: tz }),
      free: (x, z) => !col.query(x, z, 1).some((c) => c.kind === 'box' && Math.abs(x - c.cx) < c.hx + 0.3 && Math.abs(z - c.cz) < c.hz + 0.3),
      move(pos, dx, dz) { col.moveAndSlide(pos, { x: dx / DT, z: dz / DT }, DT, 0.3, makeContact()); },
      spawnPoint: () => { const a = rnd() * Math.PI * 2; return { x: p.x + Math.sin(a) * 30, z: p.z + 30 + Math.cos(a) * 4 }; },
      cover: () => [], darkness: () => 0,
    };
    const hunt = new Hunt(world, {}, seed); hunt.tune(level(d).tune);
    const scares = scaresFor(rnd), dir = new ScareDirector(scares, PACING[d], rnd);
    let overlap = 0, heldFor = 0, longestHold = 0, spawns = 0, deadFor = 0, t = 0; const kinds: ScareKind[] = []; let was = 0;
    for (let i = 0; i < seconds * 60; i++, t += DT) {
      const a = t * 0.05; p.vx = Math.cos(a) * 1.2; p.vz = Math.sin(a) * 1.2; p.x += p.vx * DT; p.z = 20 + Math.sin(a) * 20; p.speed = 1.2; p.yaw = Math.atan2(-p.vx, -p.vz);
      hunt.holdReturn = dir.holdHunt; hunt.update(DT);
      if (hunt.events.includes('spawn')) spawns++;
      if (hunt.state === 'dead') { deadFor += DT; if (deadFor > 3) { hunt.retry(); dir.reset(); deadFor = 0; } }
      dir.update(DT, { idle: hunt.enabled && hunt.state === 'dormant', met: hunt.met, returnIn: hunt.returnIn, paused: false, goalDistance: 200 });
      if (dir.count > was) { was = dir.count; kinds.push(dir.active!); }
      const busy = Object.values(scares).some((s) => s.busy); if (busy && hunt.state !== 'dormant') overlap++;
      heldFor = hunt.holdReturn && hunt.state === 'dormant' && hunt.returnIn === 0 ? heldFor + DT : 0; longestHold = Math.max(longestHold, heldFor);
    }
    return { overlap, longestHold, spawns, kinds };
  }
  it('never has a scare running while she is out there, and she still comes back', () => {
    for (const l of LEVELS) for (const seed of [1, 2, 3]) {
      const r = play(l.id, seed); expect(r.overlap, `${l.id} ${seed}`).toBe(0); expect(r.spawns, `${l.id} ${seed}`).toBeGreaterThan(3);
      expect(r.longestHold, `${l.id} ${seed}`).toBeLessThan(25);                                     // she waits at most the length of one scare and a breath
      for (let i = 1; i < r.kinds.length; i++) expect(r.kinds[i]).not.toBe(r.kinds[i - 1]);
    }
  });
});

describe('the quiet at the start of a run', () => {
  it('only the subtle kinds, far apart, with long silences, before she has ever been met; none of her close in the street', async () => {
    const { ScareDirector: D, QUIET_KINDS, QUIET_PACING } = await import('../../src/hunt/scares/ScareDirector');
    let seed = 7; const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const scares = scaresFor(rnd), d = new D(scares, QUIET_PACING, rnd); const starts: Array<{ t: number; k: string }> = [];
    let t = 0; for (; t < 720; t += 0.1) { const before = d.count; d.update(0.1, { idle: true, met: false, returnIn: 1e9, paused: false, goalDistance: Infinity, quiet: true }); if (d.count !== before) starts.push({ t, k: d.active! }); }
    expect(starts.length).toBeGreaterThanOrEqual(3); expect(starts.length).toBeLessThanOrEqual(9);                 // a handful in 12 minutes, not a stream
    for (const s of starts) expect(QUIET_KINDS).toContain(s.k);
    expect(starts[0]!.t).toBeGreaterThanOrEqual(QUIET_PACING.breather);
    for (let i = 1; i < starts.length; i++) expect(starts[i]!.t - starts[i - 1]!.t).toBeGreaterThanOrEqual(QUIET_PACING.gap[0]);
    expect(d.log.some((l) => l.note.startsWith('quiet for'))).toBe(true);                                         // a long silence came
  });
  it('without the quiet, nothing happens before she has been met (as before)', async () => {
    const { ScareDirector: D } = await import('../../src/hunt/scares/ScareDirector');
    const rnd = (): number => 0.5, d = new D(scaresFor(rnd), undefined, rnd);
    for (let t = 0; t < 300; t += 0.1) d.update(0.1, { idle: true, met: false, returnIn: 1e9, paused: false, goalDistance: Infinity });
    expect(d.count).toBe(0);
  });
});
