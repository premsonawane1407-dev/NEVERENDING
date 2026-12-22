import { describe, expect, it } from 'vitest';
import { frameToWorld } from '../../src/city/EdgeField';
import { CityWorld } from '../../src/city/CityWorld';
import type { GroundSample } from '../../src/world/Grading';

const W = new CityWorld(7001);
const R = 420;
const edges = W.ensure(-R, -R, R, R).filter((e) => e.x1 > -R + 60 && e.x0 < R - 60 && e.z1 > -R + 60 && e.z0 < R - 60);
const g: GroundSample = { y: 0, surface: 'grass' }, g2: GroundSample = { y: 0, surface: 'grass' };
const P = { x: 0, z: 0, tx: 0, tz: 0 };

describe('city ground', () => {
  it('answers everywhere, with finite heights, and sees roads, kerbs, sidewalks and lawn', () => {
    const kinds: Record<string, number> = {}; let lo = Infinity, hi = -Infinity;
    for (let x = -300; x < 300; x += 9.7) for (let z = -300; z < 300; z += 8.3) { W.surfaceAt(x, z, g); expect(Number.isFinite(g.y)).toBe(true); lo = Math.min(lo, g.y); hi = Math.max(hi, g.y); kinds[g.surface] = (kinds[g.surface] ?? 0) + 1; }
    expect(kinds['asphalt']).toBeGreaterThan(20); expect(kinds['concrete']).toBeGreaterThan(20); expect(kinds['grass']).toBeGreaterThan(1500);
    expect(hi - lo).toBeLessThan(14);
  });

  it('the road centreline is exactly the planned profile, with asphalt in the middle and concrete beyond 3.5 m', () => {
    let checked = 0;
    for (const e of edges.slice(0, 60)) {
      const c = W.ctx(e);
      for (let s = c.eg.sA + 6; s < c.eg.sB - 6; s += 9) {
        frameToWorld(e, s, 0, P); W.surfaceAt(P.x, P.z, g); expect(g.surface).toBe('asphalt'); expect(Math.abs(g.y - c.eg.y(s))).toBeLessThan(0.1);   // crown within camber + gutter dips
        frameToWorld(e, s, 4.4, P); W.surfaceAt(P.x, P.z, g); expect(g.surface).toBe('concrete'); frameToWorld(e, s, -4.4, P); W.surfaceAt(P.x, P.z, g); expect(g.surface).toBe('concrete'); checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('walking the centreline of every street and its sidewalks has no jumps larger than a curb', () => {
    let worst = 0, worstWhere = '';
    for (const e of edges) {
      const c = W.ctx(e);
      for (const lat of [0, 1.7, 4.4, -4.4]) {
        let prev: number | null = null;
        const road = Math.abs(lat) < 3;                                                                    // the roadway runs on through the junction mouths, a straight sidewalk path would walk into the road at a corner
        for (let s = road ? Math.max(0.3, c.eg.sA - 22) : c.eg.sA + 0.5; s < (road ? Math.min(e.len - 0.3, c.eg.sB + 22) : c.eg.sB - 0.5); s += 0.25) {
          frameToWorld(e, s, lat, P); W.surfaceAt(P.x, P.z, g);
          if (prev !== null) { const d = Math.abs(g.y - prev); if (d > worst) { worst = d; worstWhere = `${e.id} s=${s.toFixed(1)} lat=${lat}`; } }
          prev = g.y;
        }
      }
    }
    // driveway aprons and slab settlement stay well below a curb (15 cm); anything above would be a hole or a cliff in the road surface
    expect(worst, worstWhere).toBeLessThan(0.12);
  });

  it('is continuous across junction mouths: height jump between s0-0.3 and s0+0.3 stays tiny', () => {
    let worst = 0, n = 0;
    for (const node of W.net.nodesOf(edges)) {
      if (Math.abs(node.x) > 330 || Math.abs(node.z) > 330) continue; const ng = W.roads.node(node);
      for (const a of ng.arms) {
        if (a.s0 < 2) continue; const e = a.arm.edge, sg = a.arm.atStart ? 1 : -1;
        for (const lat of [-3, 0, 3]) {
          const sIn = a.arm.atStart ? a.s0 - 0.3 : e.len - a.s0 + 0.3, sOut = a.arm.atStart ? a.s0 + 0.3 : e.len - a.s0 - 0.3; void sg;
          frameToWorld(e, sIn, lat, P); W.surfaceAt(P.x, P.z, g); frameToWorld(e, sOut, lat, P); W.surfaceAt(P.x, P.z, g2); worst = Math.max(worst, Math.abs(g.y - g2.y)); n++;
        }
      }
    }
    expect(n).toBeGreaterThan(50); expect(worst).toBeLessThan(0.06);
  });

  it('lawn is continuous (no cliffs between neighbouring 1 m points) away from walls, stairs and kerbs', () => {
    let big = 0, n = 0;
    for (let x = -250; x < 250; x += 1) for (let z = -250; z < 250; z += 37) {
      W.surfaceAt(x, z, g); if (g.surface !== 'grass') continue; W.surfaceAt(x + 1, z, g2); if (g2.surface !== 'grass') continue; n++; if (Math.abs(g.y - g2.y) > 0.45) big++;
    }
    expect(n).toBeGreaterThan(2000); expect(big / n).toBeLessThan(0.004);
  });

  it('the lawn mesh height hides under road surfaces and matches the lawn elsewhere', () => {
    let under = 0, tot = 0;
    for (let x = -200; x < 200; x += 3.1) for (let z = -200; z < 200; z += 3.7) {
      W.surfaceAt(x, z, g); const m = W.lawnMeshY(x, z);
      if (W.onRoad(x, z)) { tot++; if (m <= g.y - 0.09) under++; } else expect(m).toBeCloseTo(W.lawn(x, z), 9);
    }
    expect(tot).toBeGreaterThan(50); expect(under).toBe(tot);
  });
});

describe('city lots', () => {
  it('create a real neighbourhood: plenty of lots, every lot on its own street, none on a road', () => {
    let lots = 0, wrong = 0, probes = 0, nz = 0; const zones: Record<string, number> = {};
    for (const e of edges) {
      const c = W.ctx(e); lots += c.lots.length;
      for (const l of c.lots) {
        zones[l.zone] = (zones[l.zone] ?? 0) + 1; expect(l.backD).toBeGreaterThan(20); expect(l.backD).toBeLessThanOrEqual(34.5);
        for (const [u, v] of [[0.2, 8], [0.5, 8], [0.8, 8], [0.2, l.backD - 1], [0.5, l.backD - 1], [0.8, l.backD - 1], [0.5, 17]] as const) {
          const s = -(l.zNear + (l.zFar - l.zNear) * u); frameToWorld(e, s, l.side * v, P); probes++;
          const d = W.index.nearestOther(P.x, P.z, e, 80); if (d < v + 0.5) wrong++;                                           // closer to another street than to its own = overlap
          if (W.onRoad(P.x, P.z)) nz++;
        }
      }
    }
    expect(lots).toBeGreaterThan(80); expect(zones['established']).toBeGreaterThan(20); expect(zones['quiet'] ?? 0).toBeGreaterThan(0); expect(zones['neglected'] ?? 0).toBeGreaterThan(0);
    expect(wrong / probes).toBeLessThan(0.005); expect(nz).toBe(0);
  });
  it('lots are deterministic', () => {
    const W2 = new CityWorld(7001); const es = W2.ensure(-R, -R, R, R); let same = 0, n = 0;
    for (const e of es.slice(0, 40)) { const a = W.ctx(W.index.edges.get(e.id)!).lots, b = W2.ctx(e).lots; n++; if (a.length === b.length && a.every((l, i) => l.key === b[i]!.key && l.variant === b[i]!.variant && l.zc === b[i]!.zc)) same++; }
    expect(same).toBe(n);
  });
});
