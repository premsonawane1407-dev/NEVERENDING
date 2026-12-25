import { describe, expect, it } from 'vitest';
import { CollisionWorld, type BoxCollider } from '../../src/physics/Collision2D';
import { interiorWalls, planFor, WALL } from '../../src/world/interiors/plans';
import { FIRST, FirstEncounter, stagesOf, type FirstHost, type Stage } from '../../src/story/FirstEncounter';
import { Exploration, EXPLORE } from '../../src/story/Exploration';
import { seenBy } from '../../src/characters/encounter/SiteEncounter';
import { Door } from '../../src/world/interiors/Door';
import { MusicPlan } from '../../src/audio/MusicPlan';
import { StoryState } from '../../src/story/StoryState';

const TALL = new Set(['house', 'garage', 'wall', 'tree', 'door', 'furniture-tall']);
const KEY = 77, plan = planFor('colonial'), FRAME = { x: 0, z: 0, y: 0, yaw: 0 };

/** Her house (a colonial at the origin, facing +z) as collision: outer and inner walls, and each inner door as a box while it is shut. */
function house() {
  const w = new CollisionWorld(), i = plan.inner;
  w.addBox(0, i.z0 - WALL / 2, plan.W / 2, WALL / 2, 0, 'wall'); w.addBox(0, i.z1 + WALL / 2, plan.W / 2, WALL / 2, 0, 'wall');
  w.addBox(i.x0 - WALL / 2, 0, WALL / 2, plan.D / 2, 0, 'wall'); w.addBox(i.x1 + WALL / 2, 0, WALL / 2, plan.D / 2, 0, 'wall');
  for (const s of interiorWalls(plan)) { const c = (s.a + s.b) / 2, h = (s.b - s.a) / 2; if (s.axis === 'x') w.addBox(c, s.at, h, 0.06, 0, 'wall'); else w.addBox(s.at, c, 0.06, h, 0, 'wall'); }
  const doors = new Map<string, { angle: number; target: number; speed: number; locked: boolean; col: BoxCollider | null; box: () => BoxCollider }>();
  plan.openings.forEach((o, n) => { if (!o.door) return; const box = () => (o.axis === 'x' ? w.addBox(o.x, o.z, o.w / 2, 0.03, 0, 'door') : w.addBox(o.x, o.z, 0.03, o.w / 2, 0, 'door')); doors.set(`${KEY}:d${n}`, { angle: 0, target: 0, speed: 0, locked: false, col: box(), box }); });
  const set = (id: string, a: number): void => { const d = doors.get(id)!; d.angle = a; if (a > 0.08 && d.col) { w.remove(d.col); d.col = null; } if (a <= 0.08 && !d.col) d.col = d.box(); };
  const tick = (dt: number): void => { for (const [id, d] of doors) if (d.angle !== d.target) { const s = Math.sign(d.target - d.angle) * d.speed * dt; set(id, Math.abs(d.target - d.angle) <= Math.abs(s) ? d.target : d.angle + s); } };
  return { w, doors, set, tick };
}

function fake(H: ReturnType<typeof house>, pl: { x: number; z: number; yaw: number }) {
  const w = H.w, st = { shown: false, seenAtShow: null as boolean | null, exposedAtHide: null as boolean | null, steps: 0, drifts: [] as Array<[string, number]>, placed: [] as Array<[number, number, number]> };
  const hidden = (x: number, z: number, ox = pl.x, oz = pl.z): boolean => { const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz); return d >= 0.5 && w.raycast(ox, oz, dx / d, dz / d, d, TALL) < d - 0.3; };
  const exposed = (x: number, _y: number, z: number): boolean => !hidden(x, z);
  const visible = (x: number, _y: number, z: number): boolean => { const dx = x - pl.x, dz = z - pl.z, d = Math.hypot(dx, dz); const c = d < 0.01 ? 1 : (dx * -Math.sin(pl.yaw) + dz * -Math.cos(pl.yaw)) / d; return c > Math.cos(0.8) && !hidden(x, z); };
  const walls = new Set(['wall', 'house']);
  const host: FirstHost = {
    player(o) { o.x = pl.x; o.z = pl.z; o.yaw = pl.yaw; }, visible, exposed, hidden, ground: () => 0,
    show() { st.shown = true; st.seenAtShow = null; },
    hide() { st.shown = false; const p = st.placed.at(-1)!; st.exposedAtHide = exposed(p[0], 0, p[1]); },
    place(x, _y, z, yaw) { st.placed.push([x, z, yaw]); if (st.shown && st.seenAtShow === null) st.seenAtShow = seenBy(host, x, 0, z); }, setSpeed() {}, setGaze() {},
    solids: (x, z, r) => w.query(x, z, r),
    walled(x0, z0, x1, z1) { const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); return d > 1e-3 && w.raycast(x0, z0, dx / d, dz / d, d, walls) < d - 0.05; },
    door: (id) => H.doors.get(id) ?? null,
    drift(id, to, secs) { const d = H.doors.get(id)!; d.target = to; d.speed = Math.max(0.2, Math.abs(to - d.angle) / secs); st.drifts.push([id, to]); },
    setDoor: (id, a) => { H.set(id, a); H.doors.get(id)!.target = a; },
    steps() { st.steps++; },
  };
  return { host, st };
}

