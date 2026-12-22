import { Matrix4, Vector3, Vector4 } from 'three';

export const ATMO_LIGHTS = 8;   // slot 0 = flashlight, 1..7 = local lights
export const ATMO_VOLS = 8;
const arr = (n: number): Vector4[] => Array.from({ length: n }, () => new Vector4());

/**
 * Uniform objects shared by every consumer (patched world materials, the ray-march pass, the dust motes) so there is exactly one atmosphere.
 * Same idea as `labUniforms`: the objects are mutated in place each frame by AtmosphereSystem.update().
 */
export const atmoUniforms = {
  // ---- medium (also read by the world materials' fog)
  uAtmoBase: { value: new Vector4(1, 0.25, 0.07, 0.35) },        // x global extinction multiplier, y patchiness, z patch scale (1/m), w drift speed (m/s)
  uAtmoDrift: { value: new Vector3() },                           // accumulated wind offset of the patch noise (m)
  uAtmoVolA: { value: arr(ATMO_VOLS) },                           // xyz centre, w shape (0 box, 1 cylinder)
  uAtmoVolB: { value: arr(ATMO_VOLS) },                           // xyz half extents (cylinder: x radius, y half height), w feather (m)
  uAtmoVolC: { value: arr(ATMO_VOLS) },                           // x gain, 0 = unused slot
  // ---- lights
  uLP: { value: arr(ATMO_LIGHTS) },                               // xyz position, w range
  uLD: { value: arr(ATMO_LIGHTS) },                               // xyz axis, w cos(outer)
  uLC: { value: arr(ATMO_LIGHTS) },                               // rgb colour x intensity x scatter, w weight (0 = slot off)
  uLK: { value: arr(ATMO_LIGHTS) },                               // x 1/(cosInner-cosOuter), y HG g, z decay, w core radius
  uLS: { value: arr(ATMO_LIGHTS) },                               // x spill, y cos(spill angle), z back fill, w dust multiplier
  uSunDir: { value: new Vector3(0, 1, 0) },                       // unit vector pointing TO the key light
  uSunCol: { value: new Vector4(0, 0, 0, 0.6) },                  // rgb colour x intensity x shaft strength, w HG g
  uSpotMat: { value: new Matrix4() },
  uSunMat: { value: new Matrix4() },
  uShadowCfg: { value: new Vector4(0, 0, -0.0016, -0.0010) },     // x spot shadow on, y sun shadow on, z spot bias, w sun bias
  uLightCount: { value: 0 },                                       // slots 0..count-1 may be live (the ray-march loops only over those)
  uTyndall: { value: 0.55 },
  uDustDensity: { value: 0.0035 },                                 // extinction (1/m) of the dust phase at dust = 1
  uDustAmount: { value: 0.3 },                                     // zone dust at the camera
  uGain: { value: 1.0 },
};
