import { describe, expect, it } from 'vitest';
import { CollisionWorld, makeContact } from '../../src/physics/Collision2D';
import { Hunt, type HuntConfig, type HuntWorld, type PlayerSense } from '../../src/hunt/Hunt';
import { buildNav, findPath, type Point } from '../../src/hunt/NavGrid';
import { Memory, SIGHT, hearingError, sightRate, type Mind } from '../../src/hunt/Perception';

const DEG = Math.PI / 180, DT = 1 / 60;
const base = { d: 15, off: 0, range: 45, crouch: 0, speed: 1.3, sprinting: false, torchAtHer: false, dark: 0.55 };

describe('sight', () => {
  it('builds faster ahead than to the side, and the far edge of the field only sees movement', () => {
    const ahead = sightRate(base), mid = sightRate({ ...base, off: 45 * DEG }), far = sightRate({ ...base, off: 85 * DEG });
    expect(ahead).toBeGreaterThan(mid); expect(mid).toBeGreaterThan(far); expect(far).toBeGreaterThan(0);
    expect(sightRate({ ...base, off: 85 * DEG, speed: 0 })).toBe(0);
    expect(sightRate({ ...base, off: 120 * DEG })).toBe(0);
  });
  it('is slower far off, crouched, standing still or in the dark; running and a torch pointed at her give the player away', () => {
    const r = sightRate(base);
    expect(sightRate({ ...base, d: 35 })).toBeLessThan(r);
    expect(sightRate({ ...base, crouch: 1 })).toBeLessThan(r);
    expect(sightRate({ ...base, crouch: 1, speed: 0 })).toBeLessThan(sightRate({ ...base, crouch: 1 }));
    expect(sightRate({ ...base, speed: 0 })).toBeLessThan(r);
    expect(sightRate({ ...base, dark: 1 })).toBeLessThan(r);
    expect(sightRate({ ...base, sprinting: true, speed: 4 })).toBeGreaterThan(r);
    expect(sightRate({ ...base, dark: 1, torchAtHer: true })).toBeGreaterThan(sightRate({ ...base, dark: 1 }));
    expect(sightRate({ ...base, d: 46 })).toBe(0);
  });
  it('right next to her she knows at once, wherever she is looking', () => {
    expect(sightRate({ ...base, d: 1.2, off: 170 * DEG, speed: 0 })).toBe(Infinity);
    expect(sightRate({ ...base, d: 2.0, off: 170 * DEG, speed: 1.3 })).toBe(Infinity);
  });
  it('takes a moment to see someone, more the further they are: a walker ahead at 10 m in under a second, a still, crouched one at 30 m in several', () => {
    const t = (o: Partial<typeof base>): number => SIGHT.contact / sightRate({ ...base, ...o });
    expect(t({ d: 10 })).toBeLessThan(1); expect(t({ d: 30, crouch: 1, speed: 0 })).toBeGreaterThan(6);
  });
});

describe('hearing and memory', () => {
  it('places a faint, side-on or muffled sound worse than a loud one ahead', () => {
    expect(hearingError(0.9, 0, 0)).toBeLessThan(hearingError(0.3, 0, 0));
    expect(hearingError(0.9, 0, 0)).toBeLessThan(hearingError(0.9, 0, 0.5));
    expect(hearingError(0.9, 0, 0)).toBeLessThan(hearingError(0.9, 2, 0));
  });
  it('fades, remembers where she has looked for a while, and a noise does not overrule a fresh sighting', () => {
    const m = new Memory(10, 30); m.saw(5, 5, 1, 0); expect(m.confidence).toBe(1);
    m.heard({ x: 20, z: 20, level: 0.5, kind: 'run', byPlayer: true, at: 0 }); expect(m.known.x).toBe(5);
    m.update(10); expect(m.confidence).toBeCloseTo(0.5, 5);
    m.heard({ x: 20, z: 20, level: 0.5, kind: 'run', byPlayer: true, at: 10 }); expect(m.known.x).toBe(20); expect(m.known.by).toBe('heard');
    m.looked(1, 1); expect(m.hasLooked(1.5, 1)).toBe(true); m.update(31); expect(m.hasLooked(1.5, 1)).toBe(false);
  });
});

