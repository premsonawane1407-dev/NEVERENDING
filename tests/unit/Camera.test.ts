import { describe, expect, it } from 'vitest';
import { outputFromSource, overscanFor, sourceFromOutput, visibleRadius } from '../../src/camera/Distortion';
import { DEFAULT_EXPOSURE, adaptExposure, targetExposure } from '../../src/camera/Exposure';
import { NO_LENS, lensParamsFor } from '../../src/camera/Presets';
import { defaultSettings } from '../../src/core/Settings';

describe('Distortion', () => {
  it('centre is a fixed point; k=0 is identity', () => {
    expect(sourceFromOutput([0, 0], 0.2)).toEqual([0, 0]);
    expect(sourceFromOutput([0.3, -0.4], 0)).toEqual([0.3, -0.4]);
  });
  it('corner (radius 1) samples source at radius 1+k, so overscan must be >= 1+k', () => {
    const k = 0.16;
    const s = sourceFromOutput([Math.SQRT1_2, Math.SQRT1_2], k);
    expect(Math.hypot(s[0], s[1])).toBeCloseTo(1 + k, 10);
    expect(overscanFor(k)).toBeGreaterThanOrEqual(1 + k);
    expect(overscanFor(0)).toBe(1);
  });
  it('output->source->output round-trips', () => {
    for (const k of [0.04, 0.16, 0.3]) for (const p of [[0.2, 0.1], [0.7, -0.6], [-0.9, 0.3]] as const) {
      const back = outputFromSource(sourceFromOutput(p, k), k);
      expect(back[0]).toBeCloseTo(p[0], 8);
      expect(back[1]).toBeCloseTo(p[1], 8);
    }
  });
  it('is barrel (magnifying the centre): radial displacement grows with radius', () => {
    const d = (r: number) => Math.hypot(...sourceFromOutput([r, 0], 0.1)) - r;
    expect(d(0.9)).toBeGreaterThan(d(0.5));
    expect(d(0.5)).toBeGreaterThan(d(0.1));
  });
});

describe('Exposure', () => {
  it('target exposure brightens dark scenes, darkens bright ones, and is clamped to the EV range', () => {
    expect(targetExposure(0.01)).toBeGreaterThan(1);
    expect(targetExposure(2)).toBeLessThan(1);
    expect(targetExposure(1e-9)).toBeCloseTo(2 ** DEFAULT_EXPOSURE.maxEv, 6);
    expect(targetExposure(1e9)).toBeCloseTo(2 ** DEFAULT_EXPOSURE.minEv, 6);
    expect(targetExposure(0.18)).toBeCloseTo(1, 6);
  });
  it('adapts monotonically toward the target and never overshoots', () => {
    let e = 1; const target = 4;
    for (let i = 0; i < 600; i++) { const n = adaptExposure(e, target, 1 / 60); expect(n).toBeGreaterThanOrEqual(e); expect(n).toBeLessThanOrEqual(target); e = n; }
    expect(e).toBeCloseTo(target, 1);
  });
  it('dark->light is faster than light->dark (asymmetric adaptation)', () => {
    const up = adaptExposure(2, 1, 0.5);   // scene got brighter: exposure falls
    const down = adaptExposure(1, 2, 0.5); // scene got darker: exposure rises
    expect(2 - up).toBeGreaterThan(down - 1);
  });
  it('is frame-rate independent', () => {
    let a = 1; for (let i = 0; i < 60; i++) a = adaptExposure(a, 3, 1 / 60);
    let b = 1; for (let i = 0; i < 30; i++) b = adaptExposure(b, 3, 1 / 30);
    expect(a).toBeCloseTo(b, 6);
  });
});

