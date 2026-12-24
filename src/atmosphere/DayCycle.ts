import { ENV_PRESETS, type EnvironmentPreset } from './Presets';

/**
 * The day / night cycle: the overcast dusk (default) fades into the moonlit night and back as play time passes. Pure maths; the app calls
 * `cycleBlend` with the play time and applies `blendPresets` (Lab.applyPreset). Blackout is not part of the cycle (it is a power cut the player chooses).
 *
 * One loop of length L:   dusk hold 0..0.30 L  ->  fade to night 0.30..0.50 L  ->  night hold 0.50..0.80 L  ->  fade back to dusk 0.80..L.
 */
export const CYCLE_LOOPS = { fast: 120, normal: 480, slow: 1200 } as const;
export type CycleMode = 'off' | keyof typeof CYCLE_LOOPS;
export const CYCLE_MODES: readonly CycleMode[] = ['off', 'fast', 'normal', 'slow'];
export const CYCLE_HOLD = 0.30, CYCLE_FADE = 0.20;

const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** 0 = dusk, 1 = night at play time `t` seconds into a loop of `loopSec` seconds (wraps). */
export function cycleBlend(t: number, loopSec: number): number {
  const u = ((t / loopSec) % 1 + 1) % 1;
  if (u < CYCLE_HOLD) return 0;
  if (u < CYCLE_HOLD + CYCLE_FADE) return smooth((u - CYCLE_HOLD) / CYCLE_FADE);
  if (u < 2 * CYCLE_HOLD + CYCLE_FADE) return 1;
  return 1 - smooth((u - (2 * CYCLE_HOLD + CYCLE_FADE)) / CYCLE_FADE);
}
/** Where in the loop to start so that the cycle begins at dusk (0) or at the start of the night hold. */
export function cycleStart(from: 'dusk' | 'night', loopSec: number): number { return from === 'night' ? (CYCLE_HOLD + CYCLE_FADE) * loopSec : 0; }
/** A short description of the phase for the menu: "dusk", "night", "dusk -> night 40 %" ... */
export function cycleLabel(t: number, loopSec: number): string {
  const u = ((t / loopSec) % 1 + 1) % 1, k = cycleBlend(t, loopSec);
  if (k <= 0) return 'dusk'; if (k >= 1) return 'night';
  return u < 2 * CYCLE_HOLD + CYCLE_FADE ? `dusk to night ${Math.round(k * 100)} %` : `night to dusk ${Math.round((1 - k) * 100)} %`;
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const mixDir = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => { const v = mix3(a, b, k), l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Every number of the preset blended; directions blended and renormalised; the name is the nearer one's. k = 0 gives `a`, k = 1 gives `b` (value for value). */
export function blendPresets(a: EnvironmentPreset, b: EnvironmentPreset, k: number): EnvironmentPreset {
  if (k <= 0) return a; if (k >= 1) return b;
  const o: EnvironmentPreset = { ...a, name: k < 0.5 ? a.name : b.name, label: `${a.label} / ${b.label}` };
  for (const key of ['fogColor', 'zenith', 'glowColor', 'keyColor'] as const) o[key] = mix3(a[key], b[key], k);
  for (const key of ['glowDir', 'keyDir'] as const) o[key] = mixDir(a[key], b[key], k);
  for (const key of ['sunDisc', 'keyIntensity', 'envIntensity', 'shaft', 'shaftG', 'tyndall', 'dust', 'scatter', 'lampLevel', 'windowGlow', 'exposureEv', 'maxEv', 'charAmbient', 'flashScatter', 'torchPower', 'saturation', 'contrast', 'torchAngle'] as const) o[key] = mix(a[key], b[key], k);
  o.lampsOn = o.lampLevel > 0;
  return o;
}
/** The preset at a point of the dusk <-> night cycle. */
export function cyclePreset(k: number): EnvironmentPreset { return blendPresets(ENV_PRESETS.dusk, ENV_PRESETS.night, k); }
