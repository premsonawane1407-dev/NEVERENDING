import { describe, expect, it } from 'vitest';
import { DEMO, Sighting, type Frame, type SightingHost, type StreetFrame } from '../../src/characters/encounter/Sighting';

/** A fake world: a straight street along +x (s = x, lat = z), flat ground, boxes for houses (tall) and fences (low), a fog range and a 110-degree view. */
interface Box { x0: number; x1: number; z0: number; z1: number; tall: boolean }
function segHitsBox(ax: number, az: number, bx: number, bz: number, b: Box): boolean {
  let t0 = 0, t1 = 1; const d = [bx - ax, bz - az], p = [ax, az], lo = [b.x0, b.z0], hi = [b.x1, b.z1];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]!) < 1e-12) { if (p[i]! < lo[i]! || p[i]! > hi[i]!) return false; continue; }
    let a = (lo[i]! - p[i]!) / d[i]!, c = (hi[i]! - p[i]!) / d[i]!; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
  }
  return true;
}
interface Opts { boxes?: Box[]; range?: number; playerLat?: number; streetEnd?: number }
function makeWorld(o: Opts = {}) {
  const boxes = o.boxes ?? [], range = o.range ?? 58, lat = o.playerLat ?? 4.4;
  const w = {
    px: 0, pz: lat, yaw: -Math.PI / 2, shown: false, speed: 0, afraid: false, gaze: false, pose: { x: 0, y: 0, z: 0, yaw: 0 }, last: null as { x: number; z: number } | null,
    maxStep: 0, hides: [] as Array<{ visible: boolean; dist: number }>, poses: [] as Array<{ x: number; z: number }>, shows: 0,
  };
  const eye = () => ({ x: w.px, z: w.pz });
  const los = (x: number, z: number, ox = w.px, oz = w.pz) => boxes.some((b) => b.tall && segHitsBox(ox, oz, x, z, b));
  const street: StreetFrame = { at: (s: number, l: number, out: Frame) => { out.x = s; out.z = l; out.tx = 1; out.tz = 0; }, sMin: 0, sMax: o.streetEnd ?? 400, s: 0, lat, dir: 1 };
  const visible = (x: number, _y: number, z: number): boolean => {
    const dx = x - w.px, dz = z - w.pz, d = Math.hypot(dx, dz); if (d > range) return false;
    const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw); if (d > 0.5 && (dx * fx + dz * fz) / d < Math.cos((55 * Math.PI) / 180)) return false;
    return !los(x, z);
  };
  const host: SightingHost = {
    player(out) { out.x = w.px; out.z = w.pz; out.yaw = w.yaw; },
    street: () => { street.s = w.px; return street; },
    visible, exposed: (x, _y, z) => Math.hypot(x - w.px, z - w.pz) <= range && !los(x, z), hidden: (x, z, ox, oz) => (ox === undefined || oz === undefined ? los(x, z) : los(x, z, ox, oz)),
    clear: (x0, z0, x1, z1) => !boxes.some((b) => segHitsBox(x0, z0, x1, z1, b)),
    ground: () => 0,
    show() { w.shown = true; w.shows++; }, hide() { w.shown = false; w.hides.push({ visible: visible(w.pose.x, 0, w.pose.z), dist: Math.hypot(w.pose.x - w.px, w.pose.z - w.pz) }); },
    place(x, y, z, yaw) {
      if (w.last) w.maxStep = Math.max(w.maxStep, Math.hypot(x - w.last.x, z - w.last.z)); w.last = { x, z }; w.pose = { x, y, z, yaw }; w.poses.push({ x, z });
    },
    setSpeed(v) { w.speed = v; }, setAfraid(on) { w.afraid = on; }, setGaze(on) { w.gaze = on; },
  };
  const eyeFn = eye; void eyeFn;
  return { w, host, visible, boxes };
}
/** Step the sighting at 60 Hz while the player walks along +x at `v` m/s for `secs` seconds (v = 0: stands still, looking down the street). */
function run(s: Sighting, w: ReturnType<typeof makeWorld>['w'], secs: number, v = 0, until?: () => boolean): number {
  let t = 0; for (; t < secs; t += 1 / 60) { w.px += v / 60; s.update(1 / 60); if (until?.()) break; } return t;
}
const HOUSES: Box[] = [{ x0: 20, x1: 34, z0: -26, z1: -14, tall: true }, { x0: 42, x1: 58, z0: -26, z1: -14, tall: true }, { x0: 20, x1: 34, z0: 14, z1: 26, tall: true }, { x0: 66, x1: 80, z0: -26, z1: -14, tall: true }];

