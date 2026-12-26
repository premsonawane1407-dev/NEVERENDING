import { describe, expect, it } from 'vitest';
import { RAIN, RAIN_BANKS, gutterFlow, rainLevels } from '../../src/audio/town/RainSound';
import { FOOTSTEPS, planStep } from '../../src/audio/body/Footsteps';
import { SFX_BANKS } from '../../src/audio/sfx.data';

const dB = (v: number): number => 20 * Math.log10(Math.max(1e-9, v));
const total = (L: Record<string, number>, keys: string[]): number => Math.sqrt(keys.reduce((s, k) => s + (L[k] ?? 0) ** 2, 0));
const STREET = ['rain_light', 'rain_mid', 'rain_heavy'];

describe('the rain', () => {
  it('every bank it plays exists', () => { for (const b of [...RAIN_BANKS, 'step_wet']) expect(SFX_BANKS[b], b).toBeDefined(); });
  it('no rain, no sound', () => { const L = rainLevels(0, 0, 0, Infinity); for (const v of Object.values(L)) expect(v).toBe(0); });
  it('a drizzle is the light bed alone; a downpour is mostly the heavy one', () => {
    const d = rainLevels(0.22, 0, 0, Infinity), h = rainLevels(1, 0, 0, Infinity);
    expect(d.rain_light).toBeGreaterThan(0); expect(d.rain_mid).toBe(0); expect(d.rain_heavy).toBe(0);
    expect(h.rain_heavy).toBeGreaterThan(h.rain_mid); expect(h.rain_heavy).toBeGreaterThan(h.rain_light);
  });
  it('the street grows steadily louder as the rain builds, never dipping', () => {
    let last = -Infinity; for (let r = 0.05; r <= 1.0001; r += 0.05) { const v = dB(total(rainLevels(r, 0, 0, Infinity), STREET)); expect(v).toBeGreaterThanOrEqual(last - 0.3); last = v; }
    expect(dB(total(rainLevels(1, 0, 0, Infinity), STREET)) - dB(total(rainLevels(0.22, 0, 0, Infinity), STREET))).toBeGreaterThan(5);
  });
  it('indoors the roof is heard, outdoors not; heavy rain drums on it', () => {
    expect(rainLevels(1, 0, 0, Infinity).rain_roof).toBe(0); expect(rainLevels(1, 1, 0, Infinity).rain_roof).toBeGreaterThan(0);
    expect(rainLevels(0.22, 1, 0, Infinity).rain_roof).toBe(0); expect(rainLevels(0.22, 1, 0, Infinity).rain_roof_soft).toBeGreaterThan(0);
  });
  it('the pane is heard only indoors near a window, louder closer', () => {
    expect(rainLevels(1, 1, 0, Infinity).rain_glass).toBe(0); expect(rainLevels(1, 0, 0, 1).rain_glass).toBe(0);
    expect(rainLevels(1, 1, 0, 0.8).rain_glass).toBeGreaterThan(rainLevels(1, 1, 0, 2.4).rain_glass);
  });
  it('the gutter fills in tens of seconds and drains more slowly', () => {
    let f = 0; for (let t = 0; t < RAIN.downspout.fill; t += 0.1) f = gutterFlow(f, 1, 0.1); expect(f).toBeGreaterThan(0.55); expect(f).toBeLessThan(0.75);
    let g = 1; for (let t = 0; t < RAIN.downspout.fill; t += 0.1) g = gutterFlow(g, 0, 0.1); expect(g).toBeGreaterThan(0.65);
  });
  it('a wet road splashes under the sole; a dry one, an indoor floor or grass does not', () => {
    const has = (L: ReturnType<typeof planStep>): boolean => L.some((l) => l.bank === 'step_wet'), r = () => 0.5;
    expect(has(planStep('asphalt', 'walk', 1.55, 0, false, r, false, false, 0.9))).toBe(true);
    expect(has(planStep('asphalt', 'walk', 1.55, 0, false, r, false, false, FOOTSTEPS.wet.from))).toBe(false);
    expect(has(planStep('wood', 'walk', 1.55, 0, false, r, true, false, 1))).toBe(false);
    expect(has(planStep('grass', 'walk', 1.55, 0, false, r, false, false, 1))).toBe(false);
    const g = (gait: 'walk' | 'run') => planStep('asphalt', gait, gait === 'walk' ? 1.55 : 3, 0, false, r, false, false, 1).find((l) => l.bank === 'step_wet')!.gain;
    expect(g('run')).toBeGreaterThan(g('walk'));
  });
});
