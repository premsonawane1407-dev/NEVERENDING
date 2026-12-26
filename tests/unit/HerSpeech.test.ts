import { describe, expect, it } from 'vitest';
import { HerSpeech, LINE_BANK, PLEAD, SPEECH, SPEECH_BANKS, type Line } from '../../src/audio/her/HerSpeech';
import { HER_BANKS, HerVoice } from '../../src/audio/her/HerVoice';
import { SFX_BANKS } from '../../src/audio/sfx.data';
import { mulberry32 } from '../../src/audio/rng';
import type { Mind } from '../../src/hunt/Perception';

const say = (s: HerSpeech, mind: Mind, seconds: number, distance = 10, hidden = false, dt = 0.05): Line[] => { const out: Line[] = []; for (let t = 0; t < seconds; t += dt) { const l = s.update(dt, mind, distance, hidden); if (l) out.push(l); } return out; };

describe('her few words (audio/her/HerSpeech)', () => {
  it('every line is a built bank, loaded with her other sounds', () => {
    for (const b of SPEECH_BANKS) { expect(SFX_BANKS[b]?.clips.length ?? 0, b).toBeGreaterThan(0); expect(HER_BANKS).toContain(b); }
    for (const b of Object.values(LINE_BANK)) expect(SPEECH_BANKS).toContain(b);
  });
  it('searching, she asks where you are; hidden near her, she knows you are here; stalking, "don\'t be afraid"', () => {
    let n = 0; for (let seed = 1; seed <= 20; seed++) n += say(new HerSpeech(mulberry32(seed)), 'searching', 40).filter((l) => l === 'where').length;
    expect(n).toBeGreaterThan(12);
    let k = 0; for (let seed = 1; seed <= 20; seed++) k += say(new HerSpeech(mulberry32(seed)), 'searching', 30, 4, true).filter((l) => l === 'know').length;
    expect(k).toBeGreaterThan(14);
    let a = 0; for (let seed = 1; seed <= 20; seed++) a += say(new HerSpeech(mulberry32(seed)), 'stalking', 30, 5).filter((l) => l === 'afraid').length;
    expect(a).toBeGreaterThan(10);
  });
  it('never in the charge, the attack, dormant or too far or too close; hidden she never asks where you are', () => {
    for (const m of ['pursuing', 'attacking', 'recovering', 'dormant', 'wandering', 'patrol'] as Mind[]) expect(say(new HerSpeech(mulberry32(3)), m, 120)).toHaveLength(0);
    expect(say(new HerSpeech(mulberry32(4)), 'searching', 120, 30)).toHaveLength(0);
    expect(say(new HerSpeech(mulberry32(5)), 'searching', 120, 2)).toHaveLength(0);
    expect(say(new HerSpeech(mulberry32(6)), 'searching', 120, 10, true)).not.toContain('where');
  });
  it('sparse: each line once a hunt, at most two a hunt, none within the cool-down; she may speak again next hunt', () => {
    let again = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const s = new HerSpeech(mulberry32(seed)), got: Array<[number, Line]> = []; let t = 0;
      const run = (mind: Mind, secs: number, d = 8, hidden = false) => { for (let u = 0; u < secs; u += 0.05, t += 0.05) { const l = s.update(0.05, mind, d, hidden); if (l) got.push([t, l]); } };
      run('stalking', 30, 5); run('searching', 200); run('lostTarget', 60, 10); run('searching', 200, 5, true);
      expect(got.length).toBeLessThanOrEqual(SPEECH.perHunt);
      expect(new Set(got.map(([, l]) => l)).size).toBe(got.length);
      for (let i = 1; i < got.length; i++) expect(got[i]![0] - got[i - 1]![0]).toBeGreaterThanOrEqual(SPEECH.cool);
      const before = got.length; run('cooldown', 5); run('dormant', 100); run('stalking', 30, 5); run('searching', 60);
      again += got.length - before;                                                        // a new hunt: she can speak again
    }
    expect(again).toBeGreaterThan(8);
  });
  it('her voice says the line in place of a breath, and the breath waits after it', () => {
    const v = new HerVoice(mulberry32(9)); const got: string[] = [];
    for (let t = 0; t < 40; t += 0.05) for (const c of v.update(0.05, 'searching', 9, 0)) got.push(c.bank);
    const i = got.indexOf(LINE_BANK.where); expect(i).toBeGreaterThanOrEqual(0); expect(v.speech.said.where).toBe(1);
  });
  it('her pleading in the weeping is rare', () => { expect(PLEAD.one).toBeGreaterThanOrEqual(3); expect(PLEAD.cool).toBeGreaterThanOrEqual(15); });
});
