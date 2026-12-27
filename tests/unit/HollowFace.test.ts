import { describe, expect, it } from 'vitest';
import { checkFaceFile, cropRect, FACE_ASPECT, FACE_FRAME, FACE_MAX, faceCoord, faceGain, faceLuminance, faceOval, fitSize } from '../../src/characters/hollowFace/faceImage';

describe('the Hollow face picture: which files are taken', () => {
  it('takes the usual picture types and refuses the rest before reading them', () => {
    expect(checkFaceFile({ type: 'image/jpeg', size: 2e6 })).toBeNull();
    expect(checkFaceFile({ type: 'image/png', size: 5e5 })).toBeNull();
    expect(checkFaceFile({ type: 'image/webp', size: 1e5 })).toBeNull();
    expect(checkFaceFile({ type: 'IMAGE/JPEG', size: 1e5 })).toBeNull();
    expect(checkFaceFile({ type: 'text/plain', size: 10 })).toBe('type');
    expect(checkFaceFile({ type: 'image/svg+xml', size: 10 })).toBe('type');   // (an SVG can carry scripts and has no fixed size)
    expect(checkFaceFile({ type: 'image/heic', size: 3e6 })).toBe('type');
    expect(checkFaceFile({ type: 'image/png', size: 0 })).toBe('empty');
    expect(checkFaceFile({ type: 'image/png', size: 41 * 1024 * 1024 })).toBe('big');
  });
  it('lets a file with no type through to be decoded, unless its name says it cannot be', () => {
    expect(checkFaceFile({ type: '', size: 1e5, name: 'face.jpg' })).toBeNull();
    expect(checkFaceFile({ type: '', size: 1e5, name: 'IMG_0001.HEIC' })).toBe('type');
  });
});

describe('the Hollow face picture: cut and size', () => {
  it('keeps the middle at 3:4, whatever shape it came in', () => {
    const wide = cropRect(6000, 4000); expect(wide.h).toBe(4000); expect(wide.w / wide.h).toBeCloseTo(FACE_ASPECT, 3); expect(wide.x).toBe(Math.round((6000 - wide.w) / 2)); expect(wide.y).toBe(0);
    const tall = cropRect(1000, 3000); expect(tall.w).toBe(1000); expect(tall.w / tall.h).toBeCloseTo(FACE_ASPECT, 2); expect(tall.y).toBe(Math.round((3000 - tall.h) / 2));
    const exact = cropRect(300, 400); expect(exact).toEqual({ x: 0, y: 0, w: 300, h: 400 });
  });
  it('scales down to 768 x 1024 at most and never up', () => {
    expect(fitSize(2667, 3556)).toEqual({ w: 768, h: 1024 });
    expect(fitSize(300, 400)).toEqual({ w: 300, h: 400 });
    const s = fitSize(3000, 4000); expect(s.w).toBeLessThanOrEqual(FACE_MAX.w); expect(s.h).toBeLessThanOrEqual(FACE_MAX.h);
  });
});

describe('the Hollow face picture: brightness', () => {
  const flat = (r: number, g: number, b: number, a = 255, n = 16): Uint8Array => { const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) d.set([r, g, b, a], i * 4); return d; };
  it('measures the picture inside the oval, in linear light, weighted by its alpha', () => {
    expect(faceLuminance(flat(255, 255, 255), 16, 16).mean).toBeCloseTo(1, 5);
    expect(faceLuminance(flat(128, 128, 128), 16, 16).mean).toBeCloseTo(0.2158, 3);   // sRGB 128 is ~22 % light, not 50 %
    expect(faceLuminance(flat(0, 0, 0, 0), 16, 16)).toEqual({ mean: 0, cover: 0 });
    // white in the corners (outside the oval) is not counted
    const d = flat(0, 0, 0); for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) d.set([255, 255, 255, 255], (y! * 16 + x!) * 4);
    expect(faceLuminance(d, 16, 16).mean).toBe(0);
  });
  it('brings a bright selfie down and a dark photo up most of the way to his skin, within limits', () => {
    const skin = 0.2;
    expect(faceGain(0.6, skin)).toBeLessThan(1); expect(faceGain(0.6, skin) * 0.6).toBeGreaterThan(skin);   // brighter than him still, not all the way
    expect(faceGain(0.05, skin)).toBeGreaterThan(1); expect(faceGain(0.05, skin) * 0.05).toBeLessThan(skin);
    expect(faceGain(1e-6, skin)).toBe(1);                                                                   // an all-black picture is left as it is
    expect(faceGain(0.001, skin)).toBe(2.5); expect(faceGain(1, 0.01)).toBe(0.3);
  });
});

describe('the Hollow face picture: where it lies on his skull', () => {
  const c = FACE_FRAME.centre, R = (FACE_FRAME.roll * Math.PI) / 180;
  it('the front of his skull at the middle height is the middle of the picture', () => {
    const [u, v, w] = faceCoord(c[0], c[1], 0.077, 1); expect(u).toBeCloseTo(0.5, 2); expect(v).toBeCloseTo(0.5, 2); expect(w).toBe(1);
  });
  it('up the skull (along its 8 degree roll) is up the picture; his right is the picture\'s left as you face him', () => {
    const up = faceCoord(c[0] + Math.sin(R) * 0.1, c[1] + Math.cos(R) * 0.1, 0.07, 1); expect(up[1]).toBeCloseTo(0.5 + 0.1 / FACE_FRAME.height, 2); expect(up[0]).toBeCloseTo(0.5, 2);
    const side = faceCoord(c[0] + 0.05, c[1], 0.06, 1); expect(side[0]).toBeGreaterThan(0.5);   // +x is the viewer's right when he faces +z
  });
  it('wraps round the skull: the picture ends at the sides, and nothing reaches the back of the head', () => {
    const half = (FACE_FRAME.span / 2) * Math.PI / 180;
    const edge = faceCoord(c[0] + Math.cos(R) * Math.sin(half) * 0.08, c[1] - Math.sin(R) * Math.sin(half) * 0.08, c[2] + Math.cos(half) * 0.08, 1);
    expect(edge[0]).toBeCloseTo(1, 2);
    const back = faceCoord(c[0], c[1], -0.1, 1); expect(back[2]).toBe(0);
    const behindSide = faceCoord(c[0] - 0.07, c[1], c[2] - 0.01, 1); expect(behindSide[2]).toBe(0);
    expect(faceOval(back[0], back[1]) * back[2]).toBe(0);
  });
  it('follows the head bone\'s weight (fades into the neck) and the oval fades at its rim', () => {
    expect(faceCoord(c[0], c[1], 0.077, 0.3)[2]).toBeCloseTo(0.3, 5);
    expect(faceOval(0.5, 0.5)).toBe(1); expect(faceOval(0.5, 1)).toBe(0); expect(faceOval(0.5, 0.95)).toBeGreaterThan(0); expect(faceOval(0.5, 0.95)).toBeLessThan(1);
  });
});
