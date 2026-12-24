import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/physics/Collision2D';
import { doorwaySites, exposure, hideSites, peekSites, seenBy, SiteEncounter, SITE_DEMO, type Site, type SiteHost } from '../../src/characters/encounter/SiteEncounter';

const TALL = new Set(['house', 'garage', 'wall', 'tree']);
/** A small street: a house (front facing +z, towards the player's side), a tree, a second house to run behind. */
function world(): CollisionWorld { const w = new CollisionWorld(); w.addBox(0, -30, 5, 4, 0, 'house'); w.addCircle(14, -22, 0.45, 'tree'); w.addBox(-22, -34, 5, 4, 0, 'house'); return w; }
function fake(w: CollisionWorld, pl = { x: 0, z: 0, yaw: Math.PI }) {
  const st = { shown: false, visibleAtShow: null as boolean | null, exposedAtHide: null as boolean | null, placed: [] as Array<[number, number]> };
  const hidden = (x: number, z: number, ox = pl.x, oz = pl.z): boolean => { const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz); return d >= 1 && w.raycast(ox, oz, dx / d, dz / d, d, TALL) < d - 0.5; };
  const exposed = (x: number, _y: number, z: number): boolean => Math.hypot(x - pl.x, z - pl.z) <= 58 && !hidden(x, z);
  const visible = (x: number, _y: number, z: number): boolean => { const dx = x - pl.x, dz = z - pl.z, d = Math.hypot(dx, dz); if (d > 58) return false; const c = d < 0.01 ? 1 : (dx * -Math.sin(pl.yaw) + dz * -Math.cos(pl.yaw)) / d; return c > Math.cos(0.7) && !hidden(x, z); };
  const host: SiteHost = { player(o) { o.x = pl.x; o.z = pl.z; o.yaw = pl.yaw; }, visible, exposed, hidden, clear: (a, b, c, d) => { const dx = c - a, dz = d - b, l = Math.hypot(dx, dz); return l < 1e-6 || w.raycast(a, b, dx / l, dz / l, l) >= l; }, ground: () => 0,
    show() { st.shown = true; }, hide() { st.shown = false; st.exposedAtHide = exposed(st.placed.at(-1)![0], 0, st.placed.at(-1)![1]); }, place(x, _y, z) { st.placed.push([x, z]); if (!st.shown) return; }, setSpeed() {}, setAfraid() {}, setGaze() {}, solids: (x, z, r) => w.query(x, z, r) };
  const origShow = host.show; host.show = () => { origShow(); const p = st.placed.at(-1)!; st.visibleAtShow = seenBy(host, p[0], 0.4, p[1]) || seenBy(host, p[0], 1.5, p[1]); };
  return { host, pl, st };
}
const around = (cx: number, cz: number, rs: number[], f: (x: number, z: number) => void): void => { for (const r of rs) for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI; f(cx + Math.sin(a) * r, cz + Math.cos(a) * r); } };

describe('site encounters: where she can stand', () => {
  it('wall peek: flush against the side of a house with only a sliver of her past the corner, facing the player', () => {
    const w = world(), { host, pl } = fake(w); let found = 0;
    around(0, -30, [16, 20, 24, 28], (x, z) => { pl.x = x; pl.z = z; const out: Site[] = []; peekSites(host, { x, z }, SITE_DEMO, out);
      for (const s of out) { found++; const e = exposure(host, s.x, s.z, x, z); expect(e).toBeGreaterThanOrEqual(1); expect(e).toBeLessThanOrEqual(2);
        expect(Math.abs(s.x) > 5 || Math.abs(s.z + 30) > 4).toBe(true);   // outside the house
        expect(Math.abs(Math.atan2(Math.sin(s.yaw - Math.atan2(x - s.x, z - s.z)), Math.cos(s.yaw - Math.atan2(x - s.x, z - s.z))))).toBeLessThan(1e-6); } });
    expect(found).toBeGreaterThan(5);
  });
  it('object hiding: a tree between her and the player, part of her showing', () => {
    const w = world(), { host, pl } = fake(w); let found = 0;
    around(14, -22, [16, 22, 28], (x, z) => { pl.x = x; pl.z = z; const out: Site[] = []; hideSites(host, { x, z }, SITE_DEMO, out); for (const s of out.filter((o) => o.note.includes('tree'))) { found++; const e = exposure(host, s.x, s.z, x, z); expect(e).toBeGreaterThanOrEqual(1); expect(e).toBeLessThanOrEqual(3); expect(Math.hypot(s.x - 14, s.z + 22)).toBeGreaterThan(0.45 + 0.3); } });
    expect(found).toBeGreaterThan(3);
  });
  it('dark doorway: the front of a house, 1 m from the facade, facing out', () => {
    const w = world(), { host, pl } = fake(w); pl.x = 0; pl.z = 4; const out: Site[] = []; doorwaySites(host, { x: 0, z: 4 }, SITE_DEMO, out);
    const s = out.find((o) => o.note === 'house front'); expect(s).toBeDefined(); expect(s!.x).toBeCloseTo(0, 5); expect(s!.z).toBeCloseTo(-25, 5); expect(Math.cos(s!.yaw)).toBeGreaterThan(0.99);   // +z: out of the front
  });
});

