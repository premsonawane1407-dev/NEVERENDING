/**
 * Exposure adaptation maths (CPU reference mirrored by the GPU adaptation pass).
 * Works in log2 luminance. Adapting to DARKER scenes is slow (eyes/sensors dark-adapt slowly); to BRIGHTER is faster.
 */
export interface ExposureParams {
  /** Target mid-grey scene luminance after exposure (linear). */
  keyValue: number;
  minEv: number;
  maxEv: number;
  /** Adaptation speeds in 1/s. */
  speedUp: number;   // scene got brighter -> exposure falls quickly
  speedDown: number; // scene got darker   -> exposure rises slowly
}
export const DEFAULT_EXPOSURE: ExposureParams = { keyValue: 0.18, minEv: -3, maxEv: 3, speedUp: 3.5, speedDown: 1.1 };

/** Exposure multiplier (linear) that maps an average scene luminance to the key value, clamped to the EV range. */
export function targetExposure(avgLuminance: number, p: ExposureParams = DEFAULT_EXPOSURE): number {
  const ev = Math.log2(p.keyValue / Math.max(avgLuminance, 1e-5));
  return Math.pow(2, Math.min(p.maxEv, Math.max(p.minEv, ev)));
}

/** Frame-rate independent adaptation of the CURRENT exposure towards the target. */
export function adaptExposure(current: number, target: number, dt: number, p: ExposureParams = DEFAULT_EXPOSURE): number {
  const speed = target < current ? p.speedUp : p.speedDown; // exposure going down == scene got brighter
  const t = 1 - Math.exp(-speed * Math.max(0, dt));
  return current + (target - current) * t;
}