/** A flat world with walls, sounds, doors and a house's rooms the test sets. */
function rig(cfg: Partial<HuntConfig> = {}, spawn = { x: 0, z: -40 }) {
  const col = new CollisionWorld(8);
  const p: PlayerSense = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, sprinting: false, torch: true, crouch: 0 };
  const sounds: Array<{ x: number; z: number; level: number; walls: number; kind: string; byPlayer: boolean; at: number }> = [];
  let time = 0, doorAt: Point | null = null, opened = 0, rooms: Point[] = []; const spots: Array<{ id: string; x: number; z: number; cx: number; cz: number }> = [];
  const los = (ax: number, az: number, bx: number, bz: number): boolean => { const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); return d < 1 || col.raycast(ax, az, dx / d, dz / d, d, new Set(['house', 'wall'])) >= d - 0.3; };
  const world: HuntWorld = {
    player(out) { Object.assign(out, p); },
    lineOfSight: los, playerSees: () => false,
    path: (fx, fz, tx, tz) => findPath(buildNav(col, { x: fx, z: fz }, { x: tx, z: tz }), { x: fx, z: fz }, { x: tx, z: tz }),
    free: (x, z) => !col.query(x, z, 1).some((c) => c.kind === 'box' ? Math.abs(x - c.cx) < c.hx + 0.3 && Math.abs(z - c.cz) < c.hz + 0.3 : Math.hypot(x - c.x, z - c.z) < c.r + 0.3),
    move(pos, dx, dz) { col.moveAndSlide(pos, { x: dx / DT, z: dz / DT }, DT, 0.3, makeContact()); },
    spawnPoint: () => ({ ...spawn }), cover: () => [], darkness: () => 0.55,
    listen: () => sounds.filter((s) => time - s.at < 1),
    door(x, z) { if (doorAt && Math.hypot(doorAt.x - x, doorAt.z - z) < 1.2) { doorAt = null; opened++; return 'opening'; } return 'none'; },
    rooms: () => rooms,
    hideSpots: (x, z, r) => spots.filter((q) => Math.hypot(q.cx - x, q.cz - z) < r),
  };
  const hunt = new Hunt(world, { firstDelay: 0.5, ...cfg }, 11); hunt.met = true;
  const minds = new Set<Mind>(); let fastest = 0;
  const step = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const y = hunt.yaw, was = hunt.state; hunt.update(DT); time += DT; minds.add(hunt.mind);
      if (was === hunt.state && was !== 'dormant') fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(hunt.yaw - y), Math.cos(hunt.yaw - y))) / DT / DEG);
      if (until?.()) return true;
    }
    return false;
  };
  return { col, p, hunt, step, minds, sound: (x: number, z: number, level: number, kind = 'fall', byPlayer = true) => sounds.push({ x, z, level, walls: 0, kind, byPlayer, at: time }), setDoor: (q: Point) => { doorAt = q; }, get opened() { return opened; }, setRooms: (r: Point[]) => { rooms = r; }, get fastest() { return fastest; }, spots, events: () => hunt.events };
}

