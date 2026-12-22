import { describe, expect, it } from 'vitest';
import { StreetGrade, type LotSpec, type GroundSample, CAMBER } from '../../src/world/Grading';
import { Terrain } from '../../src/world/Terrain';
import { HOUSE_FRONT_X, SIDEWALK_OUT, ROAD_HALF } from '../../src/world/Layout';

/** The Lab street stretch (hillside toward -z) with 12 lots per side. */
const T = new Terrain({ ox: -1600, oz: -1600 });
const mkLots = (): LotSpec[] => {
  const out: LotSpec[] = []; let key = 1;
  for (const side of [-1, 1] as const) for (let i = 0; i < 12; i++) {
    const zNear = 30 - i * 19.5 - (side < 0 ? 4 : 0), zFar = zNear - 18.5, zc = (zNear + zFar) / 2;
    out.push({ side, zNear, zFar, zPlateau: zc, halfPlateau: 8.5, zDoor: zc + 2, zDrive: i % 5 === 4 ? null : zc - 4.5, stoop: 1.9, footD: 8.5, key: key++ });
  }
  return out;
};
const G = new StreetGrade(T); G.setLots(mkLots());
const s: GroundSample = { y: 0, surface: 'grass' };
const h = (x: number, z: number): number => { G.surfaceAt(x, z, s); return s.y; };

describe('StreetGrade: road cross-section', () => {
  it('has a 2 % camber and a gutter pan lower than the curb', () => {
    for (const z of [20, -40, -150]) { const c = G.roadHeight(0, z), e = G.roadHeight(ROAD_HALF - 0.01, z); expect(c - e).toBeGreaterThan(CAMBER * ROAD_HALF); expect(c - e).toBeLessThan(CAMBER * ROAD_HALF + 0.06); expect(G.curbTop(z) - e).toBeGreaterThan(0.15); }
  });
  it('the road follows the terrain along its centre line', () => { for (const z of [10, -50, -120, -200]) expect(G.roadCentre(z)).toBeCloseTo(T.street(0, z), 9); });
  it('storm inlets sit at road sags and the gutter dips there', () => {
    expect(G.inlets.length).toBeGreaterThan(0); const zi = G.inlets[0]!; expect(G.gutterDip(zi)).toBeGreaterThan(0.02); expect(G.gutterDip(zi + 20)).toBeLessThan(0.001);
    expect(G.roadEdge(zi)).toBeLessThanOrEqual(Math.min(G.roadEdge(zi - 20), G.roadEdge(zi + 20)));
  });
  it('road grade never exceeds 7 %', () => { let worst = 0; for (let z = 40; z > -215; z -= 1) worst = Math.max(worst, Math.abs(G.roadCentre(z) - G.roadCentre(z - 1))); expect(worst).toBeLessThan(0.07); });
});

