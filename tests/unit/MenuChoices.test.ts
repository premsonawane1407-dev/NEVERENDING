import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lensParamsFor } from '../../src/camera/Presets';
import { defaultSettings, FISHEYE_MAX, validateSettings } from '../../src/core/Settings';
import { LEVELS, stepLevel } from '../../src/hunt/difficulty';

const root = resolve(__dirname, '..', '..');

describe('main menu: difficulty in the corner', () => {
  it('the arrow keys step one level at a time and stop at the ends', () => {
    expect(stepLevel('normal', 1)).toBe('difficult');
    expect(stepLevel('normal', -1)).toBe('easy');
    expect(stepLevel('extreme', 1)).toBeNull();
    expect(stepLevel('easy', -1)).toBeNull();
    let d = LEVELS[0]!.id; const seen = [d];
    for (let s = stepLevel(d, 1); s; s = stepLevel(d, 1)) { d = s; seen.push(d); }
    expect(seen).toEqual(LEVELS.map((l) => l.id));
  });
  it('every level has a short line to show under the choice', () => {
    for (const l of LEVELS) { expect(l.line.length).toBeGreaterThan(3); expect(l.line.length).toBeLessThan(60); }
  });
  it('New game starts at once: the separate difficulty page is gone', () => {
    const ui = readFileSync(resolve(root, 'src/menu/MenuUI.ts'), 'utf8');
    expect(ui).not.toMatch(/openPanel\('difficulty'\)/);
    expect(ui).toMatch(/case 'new': this\.hooks\.sound\('confirm'\); this\.hooks\.activate\('new'\)/);
  });
});

describe('pause menu: a picture for every camera look and light', () => {
  const pm = readFileSync(resolve(root, 'src/ui/PauseMenu.ts'), 'utf8');
  for (const name of ['documentary', 'bodycam', 'dusk', 'night', 'blackout']) {
    it(`${name}: offered on the card, and its picture ships with the game`, () => {
      expect(pm).toContain(`['${name}', `);
      const f = resolve(root, 'public/ui/previews', name + '.jpg');
      expect(existsSync(f), f).toBe(true);
      const b = readFileSync(f); expect(b[0]).toBe(0xff); expect(b[1]).toBe(0xd8);           // a JPEG
      expect(b.length).toBeLessThan(80_000);                                                 // small enough to load at once with the card
    });
  }
});


describe('pause menu: the Bodycam fish-eye slider', () => {
  const s = defaultSettings(), g = { postProcessIntensity: 100 };
  const body = (fisheye?: number) => lensParamsFor({ ...s.camera, preset: 'bodycam', intensity: 100, fisheye }, g);
  it('100 % is the look it had before (and an old save with no value gets 100 %)', () => {
    expect(s.camera.fisheye).toBe(100);
    expect(body(100).distortion).toBeCloseTo(body(undefined).distortion, 9);
    expect(body(100).distortion).toBeCloseTo(0.52, 9);
    expect(validateSettings({ camera: {} }).camera.fisheye).toBe(100);
  });
  it('scales only the curve: 0 is a straight lens, the top bends half as much again; the frame grows to fill the corners', () => {
    expect(body(0).distortion).toBe(0); expect(body(0).overscan).toBe(1);
    expect(body(FISHEYE_MAX).distortion).toBeCloseTo(0.52 * FISHEYE_MAX / 100, 9);
    expect(body(FISHEYE_MAX).overscan).toBeGreaterThan(body(100).overscan);
    expect(body(50).fovDeg).toBe(body(150).fovDeg);                                       // the field of view is the preset's; only the bend changes
    expect(body(50).vignette).toBe(body(150).vignette);
  });
  it('leaves the Documentary camera alone', () => {
    const doc = (fisheye: number) => lensParamsFor({ ...s.camera, preset: 'documentary', intensity: 100, fisheye }, g).distortion;
    expect(doc(0)).toBe(doc(150));
  });
  it('is saved within its range', () => {
    expect(validateSettings({ camera: { fisheye: 999 } }).camera.fisheye).toBe(FISHEYE_MAX);
    expect(validateSettings({ camera: { fisheye: -4 } }).camera.fisheye).toBe(0);
    expect(validateSettings({ camera: { fisheye: 'x' } }).camera.fisheye).toBe(100);
    expect(validateSettings({ camera: { fisheye: 65 } }).camera.fisheye).toBe(65);
  });
});
