import { describe, expect, it } from 'vitest';
import { Chatter, LINES, reading, type Cue, type Line, type Scene } from '../../src/player/dialogue';

const calm: Scene = { speed: 1.5, sprinting: false, torch: true, hunt: null, goal: null };
const her = (o: Partial<NonNullable<Scene['hunt']>>): NonNullable<Scene['hunt']> => ({ state: 'observe', seen: false, distance: 30, wounds: 0, ...o });
/** run for `seconds`, returning what was said and when */
function play(c: Chatter, scene: Scene, seconds: number): Array<Line & { at: number }> {
  const said: Array<Line & { at: number }> = [];
  for (let i = 0; i < seconds * 10; i++) { const l = c.update(0.1, scene); if (l) said.push({ ...l, at: i / 10 }); }
  return said;
}
const cues = (lines: Line[]): Cue[] => lines.map((l) => l.cue);

describe('Chatter', () => {
  it('opens a run with a first thought, then thinks aloud now and then with room between', () => {
    const said = play(new Chatter(), calm, 180);
    expect(said[0]!.cue).toBe('start');
    expect(said.length).toBeGreaterThan(5); expect(said.length).toBeLessThan(14);
    for (let i = 1; i < said.length; i++) expect(said[i]!.at - said[i - 1]!.at).toBeGreaterThan(8);
    expect(cues(said.slice(1)).every((c) => c === 'walking')).toBe(true);
  });
  it('never says the same line twice running, and uses a whole set before repeating', () => {
    const texts = play(new Chatter(), calm, 900).filter((l) => l.cue === 'walking').map((l) => l.text);
    for (let i = 1; i < texts.length; i++) expect(texts[i]).not.toBe(texts[i - 1]);
    const n = LINES.walking.lines.length; expect(texts.length).toBeGreaterThan(n); expect(new Set(texts.slice(0, n)).size).toBe(n);
  });
  it('speaks up about standing still once, not again and again', () => {
    const said = play(new Chatter(), { ...calm, speed: 0 }, 60);
    expect(cues(said).filter((c) => c === 'standing').length).toBeLessThanOrEqual(2);
    expect(cues(said)).toContain('standing');
  });
  it('answers the torch going out, but not a flick of it', () => {
    const c = new Chatter(); play(c, calm, 5);
    expect(play(c, { ...calm, torch: false }, 0.5)).toHaveLength(0); expect(play(c, calm, 8)).toHaveLength(0);
    expect(cues(play(c, { ...calm, torch: false }, 4))).toContain('dark');
  });
  it('says who is that when she is first seen, once', () => {
    const c = new Chatter(); play(c, calm, 6);
    const said = play(c, { ...calm, hunt: her({ seen: true }) }, 8);
    expect(cues(said).filter((q) => q === 'seen')).toHaveLength(1);
    expect(cues(play(c, { ...calm, hunt: her({ seen: false }) }, 5)).includes('seen')).toBe(false);
    expect(cues(play(c, { ...calm, hunt: her({ seen: true }) }, 5)).includes('seen')).toBe(false);
  });
  it('breaks in at once when she charges and when she cuts, and she shouts after', () => {
    const c = new Chatter(); play(c, calm, 6);
    const charge = play(c, { ...calm, hunt: her({ state: 'charge', distance: 9 }) }, 7);
    expect(charge[0]!.cue).toBe('chased'); expect(charge[0]!.at).toBeLessThan(0.3);
    expect(charge.some((l) => l.cue === 'coming' && l.who === 'her')).toBe(true);
    const cut = play(c, { ...calm, hunt: her({ state: 'attack', distance: 1.5, wounds: 1 }) }, 2);
    expect(cut[0]!.cue).toBe('wounded');
  });
  it('she whispers only while she watches and follows from near enough', () => {
    const c = new Chatter(); play(c, calm, 6);
    const near = play(c, { ...calm, hunt: her({ state: 'stalk', distance: 18 }) }, 60);
    expect(near.filter((l) => l.who === 'her').length).toBeGreaterThan(2);
    expect(near.some((l) => l.cue === 'walking')).toBe(false);
    expect(play(c, { ...calm, hunt: her({ state: 'stalk', distance: 70 }) }, 60)).toHaveLength(0);
  });
  it('notices when she is gone, and when the lit house is close', () => {
    const c = new Chatter(); play(c, calm, 6); play(c, { ...calm, hunt: her({ state: 'charge', distance: 8 }) }, 6);
    expect(cues(play(c, { ...calm, hunt: her({ state: 'search', distance: 25 }) }, 12))).toEqual(expect.arrayContaining(['lost', 'searching']));
    expect(cues(play(c, { ...calm, goal: 20 }, 12))).toContain('goal');
  });
  it('starts over with a different first thought after being caught', () => {
    const c = new Chatter(); play(c, calm, 6); c.restart(true);
    expect(play(c, calm, 6)[0]!.cue).toBe('again');
  });
  it('playing as the Huntress, the one hunted cries out as things change', () => {
    const c = new Chatter(); const said: Line[] = [];
    for (const s of ['walk', 'look', 'look', 'run', 'hide'] as const) for (let i = 0; i < 30; i++) { const l = c.hunted(0.1, s); if (l) said.push(l); }
    expect(cues(said)).toEqual(['noticed', 'fleeing', 'hiding']); expect(said.every((l) => l.who === 'them')).toBe(true);
  });
  it('keeps longer lines up longer', () => {
    expect(reading('Run!')).toBeLessThan(reading('That mailbox. I already passed that mailbox.'));
    for (const set of Object.values(LINES)) for (const t of set.lines) { expect(reading(t)).toBeLessThanOrEqual(5.2); expect(t.length).toBeLessThan(60); }
  });
});
