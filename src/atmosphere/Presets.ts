/**
 * Environment presets: the look of one time of day / weather. The owner's decision (DECISIONS) is OVERCAST DUSK; that stays the default.
 * `day` and `night` exist so the same system can be shown (and tested) in conditions where sun shafts or lamp scatter dominate, and for future
 * horror-moment transitions. Colours are linear.
 */
export type EnvPresetName = 'dusk' | 'day' | 'night';
export interface EnvironmentPreset {
  name: EnvPresetName;
  label: string;
  fogColor: [number, number, number];
  zenith: [number, number, number];
  glowColor: [number, number, number];
  /** direction of the sky glow / sun disc (unit, world) */
  glowDir: [number, number, number];
  sunDisc: number;
  keyColor: [number, number, number];
  keyIntensity: number;
  /** direction TO the key light */
  keyDir: [number, number, number];
  envIntensity: number;
  lampsOn: boolean;
  /** strength of key-light shafts in the ray-march (before the zone's `shafts`) */
  shaft: number;
  shaftG: number;
  tyndall: number;
  /** global multiplier of airborne dust */
  dust: number;
  /** multiplier of every light source's air scatter */
  scatter: number;
}

const norm = (v: [number, number, number]): [number, number, number] => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export const ENV_PRESETS: Record<EnvPresetName, EnvironmentPreset> = {
  dusk: {
    name: 'dusk', label: 'Overcast dusk (default)',
    fogColor: [0.33, 0.37, 0.44], zenith: [0.115, 0.135, 0.175], glowColor: [0.55, 0.30, 0.17], glowDir: norm([0.12, 0, -1]), sunDisc: 0,
    keyColor: [0.80, 0.87, 1.0], keyIntensity: 1.0, keyDir: norm([-30, 48, 26]), envIntensity: 0.42, lampsOn: true,
    shaft: 0, shaftG: 0.55, tyndall: 0.55, dust: 1, scatter: 1,   // overcast: no direct sun, so no shafts (also keeps the key-light term and its shadow taps out of the ray-march)
  },
  day: {
    name: 'day', label: 'Late afternoon, low sun',
    fogColor: [0.52, 0.57, 0.63], zenith: [0.20, 0.30, 0.46], glowColor: [1.0, 0.72, 0.42], glowDir: norm([-0.42, 0.30, -0.86]), sunDisc: 1,
    keyColor: [1.0, 0.84, 0.62], keyIntensity: 3.2, keyDir: norm([-0.42, 0.30, -0.86]), envIntensity: 0.80, lampsOn: false,
    shaft: 1.0, shaftG: 0.68, tyndall: 0.6, dust: 1, scatter: 1,
  },
  night: {
    name: 'night', label: 'Night, streetlights only',
    fogColor: [0.035, 0.045, 0.066], zenith: [0.010, 0.016, 0.034], glowColor: [0.10, 0.07, 0.06], glowDir: norm([0.12, 0, -1]), sunDisc: 0,
    keyColor: [0.45, 0.56, 0.88], keyIntensity: 0.16, keyDir: norm([-0.3, 0.8, 0.4]), envIntensity: 0.10, lampsOn: true,
    shaft: 0.12, shaftG: 0.5, tyndall: 0.6, dust: 1, scatter: 1,
  },
};
export const ENV_PRESET_NAMES: readonly EnvPresetName[] = ['dusk', 'day', 'night'];
