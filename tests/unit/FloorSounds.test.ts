import { describe, expect, it } from 'vitest';
import { SFX_BANKS } from '../../src/audio/sfx.data';
import { mainBank, planStep, FOOTSTEPS, type Gait } from '../../src/audio/body/Footsteps';
import { mulberry32 } from '../../src/audio/rng';
import { GLASS, shardGeometry } from '../../src/gameplay/BrokenGlass';
import { FLOOR_OF } from '../../src/world/interiors/shell';
import { StreetGrade, GRATE, type GroundSample } from '../../src/world/Grading';
import { Terrain } from '../../src/world/Terrain';

const GAITS: Gait[] = ['sneak', 'walk', 'run', 'sprint'];

describe('carpet, broken glass and iron (stage 5g)', () => {
  it('the three new banks exist with enough takes not to repeat', () => {
    for (const b of ['step_carpet', 'glass_crunch', 'metal_clank']) expect(SFX_BANKS[b]?.clips.length ?? 0, b).toBeGreaterThanOrEqual(20);
  });
  it('bedrooms are carpeted, kitchens and bathrooms tiled', () => {
    expect(FLOOR_OF.bedroom).toBe('carpet'); expect(FLOOR_OF.kitchen).toBe('tile'); expect(FLOOR_OF.bath).toBe('tile');
  });
  it('a step on carpet is the carpet take, low-passed and quieter than the same step on boards', () => {
    for (const g of GAITS) expect(mainBank('carpet', g)).toBe('step_carpet');
    const r = () => 0.5, c = planStep('carpet', 'walk', 1.55, 0, false, r)[0]!, w = planStep('wood', 'walk', 1.55, 0, false, r)[0]!;
    expect(c.lowpass).toBe(FOOTSTEPS.carpet.lowpass); expect(c.gain).toBeLessThan(w.gain);
  });
  it('broken glass crunches over whatever floor it lies on, every step, louder at a run', () => {
    const r = mulberry32(3);
    for (const s of ['carpet', 'wood', 'tile'] as const) for (const g of GAITS) {
      const L = planStep(s, g, g === 'walk' ? 1.55 : 3, 0, false, r, true, true);
      expect(L.some((l) => l.bank === 'glass_crunch'), `${s} ${g}`).toBe(true); expect(L[0]!.bank).toBe(mainBank(s, g));
    }
    expect(planStep('wood', 'walk', 1.55, 0, false, r).some((l) => l.bank === 'glass_crunch')).toBe(false);
    const gain = (g: Gait) => planStep('wood', g, 3, 0, false, () => 0.5, true, true).find((l) => l.bank === 'glass_crunch')!.gain;
    expect(gain('run')).toBeGreaterThan(gain('walk')); expect(gain('walk')).toBeGreaterThan(gain('sneak'));
  });
  it('an iron grate always rings, and now and then a loose one clanks', () => {
    const r = mulberry32(9); let loose = 0;
    for (let k = 0; k < 200; k++) { const L = planStep('metal', 'walk', 1.55, 0, false, r); const n = L.filter((l) => l.bank === 'metal_clank').length; expect(n).toBeGreaterThanOrEqual(1); if (n > 1) loose++; }
    expect(loose).toBeGreaterThan(30); expect(loose).toBeLessThan(100);
  });
  it('the storm-inlet grates on the road read as metal, the road beside them as asphalt', () => {
    const G = new StreetGrade(new Terrain({ ox: -1600, oz: -1600 }));
    G.setLots([{ side: 1, zNear: 30, zFar: 11.5, zPlateau: 20.75, halfPlateau: 8.5, zDoor: 22.75, zDrive: 16.25, stoop: 1.9, footD: 8.5, key: 1 }]);
    expect(G.inlets.length).toBeGreaterThan(0);
    const zi = G.inlets[0]!, s: GroundSample = { y: 0, surface: 'grass' }, x = (GRATE.x0 + GRATE.x1) / 2;
    expect(G.onGrate(zi)).toBe(true); expect(G.onGrate(zi + 2)).toBe(false);
    G.surfaceAt(x, zi, s); expect(s.surface).toBe('metal');
    G.surfaceAt(x, zi + 2, s); expect(s.surface).toBe('asphalt');
    G.surfaceAt(0, zi, s); expect(s.surface).toBe('asphalt');
  });
  it('a patch of glass is thin slivers just above the carpet, inside its radius', () => {
    const g = shardGeometry(5), p = g.getAttribute('position')!;
    expect(p.count).toBe(GLASS.shards * 3);
    for (let i = 0; i < p.count; i++) { expect(p.getY(i)).toBeGreaterThan(0.008); expect(p.getY(i)).toBeLessThan(0.02); expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(GLASS.r + GLASS.large[1]); }
  });
});