describe('Sighting: when she appears', () => {
  it('does not appear before the player has walked a little, then does', () => {
    const { w, host } = makeWorld(); const s = new Sighting(host);
    run(s, w, 2.5, 0); expect(s.state).toBe('waiting'); run(s, w, 1, 0); expect(s.state).toBe('waiting');        // time passed but the player has not moved
    run(s, w, 6, 1.55); expect(s.state).toBe('approach'); expect(w.shown).toBe(true);
  });
  it('appears on the far sidewalk, 64 m down the street, out of the player\'s sight', () => {
    const { w, host, visible } = makeWorld(); const s = new Sighting(host); s.trigger(); s.update(1 / 60);
    expect(s.state).toBe('approach'); expect(w.pose.z).toBeCloseTo(-4.4, 1); expect(w.pose.x - w.px).toBeCloseTo(64, 0); expect(visible(w.pose.x, 0, w.pose.z)).toBe(false);
  });
  it('never appears in view: with a fog range that shows 64 m ahead she waits (and does not pop in)', () => {
    const { w, host } = makeWorld({ range: 200 }); const s = new Sighting(host); s.trigger(); for (let i = 0; i < 300; i++) s.update(1 / 60);
    expect(s.state).toBe('waiting'); expect(w.shows).toBe(0);
  });
  it('waits when there is not enough street ahead', () => {
    const { w, host } = makeWorld({ streetEnd: 50 }); const s = new Sighting(host); s.trigger(); for (let i = 0; i < 120; i++) s.update(1 / 60); expect(s.state).toBe('waiting'); expect(w.shows).toBe(0);
  });
  it('stays on the far side of the street when the player is on the other sidewalk', () => {
    const { w, host } = makeWorld({ playerLat: -4.4 }); const s = new Sighting(host); s.trigger(); s.update(1 / 60); expect(w.pose.z).toBeCloseTo(4.4, 1);
  });
});

describe('Sighting: walking toward the player', () => {
  it('walks toward the player at a walking pace, never jumps, turned along the street, calm and looking ahead', () => {
    const { w, host } = makeWorld(); const s = new Sighting(host); s.trigger(); s.update(1 / 60); const x0 = w.pose.x;
    run(s, w, 5, 0); expect(s.state).toBe('approach');
    expect(x0 - w.pose.x).toBeGreaterThan(4); expect(x0 - w.pose.x).toBeLessThan(5.2); expect(w.speed).toBeCloseTo(DEMO.walkSpeed, 2);
    expect(Math.abs(Math.abs(w.pose.yaw) - Math.PI / 2)).toBeLessThan(0.01); expect(w.pose.x - x0).toBeLessThan(0);                   // facing -x: toward the player
    expect(w.afraid).toBe(false); expect(w.gaze).toBe(false); expect(w.maxStep).toBeLessThan(0.1);
  });
  it('notices a player who comes close (and can see her)', () => {
    const { w, host } = makeWorld(); const s = new Sighting(host); s.trigger(); s.update(1 / 60);
    run(s, w, 40, 1.55, () => s.state !== 'approach'); expect(s.state).toBe('watch'); expect(s.log.at(-1)?.note).toMatch(/close/);
    expect(Math.hypot(w.pose.x - w.px, w.pose.z - w.pz)).toBeLessThan(DEMO.noticeDist + 1); expect(w.afraid).toBe(true); expect(w.gaze).toBe(true);
  });
  it('notices a player who keeps looking at her from far away, but not one who looks elsewhere', () => {
    const aim = (w: ReturnType<typeof makeWorld>['w'], off = 0): void => { w.yaw = Math.atan2(-(w.pose.x - w.px), -(w.pose.z - w.pz)) + off; };   // yaw that looks at her (+ an offset)
    const a = makeWorld(); const sa = new Sighting(a.host); sa.trigger(); sa.update(1 / 60); a.w.px = a.w.pose.x - 38; aim(a.w);              // she is now 38 m away: in looking range (42 m), but not yet close (21 m); the player looks straight at her
    run(sa, a.w, 0.8, 0); expect(sa.state).toBe('approach'); run(sa, a.w, 0.5, 0); expect(sa.state).toBe('watch'); expect(sa.log.at(-1)?.note).toMatch(/stared/);
    const b = makeWorld(); const sb = new Sighting(b.host); sb.trigger(); sb.update(1 / 60); b.w.px = b.w.pose.x - 38; aim(b.w, 0.5);  // looking 29 degrees to the side of her
    run(sb, b.w, 3, 0); expect(sb.state).toBe('approach');
  });
});