describe('her mind once met', () => {
  it('comes back knowing only the area: she wanders and looks, and walks right past a player hidden behind a wall', () => {
    const r = rig(); r.col.addBox(0, -3, 6, 0.3, 0, 'wall');                    // the player crouches still behind a wall
    r.p.crouch = 1; r.step(1.0); expect(r.hunt.state).toBe('wander'); expect(r.hunt.mind).toBe('wandering');
    expect(Math.hypot(r.hunt.lastSeen.x, r.hunt.lastSeen.z)).toBeGreaterThan(4);  // the director's hint is near, never on them
    r.step(40); expect(r.hunt.seeing).toBe(false); expect(r.minds.has('stalking')).toBe(false); expect(r.minds.has('pursuing')).toBe(false);
  });
  it('turns toward a sound (never at once), goes to look, searches and then patrols', () => {
    const r = rig({}, { x: 0, z: -30 }); r.col.addBox(0, -3, 12, 0.3, 0, 'wall'); r.step(1);
    r.sound(10, -12, 0.45); expect(r.step(0.5, () => r.hunt.state === 'suspicious')).toBe(true);
    expect(r.step(8, () => r.hunt.state === 'investigate')).toBe(true); expect(r.hunt.mind).toBe('investigating');
    expect(r.step(40, () => r.hunt.state === 'search')).toBe(true); expect(Math.hypot(r.hunt.x - 10, r.hunt.z + 12)).toBeLessThan(6);
    expect(r.step(40, () => r.hunt.state === 'patrol')).toBe(true);
    expect(r.fastest).toBeLessThan(200);                                          // degrees a second: she turns, she does not snap
  });
  it('sees someone walking in the open ahead of her, watches and starts the saw', () => {
    const r = rig({}, { x: 0, z: -16 }); r.p.speed = 1.3;
    expect(r.step(20, () => r.hunt.state === 'observe')).toBe(true); expect(r.hunt.mind).toBe('stalking'); expect(r.hunt.seeing).toBe(true);
    expect(r.step(6, () => r.hunt.sawOn)).toBe(true);
  });
  it('opens a closed door on her way, and stops a moment to do it', () => {
    const r = rig({}, { x: 0, z: -30 }); r.col.addBox(0, -2, 20, 0.3, 0, 'wall'); r.step(1); expect(r.hunt.state).toBe('wander'); const g = r.hunt.lastSeen, a = { x: r.hunt.x + (g.x - r.hunt.x) * 0.3, z: r.hunt.z + (g.z - r.hunt.z) * 0.3 };
    r.setDoor(a); r.step(20, () => r.opened > 0); expect(r.opened).toBe(1);
  });
  it('in a house searches the room she thinks they were in first, then the others in an order of her own', () => {
    const r = rig({}, { x: 0, z: -14 }); r.p.speed = 1.3; r.step(1); expect(r.step(10, () => r.hunt.seeing)).toBe(true);
    const rooms = [{ x: 0, z: -2 }, { x: 4, z: -2 }, { x: -4, z: -2 }, { x: 0, z: 3 }]; r.setRooms(rooms);
    r.col.addBox(0, -8, 12, 0.3, 0, 'wall'); r.p.speed = 0; r.step(12, () => r.hunt.state === 'search');
    expect(r.hunt.state).toBe('search'); const t = (r.hunt as unknown as { targets: Point[] }).targets;
    expect(t.length).toBeGreaterThanOrEqual(4); expect(t.slice(1).map((q) => `${q.x},${q.z}`)).toContain('0,-2'); expect(t[1]).toEqual(rooms[0]);
  });
});

describe('hiding', () => {
  const spot = { id: 'cupboard', x: 0, z: -0.8, cx: 0, cz: 0 };
  it('nobody is seen inside a hiding place, even from right in front of it', () => {
    const r = rig({}, { x: 0, z: -3 }); r.spots.push(spot); r.p.hidden = 'cupboard'; r.step(6);
    expect(r.hunt.seeing).toBe(false); expect(r.minds.has('stalking')).toBe(false);
  });
  it('she looks into the one she saw them get into, and finds them', () => {
    const r = rig({}, { x: 0, z: -14 }); r.spots.push(spot); r.p.speed = 1.3; let found = 0;
    expect(r.step(20, () => r.hunt.state === 'stalk' || r.hunt.state === 'charge')).toBe(true);
    r.p.hidden = 'cupboard'; r.p.speed = 0;
    r.step(40, () => { if (r.events().includes('found')) found++; return found > 0; }); expect(found).toBe(1);
  });
  it('one she did not see them get into, with nothing heard there, she can walk past', () => {
    const r = rig({ checkChance: 0, checkHeard: 0 }, { x: 0, z: -14 }); r.spots.push(spot); r.p.hidden = 'cupboard'; let found = 0;
    r.sound(0, 0, 0.5, 'fall', false); r.step(60, () => { if (r.events().includes('found')) found++; return false; });
    expect(found).toBe(0); expect(r.minds.has('searching') || r.minds.has('investigating')).toBe(true);
  });
  it('where she heard something, she is likely to look in, and finds them', () => {
    const r = rig({ checkChance: 0, checkHeard: 1 }, { x: 0, z: -14 }); r.spots.push(spot); r.p.hidden = 'cupboard'; let found = 0;
    r.sound(0, 0, 0.5, 'disturb', true); r.step(60, () => { if (r.events().includes('found')) found++; return found > 0; });
    expect(found).toBe(1);
  });
});