const stageWorld = (stages: Stage[], o: Partial<{ found: number; inside: boolean; allowed: boolean }> = {}) => ({ inside: () => o.inside ?? true, found: () => o.found ?? 3, busy: () => false, stages: () => stages, allowed: () => o.allowed ?? true });

describe('first meeting: where she can be met', () => {
  const stages = stagesOf(plan, KEY, FRAME);
  it('every inner door gives places: in the doorway frame of the room behind it, or stepping out into the hall', () => {
    expect(stages.length).toBeGreaterThan(3);
    const study = stages.filter((s) => s.herRoom === 'study'); expect(study.map((s) => s.kind).sort()).toEqual(['frame', 'out']);
    for (const s of stages) {
      const her = plan.rooms.find((r) => r.id === s.herRoom)!, near = plan.rooms.find((r) => r.id === s.nearRoom)!;
      const inRoom = (r: typeof her, p: { x: number; z: number }): boolean => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
      expect(inRoom(her, s.wait)).toBe(true); expect(inRoom(her, s.from)).toBe(true); for (const a of s.aside) expect(inRoom(her, a)).toBe(true);
      expect(inRoom(s.kind === 'frame' ? her : near, s.stand)).toBe(true);
      expect(Math.hypot(s.wait.x - s.doorway.x, s.wait.z - s.doorway.z)).toBeGreaterThanOrEqual(1.15);         // past the leaf's sweep
      expect(s.door).toMatch(/^77:d\d$/);
    }
  });
  it('follows the house round when it faces another way', () => {
    const turned = stagesOf(plan, KEY, { x: 10, z: -4, y: 0, yaw: Math.PI / 2 }); expect(turned.length).toBe(stages.length);
    const a = stages[0]!, b = turned[0]!; expect(b.wait.x).toBeCloseTo(10 + a.wait.z, 6); expect(b.wait.z).toBeCloseTo(-4 - a.wait.x, 6);
  });
});

/** Run the meeting with the player standing at `at` looking along `yaw`; `act(t, e)` moves the player. */
function run(at: { x: number; z: number; yaw: number }, act: (t: number, e: FirstEncounter, pl: typeof at) => void, opts: { open?: string[] } = {}) {
  const H = house(); for (const id of opts.open ?? []) { H.set(id, 1.5); H.doors.get(id)!.target = 1.5; }
  const pl = { ...at }, { host, st } = fake(H, pl), stages = stagesOf(plan, KEY, FRAME); let done = 0;
  const e = new FirstEncounter(host, stageWorld(stages)); e.onDone = () => { done++; };
  let t = 0, maxStep = 0, last: [number, number] | null = null;
  while (t < 90 && e.phase !== 'done') {
    const dt = 1 / 30; H.tick(dt); e.update(dt); t += dt; act(t, e, pl);
    if (st.shown) { if (last) maxStep = Math.max(maxStep, Math.hypot(e.x - last[0], e.z - last[1])); last = [e.x, e.z]; } else last = null;
  }
  return { e, st, H, done, maxStep, t };
}

