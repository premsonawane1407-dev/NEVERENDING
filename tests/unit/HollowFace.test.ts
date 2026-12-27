import { describe, expect, it } from 'vitest';
import { BOX, checkFaceFile, cropRect, FACE_ASPECT, FACE_MAX, fitSize, insideBox, SKULL, toBox } from '../../src/characters/hollowFace/faceImage';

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

describe('the Hollow face picture: the box over his head', () => {
  it('his whole skull fits inside the box with room to spare (front, back, crown, chin, both sides)', () => {
    // points on his skull in the bind pose, measured from hollow.glb (tools/characters/hollow-mesh.mjs builds it)
    const skull: Array<[number, number, number]> = [[-0.019, 2.45, 0.077], [0.008, 2.663, -0.03], [-0.036, 2.29, 0.031], [-0.02, 2.5, -0.112], [-0.088, 2.45, -0.02], [0.069, 2.53, -0.02], [-0.042, 2.63, -0.02], [0.053, 2.63, -0.02]];
    for (const p of skull) expect(insideBox(...p, 0.015)).toBe(true);
    expect(SKULL.max[1]).toBeLessThan(BOX.centre[1] + BOX.size[1] / 2);
  });
  it('sits on him like a box, not a helmet: the bottom edge is below his chin and above his shoulders', () => {
    const bottom = BOX.centre[1] - BOX.size[1] / 2; expect(bottom).toBeLessThan(SKULL.min[1]); expect(bottom).toBeGreaterThan(2.2);
  });
  it('the neck goes through the hole in its bottom (the neck at 2.25 m is 3 cm thick, 0.9 cm left of centre)', () => {
    const [nx, , nz] = toBox(-0.009, 2.255, -0.013); expect(Math.hypot(nx - BOX.neck[0], nz - BOX.neck[1]) + 0.031).toBeLessThan(BOX.hole);
  });
  it('is rolled with his skull: up the box leans toward +x as the skull does', () => {
    const r = (BOX.roll * Math.PI) / 180, [x, y] = toBox(BOX.centre[0] + Math.sin(r) * 0.1, BOX.centre[1] + Math.cos(r) * 0.1, BOX.centre[2]);
    expect(x).toBeCloseTo(0, 6); expect(y).toBeCloseTo(0.1, 6);
  });
  it('the print is 3:4 like the picture and fits on the front with its border', () => {
    expect(BOX.print[0] / BOX.print[1]).toBeCloseTo(FACE_ASPECT, 3);
    expect(BOX.print[0] + 2 * BOX.border).toBeLessThan(BOX.size[0] - 2 * BOX.edge); expect(BOX.print[1] + 2 * BOX.border).toBeLessThan(BOX.size[1] - 2 * BOX.edge);
  });
});
