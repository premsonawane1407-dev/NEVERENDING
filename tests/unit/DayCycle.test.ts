import { describe, expect, it } from 'vitest';
import { CYCLE_FADE, CYCLE_HOLD, CYCLE_LOOPS, blendPresets, cycleBlend, cycleLabel, cyclePreset, cycleStart } from '../../src/atmosphere/DayCycle';
import { ENV_PRESETS } from '../../src/atmosphere/Presets';

describe('day / night cycle', () => {
  const L = 480;
  it('has the shape: dusk hold, fade to night, night hold, fade back, and wraps', () => {
    expect(cycleBlend(0, L)).toBe(0); expect(cycleBlend(L * (CYCLE_HOLD - 0.01), L)).toBe(0);
    expect(cycleBlend(L * (CYCLE_HOLD + CYCLE_FADE / 2), L)).toBeCloseTo(0.5, 5);
    expect(cycleBlend(L * (CYCLE_HOLD + CYCLE_FADE), L)).toBe(1); expect(cycleBlend(L * (CYCLE_HOLD + CYCLE_FADE + 0.1), L)).toBe(1);
    expect(cycleBlend(L * (2 * CYCLE_HOLD + CYCLE_FADE + CYCLE_FADE / 2), L)).toBeCloseTo(0.5, 5);
    expect(cycleBlend(L * 0.999, L)).toBeLessThan(0.01); expect(cycleBlend(L + 5, L)).toBe(0); expect(cycleBlend(-5, L)).toBeLessThan(0.01);
  });
  it('is continuous and stays in 0..1 (no jump at any phase boundary)', () => {
    let prev = cycleBlend(0, L), worst = 0;
    for (let t = 0.1; t < 2 * L; t += 0.1) { const k = cycleBlend(t, L); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThanOrEqual(1); worst = Math.max(worst, Math.abs(k - prev)); prev = k; }
    expect(worst).toBeLessThan(0.02);                                   // at 0.1 s steps of an 8-minute loop
  });
  it('starts where the player is: dusk at 0, night at the start of the night hold', () => {
    expect(cycleBlend(cycleStart('dusk', L), L)).toBe(0); expect(cycleBlend(cycleStart('night', L), L)).toBe(1);
    expect(cycleLabel(0, L)).toBe('dusk'); expect(cycleLabel(cycleStart('night', L), L)).toBe('night'); expect(cycleLabel(L * (CYCLE_HOLD + CYCLE_FADE / 2), L)).toMatch(/^dusk to night 50/); expect(cycleLabel(L * 0.9, L)).toMatch(/^night to dusk/);
  });
  it('loop lengths: fast < normal < slow', () => { expect(CYCLE_LOOPS.fast).toBeLessThan(CYCLE_LOOPS.normal); expect(CYCLE_LOOPS.normal).toBeLessThan(CYCLE_LOOPS.slow); });
  it('blendPresets returns the end presets exactly at 0 and 1, and a value between them in the middle', () => {
    const a = ENV_PRESETS.dusk, b = ENV_PRESETS.night;
    expect(blendPresets(a, b, 0)).toBe(a); expect(blendPresets(a, b, 1)).toBe(b);
    const m = blendPresets(a, b, 0.5);
    for (const key of ['keyIntensity', 'envIntensity', 'maxEv', 'lampLevel', 'windowGlow', 'saturation', 'charAmbient', 'flashScatter'] as const) { const lo = Math.min(a[key], b[key]), hi = Math.max(a[key], b[key]); expect(m[key]).toBeGreaterThanOrEqual(lo - 1e-9); expect(m[key]).toBeLessThanOrEqual(hi + 1e-9); expect(m[key]).toBeCloseTo((a[key] + b[key]) / 2, 9); }
    for (let i = 0; i < 3; i++) expect(m.fogColor[i]).toBeCloseTo((a.fogColor[i]! + b.fogColor[i]!) / 2, 9);
    expect(Math.hypot(...m.keyDir)).toBeCloseTo(1, 9); expect(Math.hypot(...m.glowDir)).toBeCloseTo(1, 9); expect(m.lampsOn).toBe(true);
  });
  it('the exposure cap and the brightness fall steadily from dusk to night (the picture darkens, never flickers)', () => {
    let maxEv = 99, fog = 99, key = 99;
    for (let k = 0; k <= 1.0001; k += 0.05) { const p = cyclePreset(Math.min(1, k)); expect(p.maxEv).toBeLessThanOrEqual(maxEv + 1e-9); expect(p.fogColor[1]).toBeLessThanOrEqual(fog + 1e-9); expect(p.keyIntensity).toBeLessThanOrEqual(key + 1e-9); maxEv = p.maxEv; fog = p.fogColor[1]; key = p.keyIntensity; }
  });
  it('the cycle never produces the blackout (a power cut is the player\'s choice)', () => { for (let k = 0; k <= 1; k += 0.1) { const p = cyclePreset(k); expect(p.lampLevel).toBeGreaterThan(0.4); expect(p.windowGlow).toBeGreaterThan(0.4); expect(p.torchAngle).toBe(0.36); } });
});
