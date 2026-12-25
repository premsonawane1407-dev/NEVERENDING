import type { CameraSettings, GraphicsSettings } from '../core/Settings';
import { overscanFor, overscanMasked, visibleRadius } from './Distortion';

/**
 * Lens parameters for the physical-camera pass. Values at 100 % are STARTING POINTS from ART_DIRECTION §7 —
 * the Camera Lab exists so the owner can replace them with values chosen by eye.
 */
export interface LensParams {
  /** Barrel distortion k (corner displacement fraction). */
  distortion: number;
  /** Render-target overscan factor derived from distortion. */
  overscan: number;
  vignette: number;
  /** Chromatic aberration in pixels at the frame edge (1080p reference) and how fast it grows toward the edge (radius exponent). */
  caPixels: number;
  caPow: number;
  grain: number;
  dust: number;
  /** Glass impurities (grease smudges, specks, hairline scratches), strongest toward the corners; they scatter nearby light. 0..1 */
  dirt: number;
  /** Semi-axes (1 = frame edge) of the elliptical image circle; >= 4 means no mask. */
  maskAxes: [number, number];
  maskSoft: number;
  /** Per-colour spread of the mask edge (rainbow rim). */
  maskCA: number;
  /** Letterbox target aspect (0 = off). */
  letterboxAspect: number;
  /** Weight of auto-exposure vs fixed exposure, 0–1. */
  autoExposure: number;
  /** Glow around bright areas (0 = off) and the exposure-relative brightness where it starts. */
  bloom: number;
  bloomThreshold: number;
  /** Softness of the periphery (0..1) and the radius it starts at; centre sharpening strength; "starved macroblock" amount. */
  soft: number;
  softStart: number;
  sharpen: number;
  compress: number;
  /** Camera motion blur strength (0 = off, 1 = 180° shutter). */
  motionBlur: number;
  /** Extra exposure (EV), saturation and contrast multipliers of the camera's own colour science. */
  exposureEv: number;
  satMul: number;
  contrastMul: number;
  /** Vertical field of view of the game camera for this preset. */
  fovDeg: number;
}

export const BASE_FOV = 62;
interface Preset { distortion: number; vignette: number; caPixels: number; caPow: number; grain: number; dust: number; dirt: number; bloom: number; bloomThreshold: number; soft: number; softStart: number; sharpen: number; compress: number; motionBlur: number; exposureEv: number; satMul: number; contrastMul: number; fovDeg: number; mask: { ax: number; ay: number; soft: number; ca: number } }
/** 100 %-intensity values. Chosen by comparison with the owner's BODYCAM reference frames (see docs/PREPRODUCTION/BODYCAM_MATCH.md). */
const FULL: Record<'documentary' | 'bodycam', Preset> = {
  documentary: { distortion: 0.04, vignette: 0.22, caPixels: 0.45, caPow: 2, grain: 0.035, dust: 0.25, dirt: 0, bloom: 0.10, bloomThreshold: 0.95, soft: 0.10, softStart: 0.6, sharpen: 0.10, compress: 0, motionBlur: 0.30, exposureEv: 0, satMul: 1, contrastMul: 1, fovDeg: BASE_FOV, mask: { ax: 1.0, ay: 1.0, soft: 0.03, ca: 0 } },
  bodycam: { distortion: 0.52, vignette: 0.30, caPixels: 3.4, caPow: 2.3, grain: 0.07, dust: 0.12, dirt: 1, bloom: 0.75, bloomThreshold: 0.62, soft: 0.70, softStart: 0.38, sharpen: 0.55, compress: 0, motionBlur: 0.85, exposureEv: 0.30, satMul: 0.78, contrastMul: 1.30, fovDeg: 74, mask: { ax: 1.10, ay: 1.36, soft: 0.50, ca: 0.007 } },
};

export const NO_LENS: LensParams = { distortion: 0, overscan: 1, vignette: 0, caPixels: 0, caPow: 2, grain: 0, dust: 0, dirt: 0, maskAxes: [9, 9], maskSoft: 0.03, maskCA: 0, letterboxAspect: 0, autoExposure: 1, bloom: 0, bloomThreshold: 0.95, soft: 0, softStart: 0.6, sharpen: 0, compress: 0, motionBlur: 0, exposureEv: 0, satMul: 1, contrastMul: 1, fovDeg: BASE_FOV };

/** Camera preset × intensity slider × graphics "post-processing intensity". Intensity 0 ⇒ no lens artefacts at all. */
export function lensParamsFor(camera: CameraSettings, graphics: Pick<GraphicsSettings, 'postProcessIntensity'>): LensParams {
  const k = (camera.intensity / 100) * (graphics.postProcessIntensity / 100);
  const f = FULL[camera.preset];
  // the Bodycam fish-eye slider scales only the curve (100 % = the look matched to the reference frames); Documentary keeps its slight, fixed curve
  const curve = camera.preset === 'bodycam' ? Math.max(0, camera.fisheye ?? 100) / 100 : 1;
  const distortion = f.distortion * k * curve;
  const useMask = camera.circularMask && camera.preset === 'bodycam';
  const wide = 1 - k;                                   // the image circle opens up as intensity falls
  const maskAxes: [number, number] = useMask ? [f.mask.ax + wide * 1.6, f.mask.ay + wide * 2.4] : [9, 9];
  const maskCA = useMask ? f.mask.ca * k : 0;
  return {
    distortion,
    // with the round lens mask on, the corners are black: render only as wide as the visible part needs (big saving on the iGPU)
    overscan: useMask ? overscanMasked(distortion, visibleRadius(maskAxes, maskCA + 0.02)) : overscanFor(distortion),
    vignette: f.vignette * k,
    caPixels: f.caPixels * k,
    caPow: f.caPow,
    grain: f.grain * k,
    dust: f.dust * k,
    dirt: f.dirt * k,
    maskAxes,
    maskSoft: f.mask.soft,
    maskCA,
    letterboxAspect: camera.letterbox && camera.preset === 'bodycam' ? 2.39 : 0,
    autoExposure: 1,
    bloom: f.bloom * k,
    bloomThreshold: f.bloomThreshold,
    soft: f.soft * k,
    softStart: f.softStart,
    sharpen: f.sharpen * k,
    compress: f.compress * k,
    motionBlur: f.motionBlur * k,
    exposureEv: f.exposureEv * k,
    satMul: 1 + (f.satMul - 1) * k,
    contrastMul: 1 + (f.contrastMul - 1) * k,
    fovDeg: BASE_FOV + (f.fovDeg - BASE_FOV) * k,
  };
}