describe('Sighting: watching, then running, then gone', () => {
  const cycle = (opts: Opts) => {
    const { w, host, visible, boxes } = makeWorld(opts); const s = new Sighting(host); s.trigger(); s.update(1 / 60);
    const inside: number[] = []; let speedMax = 0, t = 0, watchStart = -1, fleeStart = -1;
    for (; t < 200; t += 1 / 60) {
      w.px += (s.state === 'approach' ? 1.55 : 0) / 60; s.update(1 / 60); speedMax = Math.max(speedMax, w.speed);
      if (s.state === 'watch' && watchStart < 0) watchStart = t; if (s.state === 'flee' && fleeStart < 0) fleeStart = t;
      if (s.state === 'flee' && boxes.some((b) => w.pose.x > b.x0 && w.pose.x < b.x1 && w.pose.z > b.z0 && w.pose.z < b.z1)) inside.push(t);
      if (s.count > 0) break;
    }
    return { w, s, visible, t, inside, speedMax, watchTime: fleeStart - watchStart };
  };
  it('stares for the watch time, then runs, and is removed only when out of sight and not at the player\'s feet', () => {
    const r = cycle({ boxes: HOUSES }); expect(r.s.count).toBe(1); expect(r.s.state).toBe('waiting');
    expect(r.watchTime).toBeGreaterThan(DEMO.watchTime - 0.1); expect(r.watchTime).toBeLessThan(DEMO.watchTime + 0.3);
    expect(r.speedMax).toBeGreaterThan(2.7); expect(r.w.hides.length).toBe(1);
    expect(r.w.hides[0]!.visible).toBe(false); expect(r.w.hides[0]!.dist).toBeGreaterThanOrEqual(DEMO.removeDist);
    expect(r.w.maxStep).toBeLessThan(DEMO.runSpeed / 60 + 0.01);                                                                                // no teleport: the largest move in a frame is a running stride
    expect(r.inside).toEqual([]);                                                                                                               // never runs through a house
    expect(['single', 'double', 'street', 'free']).toContain(r.s.lastPlan);
  });
  it('in the open street (no houses) she runs away down the street into the fog and goes when it hides her', () => {
    const r = cycle({}); expect(r.s.count).toBe(1); expect(r.s.lastPlan).toBe('street'); expect(r.w.hides[0]!.visible).toBe(false);
    expect(Math.hypot(r.w.pose.x - r.w.px, r.w.pose.z - r.w.pz)).toBeGreaterThan(40);
  });
  it('prefers a run that ends hidden behind a house when one is reachable', () => {
    // she is stopped next to a gap between two houses; the player is looking along the street from the near sidewalk
    const boxes: Box[] = [{ x0: 20, x1: 34, z0: -26, z1: -14, tall: true }, { x0: 40, x1: 56, z0: -26, z1: -14, tall: true }];
    const r = cycle({ boxes }); expect(['single', 'double']).toContain(r.s.lastPlan); expect(r.w.hides[0]!.visible).toBe(false);
  });
  it('does not remove her while she is visible, however long she has run', () => {
    const { w, host } = makeWorld({ range: 5000 }); const s = new Sighting(host, { spawnDist: 64 });
    // visible at the spawn point with this huge range, so put her in place by letting the player look away while she spawns
    w.yaw = Math.PI / 2; s.trigger(); s.update(1 / 60); expect(s.state).toBe('approach'); w.yaw = -Math.PI / 2; w.px = w.pose.x - 25; run(s, w, 20, 0, () => s.state === 'flee'); expect(s.state).toBe('flee');
    run(s, w, 90, 0); expect(w.hides.length).toBe(0); expect(s.state).toBe('flee');
  });
});

describe('Sighting: vanishing is the world\'s doing, not the player\'s', () => {
  it('is not removed because the player looks away from her: only a solid or the fog may hide her', () => {
    const { w, host } = makeWorld({ range: 5000 }); const s = new Sighting(host); w.yaw = Math.PI / 2; s.trigger(); s.update(1 / 60); expect(s.state).toBe('approach');
    w.yaw = -Math.PI / 2; w.px = w.pose.x - 25; run(s, w, 20, 0, () => s.state === 'flee'); expect(s.state).toBe('flee');
    w.yaw = Math.PI / 2;                                                                                  // the player turns his back on her and keeps it turned
    run(s, w, 60, 0); expect(w.hides.length).toBe(0); expect(s.state).toBe('flee');
  });
  it('is removed once a house hides her even if the player is looking straight at the spot', () => {
    const boxes: Box[] = [{ x0: 36, x1: 60, z0: -30, z1: -12, tall: true }];                              // a long house on her side of the street
    const { w, host } = makeWorld({ boxes }); const s = new Sighting(host); s.trigger(); s.update(1 / 60);
    for (let i = 0; i < 60 * 150 && s.count === 0; i++) { w.px += (s.state === 'approach' ? 1.55 : 0) / 60; s.update(1 / 60); }
    expect(s.count).toBe(1); expect(w.hides[0]!.visible).toBe(false);
  });
});

describe('Sighting: infrequent', () => {
  it('waits for both the cooldown time and the distance walked before the next one', () => {
    const { w, host } = makeWorld({ boxes: HOUSES }); const s = new Sighting(host);
    s.trigger(); s.update(1 / 60);
    for (let i = 0; i < 60 * 200 && s.count === 0; i++) { w.px += (s.state === 'approach' ? 1.55 : 0) / 60; s.update(1 / 60); }
    expect(s.count).toBe(1); const shows = w.shows;
    run(s, w, 60, 0); expect(w.shows).toBe(shows);                                                       // long enough but the player stood still
    w.px = 0; run(s, w, 5, 1.55); expect(w.shows).toBe(shows);                                           // walked a bit but not far enough (and the cooldown has just passed)
    run(s, w, 40, 1.55); expect(w.shows).toBe(shows + 1);                                                // both satisfied
  });
  it('can be switched off', () => {
    const { w, host } = makeWorld(); const s = new Sighting(host); s.enabled = false; s.trigger(); run(s, w, 10, 1.55); expect(w.shows).toBe(0);
  });
});