describe('first meeting: the sequence', () => {
  it('footsteps behind the study door, it eases open, she stands in its frame, steps aside when the player comes, and the door drifts shut', () => {
    // the player in the kitchen, looking west through the open kitchen door, across the hall, at the study door
    const r = run({ x: 4, z: -2.3, yaw: Math.PI / 2 }, (_t, e, pl) => { if (e.phase === 'stare' && e.seen > 3) { pl.x -= 1.2 / 30; } if (e.phase === 'after' && pl.x < 1.6) pl.x = 4; }, { open: ['77:d3'] });
    expect(r.e.log.find((l) => l.startsWith('stage'))).toMatch(/^stage frame 77:d2: study seen from hall/);
    expect(r.st.steps).toBe(1); expect(r.st.seenAtShow).toBe(false);                                    // put there unseen, behind the shut door
    expect(r.st.drifts[0]).toEqual(['77:d2', FIRST.openTo]);
    expect(r.e.log).toContain('stare'); expect(r.e.log.some((l) => l === 'steps aside: the player came toward her')).toBe(true);
    expect(r.st.exposedAtHide).toBe(false);                                                             // gone only once the wall hid her
    expect(r.st.drifts.at(-1)).toEqual(['77:d2', 0]); expect(r.done).toBe(1); expect(r.e.phase).toBe('done');
    expect(r.maxStep).toBeLessThan(0.06);                                                               // walked, never jumped
  });
  it('she is gone when the player looks away and back, and she never moves while being looked at', () => {
    let lookedAway = -1, movedWhileWatched = 0, px = 0, pz = 0;
    const r = run({ x: 4, z: -2.3, yaw: Math.PI / 2 }, (t, e, pl) => {
      if (e.phase === 'stare') { if (e.seen > 0.1 && (px || pz)) movedWhileWatched = Math.max(movedWhileWatched, Math.hypot(e.x - px, e.z - pz)); px = e.x; pz = e.z; }
      if (e.phase === 'stare' && e.seen > 4 && lookedAway < 0) { lookedAway = t; pl.yaw = -Math.PI / 2; }                    // turns round
      if (lookedAway > 0 && t - lookedAway > 3) pl.yaw = Math.PI / 2;                                                       // and back
    }, { open: ['77:d3'] });
    expect(r.e.log).toContain('steps aside: the player looked away'); expect(r.e.log).toContain('gone while the player looked away');
    expect(movedWhileWatched).toBe(0); expect(r.done).toBe(1);
  });
  it('down the hall: she comes out of the study door into the hall, turns to the player and stands; goes back when approached', () => {
    let arrived: { x: number; z: number; yaw: number } | null = null;
    const r = run({ x: 0.2, z: 3.2, yaw: 0 }, (_t, e, pl) => {
      if (e.phase === 'stare' && !arrived && e.seen > 2) arrived = { x: e.x, z: e.z, yaw: e.yaw };
      if (arrived && e.phase === 'stare' && e.seen > 5) pl.z -= 1.1 / 30;
      if (e.phase === 'after') pl.z = 3.2;
    });
    expect(r.e.log.find((l) => l.startsWith('stage'))).toMatch(/^stage out /); expect(r.st.seenAtShow).toBe(false);
    expect(arrived).not.toBeNull(); const a = arrived!;
    expect(a.x).toBeGreaterThan(-1.1); expect(a.x).toBeLessThan(1.1);                                  // in the hall
    const toPlayer = Math.atan2(0.2 - a.x, 3.2 - a.z); expect(Math.abs(Math.atan2(Math.sin(a.yaw - toPlayer), Math.cos(a.yaw - toPlayer)))).toBeLessThan(0.35);   // facing the player
    expect(r.e.log.some((l) => l.startsWith('steps aside: the player came toward her'))).toBe(true); expect(r.st.exposedAtHide).toBe(false); expect(r.done).toBe(1);
    expect(r.maxStep).toBeLessThan(0.06);
  });
  it('the player opening the door during the footsteps spoils it (she was never there); it can come again later', () => {
    const H = house(), pl = { x: 4, z: -2.3, yaw: Math.PI / 2 }; H.set('77:d3', 1.5); H.doors.get('77:d3')!.target = 1.5;
    const { host, st } = fake(H, pl), e = new FirstEncounter(host, stageWorld(stagesOf(plan, KEY, FRAME)));
    for (let i = 0; i < 30 * 30 && e.phase !== 'steps'; i++) e.update(1 / 30);
    expect(e.phase).toBe('steps'); H.set(e.stage!.door, 1.2); e.update(1 / 30);
    expect(e.phase).toBe('idle'); expect(st.shown).toBe(false); expect(e.log.at(-1)).toMatch(/player opened the door first/);
    for (let i = 0; i < 30 * (FIRST.spoilCooldown + FIRST.inside + 5) && e.phase === 'idle'; i++) { H.tick(1 / 30); e.update(1 / 30); }
    expect(e.phase).not.toBe('idle');
  });
  it('waits for enough of her things, for time inside, and never while the hunt is out', () => {
    const H = house(), pl = { x: 4, z: -2.3, yaw: Math.PI / 2 }; H.set('77:d3', 1.5);
    const o = { found: 2, inside: true, allowed: true }, { host } = fake(H, pl), stages = stagesOf(plan, KEY, FRAME);
    const e = new FirstEncounter(host, { inside: () => o.inside, found: () => o.found, busy: () => false, stages: () => stages, allowed: () => o.allowed });
    for (let i = 0; i < 30 * 60; i++) e.update(1 / 30); expect(e.phase).toBe('idle');
    o.found = 3; o.allowed = false; for (let i = 0; i < 30 * 60; i++) e.update(1 / 30); expect(e.phase).toBe('idle');
    o.allowed = true; for (let i = 0; i < 30 * 2; i++) e.update(1 / 30); expect(e.phase).toBe('steps');
  });
  it('happens once: finished is finished', () => {
    const H = house(), { host } = fake(H, { x: 4, z: -2.3, yaw: Math.PI / 2 }), e = new FirstEncounter(host, stageWorld(stagesOf(plan, KEY, FRAME)));
    e.finish(); for (let i = 0; i < 30 * 60; i++) e.update(1 / 30); expect(e.phase).toBe('done'); expect(e.busy).toBe(false);
  });
});