describe('a door slammed into her', () => {
  it('a leaf thrown shut on someone in its way stops there and says whom it hit and how hard; eased shut it does not count', async () => {
    const { Door } = await import('../../src/world/interiors/Door');
    const spec = { id: 'd', hx: 0, hz: 0, closedAt: 0, swing: 1 as const, width: 0.9, thick: 0.04, y: 0, outer: false, locked: false };
    const thrown = new Door(spec, { angle: 1.45, locked: false }), her = { x: 0.55, z: 0.2, r: 0.34 }, bodies = [{ x: 5, z: 5, r: 0.3 }, her];
    thrown.slam(); let hit = -1, speed = 0; for (let i = 0; i < 120 && hit < 0; i++) { thrown.update(1 / 60, bodies); if (thrown.hit >= 0) { hit = thrown.hit; speed = thrown.hitSpeed; } }
    expect(hit).toBe(1); expect(speed).toBeGreaterThan(2.2); expect(thrown.angle).toBeGreaterThan(0.1);
    const eased = new Door(spec, { angle: 0.6, locked: false }); eased.use(); let hit2 = -1; for (let i = 0; i < 120; i++) { eased.update(1 / 60, bodies); if (eased.hit >= 0) hit2 = eased.hit; }
    expect(hit2).toBe(-1);
  });
  it('she reels a moment and then goes on; not while she is not there', () => {
    const r = rig({}, { x: 0, z: -14 }); expect(r.hunt.stun(1.5)).toBe(false); r.step(1); r.p.speed = 1.3;
    r.step(20, () => r.hunt.state === 'stalk' || r.hunt.state === 'charge'); expect(r.hunt.stun(1.5)).toBe(true); expect(r.hunt.mind).toBe('recovering');
    r.step(1 / 60); expect(r.events()).toContain('stunned'); r.step(1.4); expect(r.hunt.state).toBe('stagger'); r.step(0.3); expect(r.hunt.state).not.toBe('stagger');
  });
});

describe('a thrown thing', () => {
  it('where it lands draws her there to look, and does not tell her where the player is', () => {
    const r = rig({}, { x: 0, z: -30 }); r.col.addBox(0, -3, 12, 0.3, 0, 'wall'); r.step(1); const known = { ...r.hunt.lastSeen };
    r.sound(-9, -15, 0.9, 'throw', false);
    expect(r.step(1, () => r.hunt.state === 'suspicious')).toBe(true); expect(r.hunt.lastSeen.x).toBe(known.x);
    expect(r.step(30, () => r.hunt.state === 'search')).toBe(true); expect(Math.hypot(r.hunt.x + 9, r.hunt.z + 15)).toBeLessThan(6);
  });
});

describe('a door blocked with furniture', () => {
  it('she shoves it, stopping each time, until it gives, and then goes on through', () => {
    const r = rig({}, { x: 0, z: -30 }); r.col.addBox(0, -2, 20, 0.3, 0, 'wall'); r.step(1); expect(r.hunt.state).toBe('wander');
    let left = 3, forces = 0; const w = (r.hunt as unknown as { world: { door: (x: number, z: number) => string } }).world;
    w.door = (x, z) => (Math.hypot(x - r.hunt.lastSeen.x, z - r.hunt.lastSeen.z) < 40 && left > 0 ? (--left > 0 ? 'forcing' : 'opening') : 'none');
    r.step(15, () => { if (r.events().includes('force')) forces++; return left <= 0; });
    expect(forces).toBe(2); expect(left).toBe(0);
  });
});
