import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { darkGlass, gradeMaterial, isPlainGlass } from '../../src/city/GlbGrade';
import { GLB_HOUSES, prepareGlbHouse, type GlbHouseSpec } from '../../src/city/GlbHouses';

/** A hollow brick box (four walls, no floor), the front wall split into a 6 x 8 grid so a doorway can be cut out of it. */
function shell(): Group {
  const g = new Group(); const brick = new MeshStandardMaterial({ color: 0x884433 });
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number, sx = 1, sy = 1): void => { const m = new Mesh(new BoxGeometry(w, h, d, sx, sy, 1), brick); m.position.set(x, y, z); g.add(m); };
  wall(10, 4, 0.3, 0, 2, 3, 10, 8); wall(10, 4, 0.3, 0, 2, -3); wall(0.3, 4, 6, -5, 2, 0); wall(0.3, 4, 6, 5, 2, 0);
  g.position.set(20, 1, -7);   // the model sits far from its own origin, standing on y = 1
  return g;
}
const SPEC: GlbHouseSpec = { name: 't', scale: 1, doorX: 0, lights: [], weight: { established: 0, quiet: 0, neglected: 0 }, shell: [-5, 5, -3, 3], floorAtMin: true, holes: [[-0.5, 0.5, 0, 2.2, 2, 4]], slabs: [[3.8, 3.9]] };

describe('prepareGlbHouse', () => {
  it('centres the shell on the origin, puts the floor at y = 0 and reports the shell as the footprint', () => {
    const h = prepareGlbHouse(shell(), SPEC); expect(h.w).toBeCloseTo(10, 6); expect(h.d).toBeCloseTo(6, 6);
    let lo = Infinity, hi = -Infinity, xlo = Infinity, xhi = -Infinity; for (const l of h.layers) { l.geo.computeBoundingBox(); const b = l.geo.boundingBox!; if (l.mat.userData['shared'] !== true) throw new Error('layer not shared'); lo = Math.min(lo, b.min.y); hi = Math.max(hi, b.max.y); xlo = Math.min(xlo, b.min.x); xhi = Math.max(xhi, b.max.x); }
    expect(lo).toBeCloseTo(0, 5); expect(hi).toBeGreaterThan(3.8); expect(xlo).toBeCloseTo(-5.15, 1); expect(xhi).toBeCloseTo(5.15, 1);
  });

  it('removes the triangles inside a doorway hole and nothing else', () => {
    const full = prepareGlbHouse(shell(), { ...SPEC, holes: [], slabs: [] }), cut = prepareGlbHouse(shell(), { ...SPEC, slabs: [] });
    expect(cut.triangles).toBeLessThan(full.triangles); expect(full.triangles - cut.triangles).toBeLessThan(40);   // a 1 m x 2.2 m opening out of a 10 m x 4 m wall
    const g = cut.layers[0]!.geo.getAttribute('position'); for (let i = 0; i < g.count; i += 3) {
      const cx = (g.getX(i) + g.getX(i + 1) + g.getX(i + 2)) / 3, cy = (g.getY(i) + g.getY(i + 1) + g.getY(i + 2)) / 3, cz = (g.getZ(i) + g.getZ(i + 1) + g.getZ(i + 2)) / 3;
      expect(cx >= -0.5 && cx <= 0.5 && cy >= 0 && cy <= 2.2 && cz >= 2 && cz <= 4).toBe(false);
    }
  });

  it('adds one shared slab layer (ceiling / roof) with its own material', () => {
    const a = prepareGlbHouse(shell(), { ...SPEC, slabs: [] }), b = prepareGlbHouse(shell(), SPEC);
    expect(b.layers.length).toBe(a.layers.length + 1); expect(b.triangles - a.triangles).toBe(12);   // one box: 12 triangles
  });

  it('turns plain see-through glass into the dark window and leaves textured glass alone', () => {
    const glassy = new MeshStandardMaterial({ transparent: true, opacity: 0.4 }); const m = new Group(); m.add(new Mesh(new BoxGeometry(2, 2, 0.1), glassy));
    const h = prepareGlbHouse(m, { ...SPEC, shell: undefined, holes: [], slabs: [] }); expect(h.layers.length).toBe(1); expect(h.layers[0]!.mat).toBe(darkGlass());
    expect(isPlainGlass(glassy)).toBe(true); expect(isPlainGlass(new MeshStandardMaterial({ color: 0xffffff }))).toBe(false);
  });
});

describe('downloaded-model buildings', () => {
  const total = (z: 'established' | 'quiet' | 'neglected'): number => GLB_HOUSES.reduce((s, h) => s + h.weight[z], 0);
  it('never crowd out the procedural houses', () => { for (const z of ['established', 'quiet', 'neglected'] as const) { expect(total(z)).toBeLessThan(0.5); for (const h of GLB_HOUSES) expect(h.weight[z]).toBeGreaterThanOrEqual(0); } });
  it('have a door position and a model name each, with no duplicates', () => { const names = GLB_HOUSES.map((h) => h.name); expect(new Set(names).size).toBe(names.length); for (const h of GLB_HOUSES) expect(Number.isFinite(h.doorX)).toBe(true); });

  // any building that carries wall colliders must keep its doorway open and its props on open floor (none ships right now: the machinery stays for the next CC-licensed enterable building)
  it('enterable specs: walls block, the doorway is open, the props are in the open floor', () => {
    for (const b of GLB_HOUSES.filter((h) => h.colliders)) {
      const inside = (x: number, z: number): boolean => b.colliders!.some(([cx, cz, hx, hz]) => Math.abs(x - cx) <= hx && Math.abs(z - cz) <= hz);
      const [x0, x1, z0, z1] = b.shell!; const frontZ = (z1 - z0) / 2, door = b.holes![0]!;
      for (const x of [door[0] + 0.1, (door[0] + door[1]) / 2, door[1] - 0.1]) for (const z of [frontZ - 0.15, frontZ]) expect(inside(x, z)).toBe(false);
      for (const p of b.props ?? []) { expect(inside(p.x, p.z)).toBe(false); expect(Math.abs(p.x)).toBeLessThan((x1 - x0) / 2); expect(Math.abs(p.z)).toBeLessThan((z1 - z0) / 2); }
    }
  });
});

describe('gradeMaterial', () => {
  const compile = (m: MeshStandardMaterial): string => {
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>\n#include <alphatest_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <opaque_fragment>' };
    (m.onBeforeCompile as unknown as (s: typeof shader, r: unknown) => void)(shader, null); return shader.fragmentShader;
  };
  it('adds the grade, the roughness floor and the metalness ceiling once, and keeps the existing patch', () => {
    const m = new MeshStandardMaterial({ metalness: 1, roughness: 0.1 }); const before = m.customProgramCacheKey();
    gradeMaterial(m, { sat: 0.5, gain: 0.7, metal: 0.1, rough: 0.7 }); gradeMaterial(m, { sat: 0.1 });   // second call is a no-op
    const f = compile(m); expect(f).toContain('mix(vec3(lg), diffuseColor.rgb, 0.500)'); expect(f).toContain('roughnessFactor = max(roughnessFactor, 0.700)'); expect(f).toContain('metalnessFactor = min(metalnessFactor, 0.100)');
    expect(f.match(/mix\(vec3\(lg\)/g)!.length).toBe(1); expect(m.customProgramCacheKey()).not.toBe(before); expect(m.envMapIntensity).toBeLessThanOrEqual(0.6);
  });
});
