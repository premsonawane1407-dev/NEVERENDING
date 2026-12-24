import { describe, expect, it } from 'vitest';
import { ENV_PRESETS, ENV_PRESET_NAMES } from '../../src/atmosphere/Presets';

const lum = (c: [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('times of day (atmosphere presets)', () => {
  it('every preset is listed and carries the new lighting levels', () => {
    expect([...ENV_PRESET_NAMES].sort()).toEqual(['blackout', 'day', 'dusk', 'night']);
    for (const n of ENV_PRESET_NAMES) {
      const p = ENV_PRESETS[n]; expect(p.name).toBe(n);
      for (const v of [p.lampLevel, p.windowGlow, p.charAmbient, p.flashScatter, p.saturation, p.contrast, p.maxEv]) expect(Number.isFinite(v)).toBe(true);
      expect(p.lampLevel).toBeGreaterThanOrEqual(0); expect(p.lampLevel).toBeLessThanOrEqual(1); expect(p.lampsOn).toBe(p.lampLevel > 0 || n === 'dusk' || n === 'night' ? p.lampsOn : false);
    }
  });
  it('dusk is untouched: it is the owner-approved look', () => {
    const d = ENV_PRESETS.dusk; expect(d.fogColor).toEqual([0.33, 0.37, 0.44]); expect(d.keyIntensity).toBe(1); expect(d.envIntensity).toBe(0.42);
    expect(d.lampLevel).toBe(1); expect(d.windowGlow).toBe(1); expect(d.exposureEv).toBe(0); expect(d.maxEv).toBe(3); expect(d.charAmbient).toBe(1); expect(d.flashScatter).toBe(1); expect(d.saturation).toBe(1); expect(d.contrast).toBe(1); expect(d.shaft).toBe(0); expect(d.torchAngle).toBe(0.36);
  });
  it('night is much darker than dusk and blackout darker than night, in the fog, the sky, the key light and the ambient', () => {
    const { dusk, night, blackout } = ENV_PRESETS;
    expect(lum(night.fogColor)).toBeLessThan(lum(dusk.fogColor) * 0.2); expect(lum(blackout.fogColor)).toBeLessThan(lum(night.fogColor) * 0.3);
    expect(lum(night.zenith)).toBeLessThan(lum(dusk.zenith) * 0.2); expect(lum(blackout.zenith)).toBeLessThan(lum(night.zenith));
    expect(night.keyIntensity).toBeLessThan(dusk.keyIntensity); expect(blackout.keyIntensity).toBeLessThan(night.keyIntensity * 0.2);
    expect(night.envIntensity).toBeLessThan(dusk.envIntensity * 0.3); expect(blackout.envIntensity).toBeLessThan(night.envIntensity * 0.3);
  });
  it('the auto exposure is not allowed to lift the dark picture to dusk brightness (the Resident Evil rule)', () => {
    const { dusk, night, blackout } = ENV_PRESETS; expect(night.maxEv).toBeLessThan(dusk.maxEv / 2); expect(blackout.maxEv).toBeLessThan(dusk.maxEv / 2);
    expect(night.maxEv).toBeLessThanOrEqual(1.2); expect(blackout.maxEv).toBeLessThanOrEqual(1.2);
  });
  it('no light means no light: the blackout has no street lights, windows, porch lanterns, moon disc or glow', () => {
    const b = ENV_PRESETS.blackout; expect(b.lampsOn).toBe(false); expect(b.lampLevel).toBe(0); expect(b.windowGlow).toBe(0); expect(b.sunDisc).toBe(0); expect(b.glowColor).toEqual([0, 0, 0]); expect(b.charAmbient).toBeLessThan(0.1);
  });
  it('night keeps a few warm lights and a moon, and her cool ambient is mostly gone', () => {
    const n = ENV_PRESETS.night; expect(n.lampLevel).toBeGreaterThan(0.2); expect(n.lampLevel).toBeLessThan(1); expect(n.windowGlow).toBeGreaterThan(0.4); expect(n.sunDisc).toBeGreaterThan(0); expect(n.charAmbient).toBeLessThan(0.5);
    expect(n.keyColor[2]).toBeGreaterThan(n.keyColor[0]);                                   // the moon is cold
  });
  it('the grade never boosts contrast at night (it pivots at 0.18 in linear light and would zero the whole dark picture) and desaturates', () => {
    for (const n of ['night', 'blackout'] as const) { expect(ENV_PRESETS[n].contrast).toBeLessThanOrEqual(1); expect(ENV_PRESETS[n].saturation).toBeLessThan(0.8); }
  });
  it('the blackout opens the torch cone (a wider pool to see by); dusk and night keep the approved beam', () => { expect(ENV_PRESETS.blackout.torchAngle).toBeGreaterThan(0.5); expect(ENV_PRESETS.blackout.torchAngle).toBeLessThan(0.9); expect(ENV_PRESETS.night.torchAngle).toBe(0.36); expect(ENV_PRESETS.day.torchAngle).toBe(0.36); });
  it('the wider blackout beam is turned down, so it does not burn out the ground at your feet; the approved beam keeps its strength', () => {
    for (const k of ['dusk', 'day', 'night'] as const) expect(ENV_PRESETS[k].torchPower).toBe(150);
    expect(ENV_PRESETS.blackout.torchPower).toBeGreaterThan(40); expect(ENV_PRESETS.blackout.torchPower).toBeLessThan(90);
  });
  it('the flashlight beam haze is cut in the dark (it read as a flat disc)', () => { expect(ENV_PRESETS.night.flashScatter).toBeLessThan(0.5); expect(ENV_PRESETS.blackout.flashScatter).toBeLessThan(ENV_PRESETS.night.flashScatter + 1e-9); });
});
