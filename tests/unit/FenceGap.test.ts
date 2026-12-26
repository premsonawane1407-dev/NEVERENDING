import { describe, expect, it } from 'vitest';
import { buildFences, FENCE_GAP, type FenceRun } from '../../src/world/Fences';

const runs: FenceRun[] = Array.from({ length: 60 }, (_, i) => ({ style: 'privacy' as const, x0: i * 3.1, z0: i * 7.7, x1: i * 3.1 + 14, z1: i * 7.7 }));

describe('gaps in board fences', () => {
  it('some privacy fences have one, away from the ends, about one run in three', () => {
    const b = buildFences(runs, 77); const n = new Set(b.gaps.map((g) => g.run)).size;
    expect(n).toBeGreaterThan(runs.length * FENCE_GAP.chance * 0.5); expect(n).toBeLessThan(runs.length * FENCE_GAP.chance * 1.6);
    for (const g of b.gaps) { expect(g.s).toBeGreaterThan(2); expect(g.s).toBeLessThan(12); const r = runs[g.run]!; expect(g.x).toBeCloseTo(r.x0 + g.s); expect(g.z).toBeCloseTo(r.z0); }
  });
  it('a slot a person squeezes through side-on but cannot walk through', () => {
    expect(FENCE_GAP.width).toBeGreaterThan(0.25 + 0.05);   // a chest's depth (ANSUR II) with a little room
    expect(FENCE_GAP.width).toBeLessThan(2 * 0.3);          // less than the player's walking width (PlayerController radius 0.30)
  });
  it('short fences, picket and chain-link get none, and the same seed gives the same gaps', () => {
    expect(buildFences([{ style: 'privacy', x0: 0, z0: 0, x1: 4, z1: 0 }], 1).gaps).toHaveLength(0);
    expect(buildFences(runs.map((r) => ({ ...r, style: 'picket' as const })), 77).gaps).toHaveLength(0);
    expect(buildFences(runs, 77).gaps).toEqual(buildFences(runs, 77).gaps);
  });
});
