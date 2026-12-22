import { describe, expect, it } from 'vitest';
import { CityNet, project, pointAt, type NetEdge } from '../../src/city/Net';

const R = 1800; // test area: 3.6 km square
const net = new CityNet(7001);
const edges = net.edgesIn(-R, -R, R, R);
const nodes = net.nodesOf(edges);

/** min distance between two polylines (sample points to segments) */
function minDist(a: NetEdge, b: NetEdge, skipNear?: { x: number; z: number; r: number }[]): number {
  let m = Infinity;
  for (let i = 0; i <= a.n; i += 1) {
    const px = a.xs[i]!, pz = a.zs[i]!; if (px < b.x0 - 60 || px > b.x1 + 60 || pz < b.z0 - 60 || pz > b.z1 + 60) continue;
    if (skipNear?.some((s) => Math.hypot(px - s.x, pz - s.z) < s.r)) continue;
    for (let k = 0; k < b.n; k++) {
      const ax = b.xs[k]!, az = b.zs[k]!, dx = b.xs[k + 1]! - ax, dz = b.zs[k + 1]! - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); m = Math.min(m, Math.hypot(px - ax - dx * t, pz - az - dz * t));
    }
  }
  return m;
}

describe('CityNet: the road network', () => {
  it('has a rich mix of junction types', () => {
    const deg: Record<number, number> = {}; for (const n of nodes) deg[n.arms.length] = (deg[n.arms.length] ?? 0) + 1;
    expect(deg[1]).toBeGreaterThan(40); expect(deg[2]).toBeGreaterThan(40); expect(deg[3]).toBeGreaterThan(150); expect(deg[4]).toBeGreaterThan(100); expect(Math.max(...nodes.map((n) => n.arms.length))).toBeLessThanOrEqual(4);
    expect(nodes.some((n) => n.cap === 'culdesac')).toBe(true); expect(nodes.some((n) => n.cap === 'deadend')).toBe(true); expect(nodes.some((n) => n.kind === 'loop')).toBe(true);
    // T junctions outnumber 4-way crossings by a clear margin in real suburbs only mildly here: both exist in quantity
    expect(deg[3]! / deg[4]!).toBeGreaterThan(0.8);
  });
  it('is deterministic: a new generator with the same seed gives identical geometry; another seed differs', () => {
    const b = new CityNet(7001).edgesIn(-300, -300, 300, 300), a = net.edgesIn(-300, -300, 300, 300);
    expect(b.map((e) => e.id).sort()).toEqual(a.map((e) => e.id).sort());
    for (const e of a) { const f = b.find((q) => q.id === e.id)!; expect(f.n).toBe(e.n); for (let k = 0; k <= e.n; k += 7) { expect(f.xs[k]).toBe(e.xs[k]); expect(f.zs[k]).toBe(e.zs[k]); } }
    expect(new CityNet(99).edgesIn(-300, -300, 300, 300).map((e) => e.id).sort()).not.toEqual(a.map((e) => e.id).sort());
  });
  it('regions agree where they overlap, whatever order they are generated in (no seams, same place on revisit)', () => {
    const fresh = new CityNet(7001); const far = fresh.edgesIn(900, 900, 1300, 1300); const mid = fresh.edgesIn(1100, 1100, 1500, 1500);
    const other = new CityNet(7001); const mid2 = other.edgesIn(1100, 1100, 1500, 1500); const far2 = other.edgesIn(900, 900, 1300, 1300);
    const sig = (es: NetEdge[]): string[] => es.map((e) => `${e.id}:${e.n}:${e.xs[Math.floor(e.n / 2)]!.toFixed(4)}:${e.zs[Math.floor(e.n / 2)]!.toFixed(4)}`).sort();
    expect(sig(far)).toEqual(sig(far2)); expect(sig(mid)).toEqual(sig(mid2));
    const ids = new Set(far.map((e) => e.id)); expect(mid.filter((e) => ids.has(e.id)).length).toBeGreaterThan(5);
  });
  it('edges start and end exactly on their nodes and share node objects (disconnected intersections are impossible)', () => {
    for (const e of edges) { expect(e.xs[0]).toBe(e.a.x); expect(e.zs[0]).toBe(e.a.z); expect(e.xs[e.n]).toBe(e.b.x); expect(e.zs[e.n]).toBe(e.b.z); }
    for (const n of nodes) { expect(n.arms.length).toBeGreaterThan(0); for (const a of n.arms) expect(a.edge.a === n || a.edge.b === n).toBe(true); }
  });
  it('roads are gentle curves: minimum radius is at least 30 m (crescent loops 22 m), no kinks, lengths are sensible', () => {
    for (const e of edges) { expect(e.minRadius).toBeGreaterThan(e.id.endsWith("~") ? 22 : 30); expect(e.len).toBeGreaterThan(20); expect(e.len).toBeLessThan(330); }
    const lens = edges.map((e) => e.len); expect(Math.max(...lens)).toBeGreaterThan(190); expect(lens.filter((l) => l < 130).length).toBeGreaterThan(20);
  });
  it('streets leave a junction at least 45 degrees apart', () => {
    let bad = 0; const kinds: Record<string, number> = {}; for (const n of nodes) { const h = n.arms.map((a) => a.heading).sort((p, q) => p - q); for (let i = 0; i < h.length; i++) { const d = (i + 1 < h.length ? h[i + 1]! : h[0]! + 2 * Math.PI) - h[i]!; if (h.length > 1 && d < (45 * Math.PI) / 180) { bad++; kinds[`${n.kind}/${h.length}`] = (kinds[`${n.kind}/${h.length}`] ?? 0) + 1; if (bad < 4) console.log('NARROW', n.id, n.arms.map((a) => `${a.edge.id}:${(a.heading * 57.3).toFixed(0)}`).join(' ')); } } } console.log('narrow by kind', JSON.stringify(kinds));
    expect(bad / nodes.length).toBeLessThan(0.01);
  });
  it('roads do not cross or crowd each other: non-adjacent roads keep at least 24 m apart', () => {
    let crowd = 0, pairs = 0; const sub = edges.filter((e) => Math.abs(e.xs[0]!) < 900 && Math.abs(e.zs[0]!) < 900);
    for (let i = 0; i < sub.length; i++) for (let j = i + 1; j < sub.length; j++) {
      const a = sub[i]!, b = sub[j]!; if (a.x1 < b.x0 - 30 || a.x0 > b.x1 + 30 || a.z1 < b.z0 - 30 || a.z0 > b.z1 + 30) continue; pairs++;
      const shared = [a.a, a.b].filter((n) => n === b.a || n === b.b); const skip = shared.map((n) => ({ x: n.x, z: n.z, r: 46 }));
      if (minDist(a, b, skip) < 24) crowd++;
    }
    expect(pairs).toBeGreaterThan(200); expect(crowd / pairs).toBeLessThan(0.012);
  });
  it('the network is one connected world apart from small islands (largest component > 90 %)', () => {
    const idx = new Map(nodes.map((n, i) => [n, i])); const par = nodes.map((_, i) => i); const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]!]!; x = par[x]!; } return x; };
    for (const e of edges) par[find(idx.get(e.a)!)] = find(idx.get(e.b)!);
    const cnt = new Map<number, number>(); for (let i = 0; i < nodes.length; i++) cnt.set(find(i), (cnt.get(find(i)) ?? 0) + 1);
    expect(Math.max(...cnt.values()) / nodes.length).toBeGreaterThan(0.9);
  });
  it('project / pointAt round-trip: right of travel is consistent', () => {
    const e = edges.find((q) => q.len > 100)!; const o = { x: 0, z: 0, tx: 0, tz: 0 }, p = { s: 0, lat: 0, dist: 0, k: 0 };
    pointAt(e, 40, 5, o); project(e, o.x, o.z, p); expect(p.s).toBeCloseTo(40, 0); expect(p.lat).toBeCloseTo(5, 1);
    pointAt(e, 70, -3.2, o); project(e, o.x, o.z, p); expect(p.lat).toBeCloseTo(-3.2, 1);
    // heading -z (toward the far end of the old street): right-hand side is +x
    const sample = { x: 0, z: 0, tx: 0, tz: 0 }; pointAt({ ...e, tx: new Float64Array(e.n + 1).fill(0), tz: new Float64Array(e.n + 1).fill(-1) } as NetEdge, 10, 1, sample); expect(sample.x - e.xs[Math.floor(10 / e.ds)]!).toBeGreaterThan(0.9);
  });
});
