import { Color, Vector3 } from 'three';

/** Quality tiers of the volumetric pass (Settings -> graphics.atmosphere). `off` restores the legacy fake cone + motes. */
export type AtmoQuality = 'off' | 'low' | 'medium' | 'high';
export interface QualityProfile {
  /** ray-march resolution as a fraction of the scene target */
  scale: number;
  steps: number;
  /** local lights (street / porch / window) marched per frame, besides the flashlight and the key light */
  localLights: number;
  flashShadow: boolean;
  sunShadow: boolean;
  /** GPU dust motes */
  dust: number;
  /** furthest distance the march integrates (m) */
  maxDist: number;
}
export const QUALITY: Record<AtmoQuality, QualityProfile> = {
  off:    { scale: 0.5,  steps: 0,  localLights: 0, flashShadow: false, sunShadow: false, dust: 0,   maxDist: 0 },
  low:    { scale: 0.28, steps: 8,  localLights: 2, flashShadow: false, sunShadow: false, dust: 160, maxDist: 40 },
  medium: { scale: 0.34, steps: 12, localLights: 4, flashShadow: true,  sunShadow: true,  dust: 340, maxDist: 46 },
  high:   { scale: 0.4,  steps: 16, localLights: 6, flashShadow: true,  sunShadow: true,  dust: 560, maxDist: 52 },
};
export const ATMO_QUALITIES: readonly AtmoQuality[] = ['off', 'low', 'medium', 'high'];

/**
 * A light source as the atmosphere sees it. It scatters (visible haze cone, lit dust) independently of how the same lamp lights surfaces,
 * so a source can be strong on the wall and quiet in the air, or the other way round.
 */
export type AtmoLightKind = 'spot' | 'point' | 'luminaire';
export interface AtmoLight {
  kind: AtmoLightKind;
  position: Vector3;
  /** unit axis of the cone (spot / luminaire); ignored for `point` */
  direction: Vector3;
  color: Color;
  /** radiant intensity, same scale as Three's light intensity (candela-like) */
  intensity: number;
  /** contribution is windowed to zero at this distance (m) */
  range: number;
  /** full-intensity half-angle and outer half-angle of the cone (rad) */
  innerAngle: number;
  outerAngle: number;
  /** 2 = inverse square; the flashlight reflector uses ~1.2 like its SpotLight */
  decay: number;
  /** softening radius of the 1/d^decay singularity (m) */
  coreRadius: number;
  /** Henyey-Greenstein anisotropy of the particles lit by this source (0 = isotropic, ->1 = strongly forward) */
  phaseG: number;
  /** share of an isotropic lobe: raises side/back visibility (a torch seen from behind must stay readable) */
  backFill: number;
  /** extra dim ring around the main cone (reflector spill) and its half-angle */
  spill: number;
  spillAngle: number;
  /** multiplier of this source's air scatter (0 = lights surfaces only) */
  scatter: number;
  /** multiplier on how strongly it lights floating dust */
  dust: number;
  /** animated by the owner (flicker, dead lamp): 0..1 */
  weight: number;
  enabled: boolean;
  /** group id for bulk removal, e.g. the streaming chunk key */
  tag: string;
}

export type AtmoLightInit = Partial<AtmoLight> & { position: Vector3 };

/** Defaults per kind (tuned by eye in the tuning stills, see ATMOSPHERIC_LIGHTING_DESIGN.md). */
export function makeLight(init: AtmoLightInit): AtmoLight {
  const kind = init.kind ?? 'point';
  const base: AtmoLight = kind === 'luminaire'
    ? { kind, position: new Vector3(), direction: new Vector3(0, -1, 0), color: new Color(1.0, 0.62, 0.30), intensity: 46, range: 26, innerAngle: 0.45, outerAngle: 1.38, decay: 2, coreRadius: 2.5, phaseG: 0.72, backFill: 0, spill: 0, spillAngle: 0, scatter: 4.5, dust: 1, weight: 1, enabled: true, tag: '' }
    : kind === 'spot'
      ? { kind, position: new Vector3(), direction: new Vector3(0, 0, -1), color: new Color(1, 0.95, 0.86), intensity: 100, range: 40, innerAngle: 0.1, outerAngle: 0.36, decay: 1.2, coreRadius: 0.4, phaseG: 0.5, backFill: 0.45, spill: 0, spillAngle: 0, scatter: 1, dust: 1, weight: 1, enabled: true, tag: '' }
      : { kind, position: new Vector3(), direction: new Vector3(0, -1, 0), color: new Color(1.0, 0.70, 0.40), intensity: 12, range: 14, innerAngle: Math.PI, outerAngle: Math.PI, decay: 2, coreRadius: 0.7, phaseG: 0.35, backFill: 0.45, spill: 0, spillAngle: 0, scatter: 1, dust: 1, weight: 1, enabled: true, tag: '' };
  const out: AtmoLight = { ...base, ...init, position: init.position.clone(), direction: (init.direction ?? base.direction).clone().normalize(), color: (init.color ?? base.color).clone() };
  return out;
}

/** Cos of the outer cone as the shader wants it: omni lights use -2 so the cone term is 1 everywhere. */
export function coneCos(l: AtmoLight): { cosOuter: number; invCone: number } {
  if (l.kind === 'point' || l.outerAngle >= Math.PI - 1e-3) return { cosOuter: -2, invCone: 1 };
  const co = Math.cos(l.outerAngle), ci = Math.cos(Math.min(l.innerAngle, l.outerAngle - 1e-3));
  return { cosOuter: co, invCone: 1 / Math.max(ci - co, 1e-3) };
}