describe('the quiet at the start of a run', () => {
  it('holds the hunt 8 to 12 minutes, through the meeting, and 90 s after it', () => {
    for (const r of [0, 0.5, 0.999]) { const x = new Exploration(() => r); expect(x.length).toBeGreaterThanOrEqual(480); expect(x.length).toBeLessThanOrEqual(720); }
    const x = new Exploration(() => 0); expect(x.hold(false)).toBe(true);
    x.update(479); expect(x.hold(false)).toBe(true); x.update(2); expect(x.hold(false)).toBe(false); expect(x.hold(true)).toBe(true);
    x.met(); expect(x.hold(false)).toBe(true); x.update(EXPLORE.after - 1); expect(x.hold(false)).toBe(true); x.update(2); expect(x.hold(false)).toBe(false);
  });
  it('a given length (the URL), and none once it is over for the run', () => {
    expect(new Exploration(() => 0.5, 40).length).toBe(40); const over = new Exploration(() => 0.5, null, true); expect(over.length).toBe(0); expect(over.hold(false)).toBe(false);
  });
});

describe('doors that move by themselves', () => {
  it('drift: slow, about the time asked, creeping in at the end; shutting the same way ends in the latch', () => {
    const d = new Door({ id: 'x', hx: 0, hz: 0, closedAt: 0, swing: 1, width: 0.82, thick: 0.044, y: 0, outer: false, locked: false });
    expect(d.drift(1.15, 3.2)?.sound).toBe('drift');
    let t = 0; const at = (s: number) => { while (t < s) { d.update(1 / 60, []); t += 1 / 60; } return d.angle; };
    expect(at(0.5)).toBeLessThan(0.4); expect(at(1.6)).toBeLessThan(1.1); expect(at(4.5)).toBeGreaterThan(1.1);
    d.drift(0, 2.4); let shut: string | null = null; for (let i = 0; i < 60 * 6 && !shut; i++) shut = d.update(1 / 60, [])?.sound ?? null;
    expect(shut).toBe('close'); expect(d.angle).toBe(0);
    d.use(); let t2 = 0; while (d.angle < 1.2 && t2 < 3) { d.update(1 / 60, []); t2 += 1 / 60; } expect(t2).toBeLessThan(1.2);   // a hand opens it at the usual speed again
  });
});

describe('music and story state for the meeting', () => {
  it('hush silences every layer', () => {
    const p = new MusicPlan(() => 0, 2); const t = p.targets({ fear: 0.8, state: 'stalk', safe: false, hush: true }, 0.1); expect(t.tension).toBe(0); expect(t.explore + t.safe + t.hunt).toBe(0);
  });
  it('events are kept per run and can be forgotten', () => {
    const data: Record<string, string> = {}, st = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
    const a = new StoryState(st, 5); a.happen('A.encounter'); expect(new StoryState(st, 5).happened('A.encounter')).toBe(true);
    a.forget('A.encounter'); expect(new StoryState(st, 5).happened('A.encounter')).toBe(false);
  });
});
