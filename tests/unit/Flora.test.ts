import { BoxGeometry, DataTexture, Group, Mesh, MeshStandardMaterial, RGBAFormat } from 'three';
import { describe, expect, it } from 'vitest';
import { CityWorld } from '../../src/city/CityWorld';
import { prepareFlora, sanitizeName } from '../../src/city/Flora';
import { COLLECTION_TREES, FERNS, GROUND, GROUND_SOLID, PINE, type GroundPiece } from '../../src/city/FloraSpecs';
import { dressEdge, type EdgeDress } from '../../src/city/LotDress';

const tex = (): DataTexture => new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
const named = (name: string, mat: MeshStandardMaterial, w: number, h: number, d: number, x: number, y: number, z: number): Mesh => { const m = new Mesh(new BoxGeometry(w, h, d), mat); m.name = sanitizeName(name); m.position.set(x, y, z); return m; };
const cutOut = (): MeshStandardMaterial => { const m = new MeshStandardMaterial({ map: tex() }); m.transparent = true; return m; };

describe('flora models', () => {
  it("sanitises node names the way three's loader does", () => {
    expect(sanitizeName('Tree EZTree0.Large_branches_0')).toBe('Tree_EZTree0Large_branches_0'); expect(sanitizeName('Pine01_LOD0_M_Bark.003_0')).toBe('Pine01_LOD0_M_Bark003_0'); expect(sanitizeName('Object_8')).toBe('Object_8');
  });
  it('builds a collection tree: ground at y = 0, trunk on the origin, metres, tinted leaf cards, shared buffers', () => {
    const src = COLLECTION_TREES[0]!, g = new Group();
    g.add(named(src.branches[0]!, new MeshStandardMaterial({ map: tex() }), 6, 100, 6, 50, 40, -20), named(src.leaves[0]!, cutOut(), 40, 30, 40, 50, 85, -20)); g.position.set(5, 3, 0); g.updateMatrixWorld(true);
    const f = prepareFlora({ collection: g }); expect(f.trees.length).toBe(1); const t = f.trees[0]!;
    t.bark.computeBoundingBox(); const b = t.bark.boundingBox!; expect(b.min.y).toBeCloseTo(0, 4); expect(b.max.y).toBeCloseTo(10, 4); expect((b.min.x + b.max.x) / 2).toBeCloseTo(0, 3);   // 100 model units -> 10 m
    expect(t.height).toBeCloseTo(10, 4); expect(t.bark.userData['shared']).toBe(true); expect(t.leafMat.alphaTest).toBeGreaterThan(0); expect(t.leafMat.color.r).toBeCloseTo(src.tint[0], 5);
    expect(t.leaves.getAttribute('normal')).toBeTruthy(); expect(prepareFlora({}).trees.length).toBe(0);
  });
  it('builds the pine kit with four detail levels and buries its roots', () => {
    const g = new Group(); g.add(named(PINE.branches[0]!, new MeshStandardMaterial({ map: tex() }), 1, 14.3, 1, 0, 5.8, 0), named(PINE.leaves[0]!, cutOut(), 4, 7, 4, 0, 9.5, 0)); g.updateMatrixWorld(true);
    const k = prepareFlora({ pine: g }).pine!; expect(k).toBeTruthy(); for (const l of [k.near, k.mid, k.far1, k.far2]) expect(l.length).toBe(2);
    expect(k.near[0]!.cast).toBe(true); expect(k.mid[0]!.cast).toBe(false); k.near[0]!.geo.computeBoundingBox(); expect(k.near[0]!.geo.boundingBox!.min.y).toBeCloseTo(-1.35 - PINE.groundY + 0.0, 1);   // base at the model's lowest point, minus the ground offset
    expect(prepareFlora({}).pine).toBeNull();
  });
  it('flattens ground cover with alpha-cut leaves and only takes the named nodes', () => {
    const g = new Group(); const leaf = cutOut();
    for (const n of GROUND.tuft.nodes) g.add(named(n, leaf, 0.6, 0.4, 0.6, 0, 0.2, 0)); g.add(named('Object_15', leaf, 3, 1, 3, 4, 0.5, 4)); g.updateMatrixWorld(true);
    const p = prepareFlora({ grass_tufts: g }).ground.get('tuft')!; expect(p).toBeTruthy(); expect(p.width).toBeLessThan(1); expect(p.layers.length).toBe(1); expect(p.layers[0]!.mat.userData['shared']).toBe(true);
    expect((p.layers[0]!.mat as MeshStandardMaterial).alphaTest).toBeGreaterThan(0); expect(p.layers[0]!.geo.getAttribute('normal').getY(0)).toBe(1);   // 'up' normals
  });
  it('every ground piece names an existing source, ferns are ground pieces, only the willow blocks', () => {
    const sources = new Set(['grass_tufts', 'daisies', 'willow_shrub', 'vegetation_pack']); for (const [k, s] of Object.entries(GROUND)) { expect(sources.has(s.source), k).toBe(true); expect(s.reach).toBeGreaterThan(10); }
    for (const f of FERNS) expect(GROUND[f]).toBeTruthy(); expect(Object.keys(GROUND_SOLID)).toEqual(['willow']);
  });
});

describe('plants in the lots', () => {
  const world = new CityWorld(7001), R = 380;
  const edges = world.ensure(-R, -R, R, R).filter((e) => e.x1 > -R + 60 && e.x0 < R - 60 && e.z1 > -R + 60 && e.z0 < R - 60);
  const dresses: EdgeDress[] = edges.slice(0, 40).map((e) => dressEdge(world, world.ctx(e), 8));
  it('is deterministic', () => { const a = dressEdge(world, world.ctx(edges[5]!), 8); expect(a.pines).toEqual(dresses[5]!.pines); expect(a.ground).toEqual(dresses[5]!.ground); expect(a.scanned).toEqual(dresses[5]!.scanned); });
  it('plants pines, ground cover and the collection trees (scanned indices >= 3) with sane values', () => {
    let pines = 0, ground = 0, coll = 0; const kinds = new Set<GroundPiece>();
    for (const d of dresses) {
      for (const p of d.pines) { pines++; expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true); expect(p.s).toBeGreaterThan(0.6); expect(p.s).toBeLessThan(1.3); }
      for (const g of d.ground) { ground++; kinds.add(g.piece); expect(g.s).toBeGreaterThan(0.3); expect(g.s).toBeLessThan(2.6); }
      for (const s of d.scanned) { expect(s.v).toBeLessThan(8); if (s.v >= 3) coll++; }
      expect(d.colliders.filter((c) => c.kind === 'circle' && c.tag === 'bush').length).toBeGreaterThanOrEqual(d.ground.filter((g) => g.piece === 'willow').length);
    }
    expect(pines).toBeGreaterThan(5); expect(ground).toBeGreaterThan(30); expect(coll).toBeGreaterThan(3); expect(kinds.has('tuft')).toBe(true);
  });
  it('keeps the original three scanned variants when the collection is absent', () => { for (const e of edges.slice(0, 15)) for (const s of dressEdge(world, world.ctx(e), 3).scanned) expect(s.v).toBeLessThan(3); });
  it('keeps pines out of the front yards and off the driveways of the same lot', () => {
    for (const d of dresses) for (const p of d.pines) for (const c of d.cars) expect(Math.hypot(c.x - p.x, c.z - p.z)).toBeGreaterThan(3);
  });
});