describe('Lens presets', () => {
  const s = defaultSettings();
  it('intensity 0 gives no lens artefacts and no overscan; post-processing intensity 0 does too', () => {
    const l = lensParamsFor({ ...s.camera, intensity: 0 }, s.graphics);
    expect({ ...l, autoExposure: 0 }).toEqual({ ...NO_LENS, autoExposure: 0 });
    const l2 = lensParamsFor({ ...s.camera, intensity: 100 }, { postProcessIntensity: 0 });
    expect(l2.distortion).toBe(0); expect(l2.caPixels).toBe(0); expect(l2.overscan).toBe(1);
  });
  it('Bodycam is stronger than Documentary; effects scale linearly with intensity', () => {
    const doc = lensParamsFor({ ...s.camera, preset: 'documentary', intensity: 100 }, s.graphics);
    const body = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 100 }, s.graphics);
    expect(body.distortion).toBeGreaterThan(doc.distortion);
    expect(body.caPixels).toBeGreaterThan(doc.caPixels);
    const noMask = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 100, circularMask: false }, s.graphics);
    const masked = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 100, circularMask: true }, s.graphics);
    expect(masked.overscan).toBeGreaterThan(1); expect(masked.overscan).toBeLessThan(noMask.overscan);   // corners hidden by the mask are not rendered
    expect(visibleRadius([9, 9])).toBe(1);
    const half = lensParamsFor({ ...s.camera, preset: 'documentary', intensity: 50 }, s.graphics);
    expect(half.distortion).toBeCloseTo(doc.distortion / 2, 10);
  });
  it('mask and letterbox exist only for Bodycam and only when enabled; Documentary stays within owner limits', () => {
    const on = { ...s.camera, intensity: 100, circularMask: true, letterbox: true };
    expect(lensParamsFor({ ...on, preset: 'documentary' }, s.graphics).maskAxes[0]).toBeGreaterThanOrEqual(4);
    expect(lensParamsFor({ ...on, preset: 'documentary' }, s.graphics).letterboxAspect).toBe(0);
    const b = lensParamsFor({ ...on, preset: 'bodycam' }, s.graphics);
    expect(b.maskAxes[0]).toBeLessThanOrEqual(1.15); expect(b.maskAxes[1]).toBeLessThanOrEqual(1.45); expect(b.dirt).toBeGreaterThan(0); expect(b.maskSoft).toBeGreaterThan(0.3);   // soft glass falloff, not a hard ring expect(b.maskAxes[1]).toBeGreaterThan(b.maskAxes[0]); expect(b.maskCA).toBeGreaterThan(0); expect(b.letterboxAspect).toBeGreaterThan(2);
    const doc = lensParamsFor({ ...s.camera, preset: 'documentary', intensity: 100 }, s.graphics);
    expect(doc.distortion).toBeLessThanOrEqual(0.05); expect(doc.caPixels).toBeLessThanOrEqual(0.6); // "no excessive fisheye/CA" (Q4)
  });
  it('Bodycam has the camera character the references show; Documentary keeps the new effects subtle; intensity scales everything', () => {
    const doc = lensParamsFor({ ...s.camera, preset: 'documentary', intensity: 100 }, s.graphics);
    const body = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 100 }, s.graphics);
    expect(doc.fovDeg).toBe(62); expect(body.fovDeg).toBeGreaterThan(70);
    expect(doc.dirt).toBe(0); expect(doc.bloom).toBeLessThanOrEqual(0.15); expect(doc.soft).toBeLessThanOrEqual(0.15); expect(doc.compress).toBe(0); expect(doc.motionBlur).toBeLessThanOrEqual(0.4);
    expect(body.compress).toBe(0);                                                  // block artefacts were removed from the default look (they read as rendering faults)
    for (const k of ['bloom', 'soft', 'sharpen', 'motionBlur', 'caPixels', 'distortion', 'vignette'] as const) expect(body[k]).toBeGreaterThan(doc[k]);
    expect(body.distortion).toBeGreaterThanOrEqual(0.45); expect(body.exposureEv).toBeGreaterThan(0); expect(body.satMul).toBeLessThan(1);
    const half = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 50 }, s.graphics);
    expect(half.bloom).toBeCloseTo(body.bloom / 2, 10); expect(half.fovDeg).toBeCloseTo(62 + (body.fovDeg - 62) / 2, 10);
    const off = lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 0, circularMask: true }, s.graphics);
    expect(off.maskAxes[0]).toBeGreaterThan(2.4);                                   // image circle opens fully as intensity falls
  });
});