describe('site encounters: the sequence', () => {
  const run = (kind: 'peek' | 'hide' | 'doorway', seed: number) => {
    const w = world(), { host, pl, st } = fake(w); const e = new SiteEncounter(host, { firstTravel: 0, firstDelay: 0 }, seed);
    pl.x = 0; pl.z = 0; pl.yaw = Math.PI; if (kind === 'hide') { pl.x = 14; pl.z = 2; }   // facing away from the street: the site is out of view when she is placed
    e.trigger(kind); let t = 0, stage = 0, moved = 0, last: [number, number] | null = null;
    while (t < 240 && !(e.count > 0)) {
      e.update(1 / 60); t += 1 / 60;
      if (st.shown && last) moved = Math.max(moved, Math.hypot(e.x - last[0], e.z - last[1])); if (st.shown) last = [e.x, e.z];
      if (e.state === 'shown' && stage === 0) stage = 1;
      if (stage === 1 && t > 2) { pl.yaw = 0; if (kind === 'hide') pl.yaw = 0; stage = 2; }               // he turns round and looks at her ...
      if (stage === 2) { const tx = e.x, tz = e.z, d = Math.hypot(tx - pl.x, tz - pl.z); if (d > 6) { pl.x += ((tx - pl.x) / d) * 1.2 / 60; pl.z += ((tz - pl.z) / d) * 1.2 / 60; } pl.yaw = Math.atan2(-(tx - pl.x), -(tz - pl.z)); }   // ... and walks up to her
    }
    return { e, st, moved, t };
  };
  for (const kind of ['peek', 'hide', 'doorway'] as const) {
    it(`${kind}: placed out of view, notices him, goes, and is removed only when the world hides her`, () => {
      const r = [1, 2, 3].map((seed) => run(kind, seed)).find((x) => x.e.log.length > 0 && x.e.kind === kind) ?? run(kind, 1);
      expect(r.e.kind).toBe(kind); expect(r.e.count).toBe(1); expect(r.st.visibleAtShow).toBe(false);                 // she never appeared in view
      const states = r.e.log.filter((l) => l.note !== '' && !l.note.startsWith('noticed')).map((l) => l.state); expect(states).toEqual(['shown', 'retreat', 'waiting']);
      expect(r.e.log.some((l) => l.note.startsWith('noticed'))).toBe(true);
      expect(r.moved).toBeLessThan(0.075);                                                                          // no teleport: at most a running stride per frame (3.8 m/s = 6.3 cm)
      expect(r.st.exposedAtHide).toBe(false);                                                                       // removed while nothing could see her
    });
  }
  it('stays quiet: nothing is placed while the cooldown runs, and another encounter can block it', () => {
    const w = world(), { host, pl } = fake(w); let blocked = true; host.blocked = () => blocked; const e = new SiteEncounter(host, { firstTravel: 0, firstDelay: 0 }, 4); pl.yaw = Math.PI;
    e.trigger(); for (let i = 0; i < 600; i++) e.update(1 / 60); expect(e.state).toBe('waiting'); blocked = false; e.trigger(); for (let i = 0; i < 600; i++) e.update(1 / 60); expect(e.state).not.toBe('waiting');
    const e2 = new SiteEncounter(fake(w).host, { firstTravel: 100, firstDelay: 100 }, 4); for (let i = 0; i < 600; i++) e2.update(1 / 60); expect(e2.state).toBe('waiting'); expect(e2.log.length).toBe(0);
  });
});
