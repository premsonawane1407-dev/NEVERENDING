import { describe, expect, it } from 'vitest';
import { GRAPHICS_PRESETS, SETTINGS_KEY, applyGraphicsPreset, defaultSettings, loadSettings, saveSettings, validateSettings, type KeyValueStorage } from '../../src/core/Settings';

const memStorage = (init: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};

describe('Settings', () => {
  it('defaults: Documentary camera, timestamp OFF, reduced-flashing off, high preset', () => {
    const d = defaultSettings();
    expect(d.camera.preset).toBe('documentary');
    expect(d.camera.timestampOverlay).toBe(false);
    expect(d.accessibility.reducedFlashing).toBe(false);
    expect(d.graphics.preset).toBe('high');
  });

  it('validate clamps numbers into range and rejects unknown enum values field by field', () => {
    const s = validateSettings({ graphics: { renderScale: 5, creatureLodDistance: -3, shadowQuality: 'ultra', postProcessIntensity: 250, textureQuality: 'low' }, camera: { intensity: -10, preset: 'bodycam' } });
    expect(s.graphics.renderScale).toBe(1);
    expect(s.graphics.creatureLodDistance).toBe(0.5);
    expect(s.graphics.shadowQuality).toBe(defaultSettings().graphics.shadowQuality); // invalid -> default
    expect(s.graphics.postProcessIntensity).toBe(100);
    expect(s.graphics.textureQuality).toBe('low'); // valid value kept
    expect(s.camera.intensity).toBe(0);
    expect(s.camera.preset).toBe('bodycam');
  });

  it('validate tolerates garbage of any shape and always returns a complete object', () => {
    for (const junk of [null, undefined, 7, 'x', [], { graphics: 5 }, { camera: null }, { accessibility: [] }]) {
      const s = validateSettings(junk);
      expect(s).toEqual(expect.objectContaining({ version: 1 }));
      expect(Number.isFinite(s.graphics.renderScale)).toBe(true);
      expect(typeof s.camera.timestampOverlay).toBe('boolean');
    }
    expect(validateSettings({ graphics: { renderScale: NaN } }).graphics.renderScale).toBe(defaultSettings().graphics.renderScale);
  });

  it('audio levels: sensible defaults, clamped to 0-100, junk falls back field by field, and settings saved before audio existed still load', () => {
    const d = defaultSettings().audio; expect(d.master).toBeGreaterThan(0); expect(d.ui).toBeGreaterThan(0); expect(d.ambience).toBeGreaterThan(0);
    const s = validateSettings({ audio: { master: 400, ui: -5, ambience: 'loud' } }); expect(s.audio).toEqual({ master: 100, ui: 0, ambience: d.ambience, music: d.music });   // saved before the music slider existed: it gets its default
    for (const junk of [null, 5, 'x', [], { audio: 7 }, { audio: null }]) { const a = validateSettings(junk).audio; expect(Number.isFinite(a.master + a.ui + a.ambience)).toBe(true); }
    const old = { version: 1, graphics: { renderScale: 0.8 }, camera: {}, accessibility: { reducedFlashing: true } }; const v = validateSettings(old); expect(v.audio).toEqual(d); expect(v.accessibility.reducedFlashing).toBe(true); expect(v.graphics.renderScale).toBe(0.8);
  });

  it('round-trips through storage and survives corrupt JSON', () => {
    const st = memStorage();
    const s = applyGraphicsPreset(defaultSettings().graphics, 'low');
    saveSettings(st, { ...defaultSettings(), graphics: { ...s } });
    expect(loadSettings(st).graphics.preset).toBe('low');
    st.data[SETTINGS_KEY] = '{not json';
    expect(loadSettings(st)).toEqual(defaultSettings());
    expect(loadSettings(null)).toEqual(defaultSettings());
  });

  it('motion-comfort settings: defaults are full strength, values clamp 0-100, junk falls back', () => {
    const d = defaultSettings().camera.motion;
    expect(d).toEqual({ master: 100, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: false });
    const m = validateSettings({ camera: { motion: { master: 500, bob: -5, roll: 'x', reduceMotion: true } } }).camera.motion;
    expect(m.master).toBe(100); expect(m.bob).toBe(0); expect(m.roll).toBe(100); expect(m.reduceMotion).toBe(true);
    expect(validateSettings({ camera: { motion: 7 } }).camera.motion).toEqual(d);
  });

  it('presets are ordered Low < Medium < High in cost-driving options', () => {
    const { low, medium, high } = GRAPHICS_PRESETS;
    expect(low.renderScale).toBeLessThan(medium.renderScale);
    expect(medium.renderScale).toBeLessThan(high.renderScale);
    expect(low.shadowQuality).toBe('off');
    expect(high.antialiasing).toBe('msaa4');
  });
});
