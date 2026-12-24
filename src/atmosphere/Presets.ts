/**
 * Environment presets: the look of one time of day / weather. The owner's decision (DECISIONS) is OVERCAST DUSK; that stays the default.
 * `day` and `night` exist so the same system can be shown (and tested) in conditions where sun shafts or lamp scatter dominate, and for future
 * horror-moment transitions. Colours are linear.
 */
export type EnvPresetName = 'dusk' | 'day' | 'night' | 'blackout';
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
  /** brightness of the street lights (1 = as built; the dead / flickering ones stay so), the porch lanterns and the lit windows (0 = the power is out) */
  lampLevel: number; windowGlow: number;
  /** exposure compensation in EV on top of the auto exposure, and the most the auto exposure may brighten the picture (EV; the default range is +3, which lifts a dark street to look like dusk) */
  exposureEv: number; maxEv: number;
  /** how much of the character's own cool fill and rim (src/characters/CharacterLook) she keeps: in the dark she must not glow */
  charAmbient: number;
  /** multiplier of the flashlight's own air scatter (its beam in the fog): the dark makes it read much harder than at dusk */
  flashScatter: number;
  /** the picture's grade at this time of day (multipliers of the camera's own). Night is desaturated, so the colour that is left is the light's. Do not raise `contrast` above 1 at night: it pivots at 0.18 in LINEAR light, which zeroes everything under ~5 % (the whole dark picture) */
  saturation: number; contrast: number;
  /** half-angle of the torch's cone (rad): 0.36 is the approved beam; the blackout opens it so you can see more of what is around you */
  torchAngle: number;
  /** the torch's strength, candela. A wider cone spreads the same lamp over more ground: left at full strength it burns the pavement at your feet to white */
  torchPower: number;
}

const norm = (v: [number, number, number]): [number, number, number] => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export const ENV_PRESETS: Record<EnvPresetName, EnvironmentPreset> = {
  dusk: {
    name: 'dusk', label: 'Overcast dusk (default)',
    fogColor: [0.33, 0.37, 0.44], zenith: [0.115, 0.135, 0.175], glowColor: [0.55, 0.30, 0.17], glowDir: norm([0.12, 0, -1]), sunDisc: 0,
    keyColor: [0.80, 0.87, 1.0], keyIntensity: 1.0, keyDir: norm([-30, 48, 26]), envIntensity: 0.42, lampsOn: true,
    lampLevel: 1, windowGlow: 1, exposureEv: 0, maxEv: 3, charAmbient: 1, flashScatter: 1, saturation: 1, contrast: 1, torchAngle: 0.36, torchPower: 150,
    shaft: 0, shaftG: 0.55, tyndall: 0.55, dust: 1, scatter: 1,   // overcast: no direct sun, so no shafts (also keeps the key-light term and its shadow taps out of the ray-march)
  },
  day: {
    name: 'day', label: 'Late afternoon, low sun',
    fogColor: [0.52, 0.57, 0.63], zenith: [0.20, 0.30, 0.46], glowColor: [1.0, 0.72, 0.42], glowDir: norm([-0.42, 0.30, -0.86]), sunDisc: 1,
    keyColor: [1.0, 0.84, 0.62], keyIntensity: 3.2, keyDir: norm([-0.42, 0.30, -0.86]), envIntensity: 0.80, lampsOn: false,
    lampLevel: 0, windowGlow: 0.5, exposureEv: 0, maxEv: 3, charAmbient: 1, flashScatter: 1, saturation: 1, contrast: 1, torchAngle: 0.36, torchPower: 150,
    shaft: 1.0, shaftG: 0.68, tyndall: 0.6, dust: 1, scatter: 1,
  },
  // Night, the Resident Evil way: almost nothing is lit, the picture does NOT brighten to compensate (maxEv caps the auto exposure near 1x), a little cold moonlight gives the world its
  // outline against a faintly lighter fog and sky, a few street lights and windows are the only warm light, and the flashlight is what you see by.
  night: {
    name: 'night', label: 'Night, moonlight and a few lamps',
    fogColor: [0.019, 0.027, 0.042], zenith: [0.0030, 0.0060, 0.0140], glowColor: [0.090, 0.125, 0.190], glowDir: norm([-0.35, 0.40, -0.85]), sunDisc: 0.45,
    keyColor: [0.52, 0.66, 1.0], keyIntensity: 0.60, keyDir: norm([-0.35, 0.40, -0.85]), envIntensity: 0.08, lampsOn: true,
    lampLevel: 0.5, windowGlow: 0.8, exposureEv: 0, maxEv: 0.8, charAmbient: 0.25, flashScatter: 0.22, saturation: 0.62, contrast: 1.0, torchAngle: 0.36, torchPower: 150,
    shaft: 0, shaftG: 0.55, tyndall: 0.6, dust: 1, scatter: 1,   // no moon shafts: at this strength they were invisible and cost 2.5 ms (a spiky one) in the ray-march
  },
  // No light at all: the power is out (no lamps, no windows, no porch lanterns) and there is no moon through the cloud. A trace of sky and fog so the horizon is not a hole; the flashlight is everything.
  blackout: {
    name: 'blackout', label: 'Blackout, no light',
    fogColor: [0.0035, 0.0050, 0.0075], zenith: [0.0006, 0.0010, 0.0022], glowColor: [0.0, 0.0, 0.0], glowDir: norm([-0.35, 0.40, -0.85]), sunDisc: 0,
    keyColor: [0.5, 0.64, 1.0], keyIntensity: 0.03, keyDir: norm([-0.35, 0.40, -0.85]), envIntensity: 0.012, lampsOn: false,
    lampLevel: 0, windowGlow: 0, exposureEv: 0, maxEv: 0.9, charAmbient: 0.05, flashScatter: 0.20, saturation: 0.5, contrast: 1.0, torchAngle: 0.62, torchPower: 65,
    shaft: 0, shaftG: 0.5, tyndall: 0.6, dust: 1, scatter: 1,
  },
};
export const ENV_PRESET_NAMES: readonly EnvPresetName[] = ['dusk', 'day', 'night', 'blackout'];