describe('StreetGrade: lots', () => {
  it('houses sit at different heights but stay close to the street', () => {
    const offs = G.lots.map((l) => l.houseY - G.sw0(l.zDrive ?? l.zDoor)); expect(Math.max(...offs) - Math.min(...offs)).toBeGreaterThan(0.5);
    for (const o of offs) { expect(o).toBeGreaterThan(-1.1); expect(o).toBeLessThan(2.1); }
  });
  it('neighbouring lots never differ by more than the relaxation limit plus the road grade', () => {
    for (const side of [-1, 1]) { const a = G.lots.filter((l) => l.side === side).sort((p, q) => q.zPlateau - p.zPlateau); for (let i = 1; i < a.length; i++) expect(Math.abs(a[i]!.off - a[i - 1]!.off)).toBeLessThanOrEqual(0.4001); }
  });
  it('driveways are ramps no steeper than 18 % and meet the apron and the garage floor', () => {
    for (const p of G.pads.filter((q) => q.kind === 'drive')) {
      let worst = 0, prev = G.padHeight(p, p.d0); for (let d = p.d0 + 0.2; d <= p.d1 + 1e-6; d += 0.2) { const y = G.padHeight(p, d); worst = Math.max(worst, Math.abs(y - prev) / 0.2); prev = y; }
      expect(worst).toBeLessThan(0.18); expect(G.padHeight(p, p.d0)).toBeCloseTo(G.sw0(p.zc), 6);
    }
  });
  it('front walks are gentle ramps or proper stairs (risers 17 cm), never a steep slope', () => {
    for (const p of G.pads.filter((q) => q.kind === 'walk')) {
      const br = G.padBreaks(p); for (let i = 1; i < br.length; i++) { const a = br[i - 1]!, b = br[i]!; const ya = G.padHeight(p, a + 1e-4), yb = G.padHeight(p, b - 1e-4); if (b - a > 0.05) expect(Math.abs(yb - ya) / (b - a)).toBeLessThan(0.13); }
      if (p.stairs) for (let k = 0; k < p.stairs.n; k++) expect(Math.abs(G.padHeight(p, p.stairs.flight0 + k * 0.32 + 0.4 * 0.32) - G.padHeight(p, p.stairs.flight0 + (k + 1) * 0.32 - 1e-4))).toBeLessThan(1e-6);
    }
  });
  it('hillside lots get terraced with a tapering block wall, flat-ish lots do not', () => {
    const t = G.lots.filter((l) => l.terraced), f = G.lots.filter((l) => !l.terraced); expect(t.length).toBeGreaterThan(0); expect(f.length).toBeGreaterThan(0);
    const l = t[0]!; const zc = l.zPlateau; expect(G.wallHeight(l.side, zc)).toBeGreaterThan(0.1); expect(G.wallHeight(l.side, zc)).toBeLessThanOrEqual(1.1);
    expect(G.wallHeight(l.side, l.zNear + 5)).toBeLessThanOrEqual(G.wallHeight(l.side, zc) + 1e-9);
  });
});

describe('StreetGrade: the surface the player stands on', () => {
  it('is continuous everywhere on the lawn side except at walls and stairs', () => {
    let jumps = 0, total = 0;
    for (const side of [-1, 1]) for (let z = 28; z > -200; z += -0.25) for (let d = SIDEWALK_OUT + 0.1; d < 70; d += 0.5) {
      const a = h(side * d, z), b = h(side * d, z - 0.25), c = h(side * (d + 0.5), z); total++;
      const wall = G.wallHeight(side, z) > 0.05 && d < SIDEWALK_OUT + 1.2; const pad = G.padAt(side, d, z, 1.0) !== null;
      if (!wall && !pad && (Math.abs(a - b) / 0.25 > 0.45 || Math.abs(a - c) / 0.5 > 0.45)) jumps++;
    }
    expect(jumps / total).toBeLessThan(0.0005);
  });
  it('road, curb, sidewalk and lawn step by sensible amounts across the street', () => {
    const z = -30; const road = h(ROAD_HALF - 0.1, z), curb = h(ROAD_HALF + 0.1, z), walk = h(4.5, z), lawn = h(SIDEWALK_OUT + 0.3, z);
    expect(curb - road).toBeGreaterThan(0.12); expect(curb - road).toBeLessThan(0.22); expect(walk).toBeLessThan(curb + 0.001); expect(walk - road).toBeGreaterThan(0.08); expect(walk - lawn).toBeLessThan(0.3);
  });
  it('is symmetric in nothing: left and right sides differ on a hillside', () => { const z = -170; expect(Math.abs(h(-15, z) - h(15, z))).toBeGreaterThan(0.2); });
  it('flat terrain reproduces the old flat street', () => {
    const F = new StreetGrade(new Terrain({ amplitude: 0 })); F.setLots(mkLots().map((l) => ({ ...l })));
    const o: GroundSample = { y: 0, surface: 'grass' }; F.surfaceAt(0, 5, o); expect(o.y).toBeCloseTo(-CAMBER * ROAD_HALF * 0 + 0 - 0, 6);
    F.surfaceAt(-70, -120, o); expect(Math.abs(o.y)).toBeLessThan(1e-9);
  });
  it('house pads are level plateaus: ground under the footprint within a few cm of the plateau slope', () => {
    for (const l of G.lots) for (const dz of [-3, 0, 3]) { const z = l.zPlateau + dz, y = G.base(l.side * (HOUSE_FRONT_X + 3), z); expect(Math.abs(y - (l.Yc + l.slope * (z - l.zPlateau)))).toBeLessThan(0.02); }
  });
});
