import { describe, expect, it } from 'vitest';
import { MIX, MusicPlan, PACE, type MusicInput } from '../../src/audio/MusicPlan';
import { MUSIC_TRACKS } from '../../src/audio/music.data';

const calm: MusicInput = { fear: 0, state: 'dormant', safe: false };
const run = (p: MusicPlan, i: MusicInput, seconds: number, dt = 0.1) => { let m = p.mix; for (let t = 0; t < seconds; t += dt) m = p.update(i, dt); return { ...m }; };

describe('music plan (rules in docs/EXPANSION/RE_REFERENCES.md, "Music")', () => {
  it('exploring has a soft bed the whole time, after a few calm seconds', () => {
    const p = new MusicPlan(() => 0.5, 3);
    expect(run(p, calm, PACE.settle - 1).explore).toBe(0);                              // a moment to settle
    expect(run(p, calm, 30).explore).toBeGreaterThan(MIX.explore * 0.9);                // then the bed is in
    expect(MIX.explore).toBeLessThan(MIX.tension * 0.75);                               // and it is soft: under the tension layer
    let quietest = 1; for (let t = 0; t < 600; t += 1) quietest = Math.min(quietest, run(p, calm, 1).explore);
    expect(quietest).toBeLessThan(MIX.explore * 0.5); expect(quietest).toBeGreaterThan(0);   // a breath between beds, never long silence
  });
  it('after a bed and its breath the next bed comes in, and they cross over', () => {
    const p = new MusicPlan(() => 0, 3); run(p, calm, PACE.settle + 1); const first = p.mix.exploreTrack;
    run(p, calm, PACE.bedMin + PACE.breathMin + 1); expect(p.mix.exploreTrack).not.toBe(first);
    expect(p.mix.exploreLevels[first]).toBeGreaterThan(0);                              // the old one is still fading as the new one rises
    run(p, calm, 60); expect(p.mix.exploreLevels[first]).toBeLessThan(0.01); expect(p.mix.exploreLevels[p.mix.exploreTrack]).toBeGreaterThan(MIX.explore * 0.9);
  });
  it('tension rises quickly with her closeness and stops the drone', () => {
    const p = new MusicPlan(() => 0, 3); run(p, calm, 30);
    const far = run(p, { fear: 0.2, state: 'stalk', safe: false }, 4), near = run(p, { fear: 0.9, state: 'stalk', safe: false }, 4);
    expect(far.tension).toBeGreaterThan(0.2); expect(near.tension).toBeGreaterThan(far.tension); expect(near.explore).toBeLessThan(0.05);
    expect(run(p, calm, 40).explore).toBeGreaterThan(MIX.explore * 0.9);              // and once she has gone, it comes back
  });
  it('the charge steps the music back for the saw', () => {
    const p = new MusicPlan(); const stalk = run(p, { fear: 0.9, state: 'stalk', safe: false }, 6).tension;
    expect(run(p, { fear: 1, state: 'charge', safe: false }, 6).tension).toBeLessThan(stalk * 0.6);
  });
  it('when she gives up it falls to silence fast, and her search has its own layer', () => {
    const p = new MusicPlan(); run(p, { fear: 0.8, state: 'stalk', safe: false }, 6);
    expect(run(p, { fear: 0.3, state: 'search', safe: false }, 15).hunt).toBeGreaterThan(MIX.hunt * 0.7);
    run(p, { fear: 0.8, state: 'stalk', safe: false }, 6); expect(run(p, { fear: 0.1, state: 'leave', safe: false }, 10).tension).toBeLessThan(0.05);
  });
  it('the lit house has its theme, and never while she is about', () => {
    const p = new MusicPlan(); expect(run(p, { fear: 0, state: 'dormant', safe: true }, 30).safe).toBeGreaterThan(MIX.safe * 0.9);
    expect(run(p, { fear: 0.6, state: 'stalk', safe: true }, 60).safe).toBeLessThan(0.01);
  });
  it('a cue ducks the loops', () => {
    const p = new MusicPlan(); const t = run(p, { fear: 0.9, state: 'stalk', safe: false }, 6).tension; p.cueOn = true;
    expect(run(p, { fear: 0.9, state: 'stalk', safe: false }, 10).tension).toBeLessThan(t * MIX.duckForCue + 0.02);
  });
  it('every role the plan plays has a track', () => {
    const roles = new Set(Object.values(MUSIC_TRACKS).map((t) => t.role));
    for (const r of ['explore', 'safe', 'tension', 'hunt', 'story', 'prologue', 'menu']) expect(roles.has(r as never), r).toBe(true);
    for (const [id, t] of Object.entries(MUSIC_TRACKS)) expect(t.duration, id).toBeGreaterThan(30);
  });
});
