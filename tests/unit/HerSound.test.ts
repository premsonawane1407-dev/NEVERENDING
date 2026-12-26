import { describe, expect, it } from 'vitest';
import { HER, HER_BANKS, HUM, HerVoice, ON_ENTER, herStepBank } from '../../src/audio/her/HerVoice';
import { STING, STING_BANKS, stingDb } from '../../src/audio/her/Stinger';
import { LANDS, THING_BANKS } from '../../src/audio/her/ThingSounds';
import { SFX_BANKS } from '../../src/audio/sfx.data';
import { mulberry32 } from '../../src/audio/rng';
import type { Mind } from '../../src/hunt/Perception';

const run = (v: HerVoice, mind: Mind, seconds: number, distance = 10, quiet = 0, dt = 0.05) => { const got: string[] = []; for (let t = 0; t < seconds; t += dt) for (const c of v.update(dt, mind, distance, quiet)) got.push(c.bank); return got; };

describe('her sounds (audio/her)', () => {
  it('every bank she, the stings and the thrown things use is built', () => {
    for (const b of [...HER_BANKS, ...STING_BANKS, ...THING_BANKS, 'creak', 'her_sob']) expect(SFX_BANKS[b]?.clips.length ?? 0, b).toBeGreaterThan(0);
    for (const list of Object.values(LANDS)) for (const [b] of list) expect(THING_BANKS).toContain(b);
  });
  it('silent while dormant; a slow breath every few seconds when she wanders; panting in time when she runs', () => {
    expect(run(new HerVoice(mulberry32(1)), 'dormant', 60)).toHaveLength(0);
    const wander = run(new HerVoice(mulberry32(2)), 'wandering', 60);
    expect(wander.length).toBeGreaterThan(60 / HER.wandering!.every[1] - 2); expect(wander.length).toBeLessThan(60 / HER.wandering!.every[0] + 2);
    const v = new HerVoice(mulberry32(3)); run(v, 'wandering', 5); const chase = run(v, 'pursuing', 10);
    expect(chase[0]).toBe('her_growl'); expect(chase.filter((b) => b === 'her_pant').length).toBeGreaterThan(10);
  });
  it('each state sounds like what she is doing', () => {
    const v = new HerVoice(mulberry32(4)); run(v, 'patrol', 5);
    expect(run(v, 'suspicious', 20)).toContain('her_sniff');
    expect(run(v, 'recovering', 3)[0]).toBe('her_pain');
    expect(run(v, 'lostTarget', 3)[0]).toBe(ON_ENTER.lostTarget!.bank);
    expect(run(v, 'cooldown', 3)[0]).toBe('her_sigh');
    expect(new Set(run(v, 'stalking', 60))).toContain('her_hiss');
  });
  it('she hums only far off, wandering, after she has known nothing for a while, and rarely', () => {
    expect(run(new HerVoice(mulberry32(5)), 'wandering', 600, 20, 0)).not.toContain('her_hum');
    expect(run(new HerVoice(mulberry32(5)), 'wandering', 600, 5, 999)).not.toContain('her_hum');
    const hums = run(new HerVoice(mulberry32(5)), 'wandering', 1200, 20, 999).filter((b) => b === 'her_hum').length;
    expect(hums).toBeGreaterThan(0); expect(hums).toBeLessThanOrEqual(1200 / HUM.cool + 1);
  });
  it('her feet by the ground under her', () => {
    expect(herStepBank('wood')).toBe('her_step_wood'); expect(herStepBank('grass')).toBe('her_step_soft'); expect(herStepBank('asphalt')).toBe('her_step_wet'); expect(herStepBank('tile')).toBe('her_step_wet');
  });
  it('stings close together come down 3 dB each, to 9 dB down; the small one is quieter still', () => {
    expect(stingDb('seen', 0)).toBe(STING.db.seen); expect(stingDb('seen', 1)).toBe(STING.db.seen - 3); expect(stingDb('seen', 7)).toBe(STING.db.seen + STING.floor);
    expect(stingDb('again', 0)).toBeLessThan(stingDb('seen', 0));
  });
});
