import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { CityWorld } from '../../src/city/CityWorld';
import { dressEdge, type EdgeDress } from '../../src/city/LotDress';
import { PACK, PACK_REPLACES, carKindFor, posHash, type PackPiece } from '../../src/city/PackSpecs';
import { flatten, prepareCar, prepareStreetPack } from '../../src/city/StreetPack';

const box = (name: string, mat: MeshStandardMaterial, w: number, h: number, d: number, x: number, y: number, z: number): Mesh => { const m = new Mesh(new BoxGeometry(w, h, d), mat); m.name = name; m.position.set(x, y, z); return m; };

describe('pack specs', () => {
  it('every procedural prop it replaces maps to existing pieces for any hash', () => {
    for (const k of Object.keys(PACK_REPLACES) as Array<keyof typeof PACK_REPLACES>) for (let h = 0; h <= 1; h += 0.05) expect(PACK[PACK_REPLACES[k]!(Math.min(h, 0.999))]).toBeTruthy();
  });
  it('hash is stable and in [0,1)', () => {
    for (let i = 0; i < 200; i++) { const h = posHash(i * 7.3, -i * 3.1); expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(1); expect(posHash(i * 7.3, -i * 3.1)).toBe(h); }
  });
  it('car kinds: wrecks only on neglected driveways, classics only on tidy ones, and both are rare enough', () => {
    let wreck = 0, classic = 0; const N = 1000;
    for (let i = 0; i < N; i++) { const t = (i + 0.5) / N; expect(carKindFor(false, t)).not.toBe('wreck'); expect(carKindFor(true, t)).not.toBe('classic'); if (carKindFor(true, t) === 'wreck') wreck++; if (carKindFor(false, t) === 'classic') classic++; }
    expect(wreck / N).toBeGreaterThan(0.3); expect(wreck / N).toBeLessThan(0.7); expect(classic / N).toBeLessThan(0.12); expect(classic / N).toBeGreaterThan(0.03);
  });
});

describe('flatten', () => {
  it('takes only the named nodes, rests them on y = 0, centres them and merges per material', () => {
    const body = new MeshStandardMaterial(), lid = new MeshStandardMaterial(), other = new MeshStandardMaterial(); const g = new Group();
    g.add(box('A', body, 1, 1, 1, 10, 3.5, 5), box('B', lid, 1, 0.2, 1, 10, 4.1, 5), box('C', other, 2, 2, 2, -4, 1, 0)); g.updateMatrixWorld(true);
    const p = flatten(g, { nodes: ['A', 'B'], yaw: 0, anchor: 'bbox' })!;
    expect(p.layers.length).toBe(2); expect(p.triangles).toBe(24); expect(p.width).toBeCloseTo(1, 5); expect(p.depth).toBeCloseTo(1, 5); expect(p.height).toBeCloseTo(1.2, 5);
    for (const l of p.layers) { l.geo.computeBoundingBox(); const b = l.geo.boundingBox!; expect(b.min.y).toBeGreaterThanOrEqual(-1e-6); expect((b.min.x + b.max.x) / 2).toBeCloseTo(0, 5); expect(l.geo.userData['shared']).toBe(true); }
    expect(flatten(g, { nodes: ['nope'], yaw: 0, anchor: 'bbox' })).toBeNull();
  });
  it("a quarter turn swaps width and depth, and 'origin' keeps the pivot", () => {
    const g = new Group(); g.add(box('P', new MeshStandardMaterial(), 2, 1, 0.5, 3, 0.5, 4)); g.updateMatrixWorld(true);
    const t = flatten(g, { nodes: ['P'], yaw: Math.PI / 2, anchor: 'bbox' })!; expect(t.width).toBeCloseTo(0.5, 5); expect(t.depth).toBeCloseTo(2, 5);
    const o = flatten(g, { nodes: ['P'], yaw: 0, anchor: 'origin' })!; const b = (o.layers[0]!.geo.computeBoundingBox(), o.layers[0]!.geo.boundingBox!); expect(b.min.x).toBeCloseTo(2, 5); expect(b.min.z).toBeCloseTo(3.75, 5);
  });
  it('fits a car to 4.6 m with the long axis along x, whichever way the model was built', () => {
    for (const [w, d] of [[2, 6], [6, 2]] as const) {
      const g = new Group(); g.add(box('body', new MeshStandardMaterial(), w, 1.5, d, 7, 0.75, -3)); g.updateMatrixWorld(true);
      const c = prepareCar(g)!; expect(c.width).toBeCloseTo(4.6, 4); expect(c.depth).toBeCloseTo((4.6 * 2) / 6, 4); expect(c.height).toBeCloseTo((4.6 * 1.5) / 6, 4);
    }
  });
  it('prepareStreetPack leaves out pieces whose model did not load', () => {
    expect(prepareStreetPack({}).pieces.size).toBe(0);
    const g = new Group(); g.add(box('Object_108', new MeshStandardMaterial(), 0.4, 0.9, 0.4, 3, 0.45, -2)); g.updateMatrixWorld(true);
    const pk = prepareStreetPack({ street_props: g }); expect([...pk.pieces.keys()]).toEqual(['hydrant']); expect(pk.pieces.get('hydrant')!.height).toBeCloseTo(0.9, 5);
  });
});

describe('prop pack in the lots', () => {
  const world = new CityWorld(7001); const R = 380;
  const edges = world.ensure(-R, -R, R, R).filter((e) => e.x1 > -R + 60 && e.x0 < R - 60 && e.z1 > -R + 60 && e.z0 < R - 60);
  const dresses: EdgeDress[] = edges.slice(0, 40).map((e) => dressEdge(world, world.ctx(e), 3));

  it('is deterministic: the same street always dresses the same way', () => {
    const again = dressEdge(world, world.ctx(edges[3]!), 3), first = dresses[3]!;
    expect(again.pack).toEqual(first.pack); expect(again.cars).toEqual(first.cars);
  });
  it('places pieces of known kinds with finite positions, each solid piece with a collider', () => {
    const counts: Partial<Record<PackPiece, number>> = {}; let cars = 0, kinds = 0;
    for (const d of dresses) {
      for (const p of d.pack) { expect(PACK[p.piece]).toBeTruthy(); expect(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.ry)).toBe(true); counts[p.piece] = (counts[p.piece] ?? 0) + 1; }
      const solid = d.pack.filter((p) => PACK[p.piece].solid).length; const withCol = d.colliders.filter((c) => c.kind === 'circle' || c.kind === 'box').length; expect(withCol).toBeGreaterThanOrEqual(solid);
      for (const c of d.cars) { cars++; if (c.kind !== 'plain') kinds++; expect(['plain', 'wreck', 'classic']).toContain(c.kind); if (c.abandoned) expect(c.kind).not.toBe('classic'); else expect(c.kind).not.toBe('wreck'); }
    }
    expect((counts.bag ?? 0) + (counts.box ?? 0)).toBeGreaterThan(0); expect(cars).toBeGreaterThan(10); expect(kinds).toBeLessThan(cars);
  });
  it('keeps the dumpsters and benches out of the driveways', () => {
    for (const d of dresses) for (const p of d.pack) if (p.piece === 'dumpster' || p.piece === 'bench') for (const c of d.cars) expect(Math.hypot(c.x - p.x, c.z - p.z)).toBeGreaterThan(2.5);
  });
});
