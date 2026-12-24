import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Flashlight } from '../../src/fx/Flashlight';
import { SOUND_NAMES, TORCH_CLICK_AT } from '../../src/audio/synth';
import { CONTACT, FLICKER, REACH, beamAt, reachAt } from '../../src/menu/NewGameSequence';

describe('the torch coming on in NEW GAME: sound, flicker and light agree', () => {
  it('the click\'s second stage and its two ticks fall on the moments the beam comes on and dips', () => {
    expect(TORCH_CLICK_AT.contact).toBe(CONTACT);
    // the beam's two dips: the moments it drops below 0.5 of the level before it (the first is 0.62 -> 0.24, the second 0.78 -> 0.46)
    const dips: number[] = []; let prev = 0; for (let t = 3.5; t < 4.2; t += 0.0005) { const b = beamAt(t, false); if (b < prev - 0.2) dips.push(t - 3.5); prev = b; }
    expect(dips).toHaveLength(2); TORCH_CLICK_AT.ticks.forEach((at, i) => expect(Math.abs(dips[i]! - at)).toBeLessThan(0.004));
    expect(FLICKER[0]![0]).toBe(CONTACT);
  });
  it('torchClick is one of the sounds the audio tools render and measure', () => { expect(SOUND_NAMES).toContain('torchClick'); });
});

describe('the flashlight follows gain and range, and is the ordinary torch at gain 1, range 70', () => {
  const cam = new PerspectiveCamera();
  it('writes strength = power x gain and the cut-off = range into the real light on every update', () => {
    const f = new Flashlight(); expect(f.gain).toBe(1); expect(f.range).toBe(70); f.update(cam, 0.01); expect(f.light.intensity).toBe(150); expect(f.light.distance).toBe(70);
    f.power = 65; f.update(cam, 0.01); expect(f.light.intensity).toBe(65);                                  // a preset (the blackout) sets the power
    f.gain = 0.4; f.range = 9; f.update(cam, 0.01); expect(f.light.intensity).toBeCloseTo(26, 9); expect(f.light.distance).toBe(9);
    f.gain = 0; f.update(cam, 0.01); expect(f.light.intensity).toBe(0);
  });
  it('NEW GAME ends on exactly the ordinary torch: gain 1, the full range', () => { expect(beamAt(7, false)).toBe(1); expect(reachAt(7)).toBeCloseTo(REACH.far, 6); expect(REACH.far).toBe(70); });
});
