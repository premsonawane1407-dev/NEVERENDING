import { describe, expect, it } from 'vitest';
import { Land } from '../../src/city/Land';
import { CityNet, pointAt } from '../../src/city/Net';
import { RoadModel } from '../../src/city/Roads';

const net = new CityNet(7001); const roads = new RoadModel(net);
const box = [-1100, -1100, 1100, 1100] as const;
const edges = net.edgesIn(...box);

describe('Land', () => {
  it('is deterministic and level over most of the world', () => {
    const a = new Land(7001), b = new Land(7001), c = new Land(99);
    let flat = 0, n = 0, diff = 0, maxS = 0;
    for (let x = -3000; x < 3000; x += 97) for (let z = -3000; z < 3000; z += 89) {
      expect(a.height(x, z)).toBe(b.height(x, z)); if (Math.abs(a.height(x, z) - c.height(x, z)) > 0.05) diff++;
      const s = a.formSlope(x, z); if (s < 0.004) flat++; maxS = Math.max(maxS, s); n++;
    }
    expect(flat / n).toBeGreaterThan(0.45);        // selective: most ground has no landform grade at all
    expect(flat / n).toBeLessThan(0.92);           // ... but there are hills and valleys
    expect(diff / n).toBeGreaterThan(0.3);         // another seed is another world
    expect(maxS).toBeLessThan(0.055);              // no landform steeper than ~5 %
  });
  it('keeps hills within a plausible height range', () => {
    const l = new Land(7001); let lo = Infinity, hi = -Infinity;
    for (let x = -4000; x < 4000; x += 50) for (let z = -4000; z < 4000; z += 50) { const h = l.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    expect(hi).toBeGreaterThan(2.5); expect(hi).toBeLessThan(10); expect(lo).toBeLessThan(-1.5); expect(lo).toBeGreaterThan(-8);
  });
});

describe('road profiles', () => {
  it('every road is gentle: grades stay under 7 % and most roads are nearly level', () => {
    let over = 0, level = 0; const mg: number[] = [];
    for (const e of edges) { const g = roads.edge(e); mg.push(g.maxGrade); if (g.maxGrade > 0.07) over++; if (g.maxGrade < 0.02) level++; }
    mg.sort((a, b) => a - b);
    expect(over / edges.length).toBeLessThan(0.02);
    expect(mg[Math.floor(mg.length * 0.5)]!).toBeLessThan(0.03);
    expect(level / edges.length).toBeGreaterThan(0.3);                 // plenty of dead-level streets
  });
  it('arms of one junction share its height (no gaps between roads)', () => {
    for (const n of net.nodesOf(edges)) {
      const ng = roads.node(n);
      for (const a of ng.arms) { const g = roads.edge(a.arm.edge); const y0 = a.arm.atStart ? g.y(0) : g.y(a.arm.edge.len); expect(y0).toBeCloseTo(ng.H, 9); }
    }
  });
  it('profiles are deterministic', () => {
    const net2 = new CityNet(7001), r2 = new RoadModel(net2); const e2 = net2.edgesIn(...box);
    expect(e2.length).toBe(edges.length);
    for (let i = 0; i < edges.length; i += 7) { const A = roads.edge(edges[i]!), B = r2.edge(e2.find((q) => q.id === edges[i]!.id)!); for (let k = 0; k <= A.e.n; k += 9) expect(A.h[k]).toBe(B.h[k]); }
  });
  it('trims are sane and ribbons keep a usable length', () => {
    for (const e of edges) { const g = roads.edge(e); expect(g.s0a).toBeLessThanOrEqual(0.3 * e.len + 1e-9); expect(g.s0b).toBeLessThanOrEqual(0.3 * e.len + 1e-9); expect(g.sB - g.sA).toBeGreaterThan(0.38 * e.len); expect(g.fade(g.sA)).toBe(0); expect(g.fade((g.sA + g.sB) / 2)).toBeGreaterThan(g.sB - g.sA > 45 ? 0.99 : 0.5); }
  });
});

describe('junction shapes', () => {
  const nodes = net.nodesOf(edges).filter((n) => Math.abs(n.x) < 900 && Math.abs(n.z) < 900);
  it('every junction ring is a valid, positively oriented, fan-triangulable polygon', () => {
    let bad = 0;
    for (const n of nodes) {
      const g0 = roads.node(n), r = g0.ring(); let area = 0, neg = 0; if (g0.arms.length === 2 && g0.arms.every((a) => a.s0 === 0)) continue;   // straight pass-through: a zero-area ring by design
      for (let i = 0; i < r.n; i++) { const j = (i + 1) % r.n; const ax = r.pts[i * 2]! - r.cx, az = r.pts[i * 2 + 1]! - r.cz, bx = r.pts[j * 2]! - r.cx, bz = r.pts[j * 2 + 1]! - r.cz; const c = ax * bz - az * bx; area += c / 2; if (c < -1e-3) neg++; }
      if (area <= 0.5 || neg > 0) bad++;
      expect(r.maxR).toBeLessThan(26);
    }
    expect(bad / nodes.length).toBeLessThan(0.03);
  });
  it('the ring meets every arm exactly at its trim, 7 m wide', () => {
    for (const n of nodes) {
      const g = roads.node(n), r = g.ring(); const tmp = { x: 0, z: 0, tx: 0, tz: 0 };
      for (const a of g.arms) {
        const e = a.arm.edge, s = a.arm.atStart ? a.s0 : e.len - a.s0; const found = [-3.5, 3.5].map((lat) => { pointAt(e, s, lat, tmp); let best = Infinity; for (let i = 0; i < r.n; i++) best = Math.min(best, Math.hypot(r.pts[i * 2]! - tmp.x, r.pts[i * 2 + 1]! - tmp.z)); return best; });
        expect(Math.max(...found)).toBeLessThan(1e-6);
      }
    }
  });
  it('heights inside a junction follow the arms and stay within a small band', () => {
    for (const n of nodes) { const g = roads.node(n), r = g.ring(); for (let i = 0; i < r.n; i++) expect(Math.abs(r.y[i]! - g.H)).toBeLessThan(0.9); }
  });
  it('sample() resolves the centre as road and a point just outside a fillet as kerb then walk', () => {
    const out = { y: 0, kind: 0 as 0 | 1 | 2 | 3 }; let curbs = 0, walks = 0;
    for (const n of nodes) {
      const g = roads.node(n), r = g.ring(); if (g.arms.length === 2 && g.arms.every((a) => a.s0 === 0)) continue;
      expect(g.sample(n.x, n.z, out)).toBe(true); expect(out.kind).toBe(0);
      for (let i = 0; i < r.n; i++) if (r.corner[i]) {
        const j = (i + 1) % r.n; const mx = (r.pts[i * 2]! + r.pts[j * 2]!) / 2, mz = (r.pts[i * 2 + 1]! + r.pts[j * 2 + 1]!) / 2, ex = r.pts[j * 2]! - r.pts[i * 2]!, ez = r.pts[j * 2 + 1]! - r.pts[i * 2 + 1]!, l = Math.hypot(ex, ez) || 1;
        const nx = ez / l, nz = -ex / l;     // outward = right of the CCW direction
        if (g.sample(mx + nx * 0.09, mz + nz * 0.09, out) && out.kind === 2) curbs++;
        if (g.sample(mx + nx * 0.9, mz + nz * 0.9, out) && out.kind === 3) walks++;
      }
    }
    expect(curbs).toBeGreaterThan(nodes.length); expect(walks).toBeGreaterThan(nodes.length);
  });
});
