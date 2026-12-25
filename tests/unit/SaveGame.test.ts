import { describe, expect, it } from 'vitest';
import {
  BACK_TO_MENU_KEY, SAVE_KEY, ago, canSave, clearRun, describeRun, loadRun, markBackToMenu, saveRun, takeBackToMenu, validateRun,
  type SaveMoment, type SaveStorage, type SavedRun,
} from '../../src/core/SaveGame';

const mem = (init: Record<string, string> = {}, removable = true): SaveStorage & { data: Record<string, string> } => {
  const data = { ...init };
  const s: SaveStorage & { data: Record<string, string> } = { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  if (removable) s.removeItem = (k) => { delete data[k]; };
  return s;
};
const SEED = 7001;
const run = (over: Partial<SavedRun> = {}): SavedRun => ({
  version: 1, savedAt: 1_766_650_000_000, seed: SEED,
  place: { x: 112.5, z: -48.25, yaw: 1.2, pitch: -0.1 }, home: { x: 4.4, z: 16, yaw: 0.3 },
  goal: { x: 260.1, z: -120.7, variant: 3, house: { x: 268, y: 1.24, z: -124, yaw: -1.57 } },
  difficulty: 'difficult', protagonist: 'daren', ...over,
});
const playing: SaveMoment = { handedOver: true, active: true, asHer: false, huntState: 'stalk', won: false };

describe('the saved run', () => {
  it('survives a save and a load exactly: place, start, lit house, difficulty and character', () => {
    const s = mem(); expect(saveRun(s, run())).toBe(true);
    expect(JSON.parse(s.data[SAVE_KEY]!)).toEqual(run());
    expect(loadRun(s, SEED)).toEqual(run());
  });
  it('a run without a lit house (no streets to choose one from) is still a run', () => {
    const s = mem(); saveRun(s, run({ goal: null })); expect(loadRun(s, SEED)?.goal).toBeNull();
  });
  it('nothing saved, or no storage at all, is "no saved game"', () => {
    expect(loadRun(mem(), SEED)).toBeNull(); expect(loadRun(null, SEED)).toBeNull(); expect(saveRun(null, run())).toBe(false);
  });
  it('a run from another city (another seed) is not offered', () => {
    const s = mem(); saveRun(s, run()); expect(loadRun(s, 42)).toBeNull(); expect(loadRun(s, SEED)).not.toBeNull();
  });
  it('damaged storage never throws and is "no saved game"', () => {
    for (const bad of ['{', 'null', '7', '"x"', '[]', '{}', JSON.stringify({ ...run(), version: 2 })]) expect(loadRun(mem({ [SAVE_KEY]: bad }), SEED), bad).toBeNull();
    const throwing: SaveStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadRun(throwing, SEED)).toBeNull(); expect(saveRun(throwing, run())).toBe(false); expect(() => clearRun(throwing)).not.toThrow();
  });
  it('half a run is no run: any missing or broken part refuses the whole', () => {
    const r = run() as unknown as Record<string, unknown>;
    const broken: unknown[] = [
      { ...r, place: undefined }, { ...r, place: { x: 1, z: 2, yaw: 0 } }, { ...r, place: { x: NaN, z: 2, yaw: 0, pitch: 0 } }, { ...r, place: { x: 1e9, z: 2, yaw: 0, pitch: 0 } },
      { ...r, home: null }, { ...r, difficulty: 'nightmare' }, { ...r, protagonist: '' }, { ...r, protagonist: 7 }, { ...r, seed: 'x' }, { ...r, savedAt: undefined },
      { ...r, goal: { x: 1, z: 2, variant: -1, house: { x: 0, y: 0, z: 0, yaw: 0 } } }, { ...r, goal: { x: 1, z: 2, variant: 1.5, house: { x: 0, y: 0, z: 0, yaw: 0 } } }, { ...r, goal: { x: 1, z: 2, variant: 0 } },
    ];
    for (const b of broken) expect(validateRun(b), JSON.stringify(b)).toBeNull();
    expect(validateRun(r)).toEqual(run());
  });
  it('keeps only what it knows (anything extra in storage is dropped)', () => {
    expect(validateRun({ ...run(), cheat: true, place: { ...run().place, extra: 1 } })).toEqual(run());
  });
  it('clearing ends the run, with or without removeItem', () => {
    for (const removable of [true, false]) { const s = mem({}, removable); saveRun(s, run()); clearRun(s); expect(loadRun(s, SEED)).toBeNull(); }
  });
});

describe('when the run may be written', () => {
  it('while you play, also when paused (pausing and going back to the menu are the moments that matter)', () => {
    expect(canSave(playing)).toBe(true); expect(canSave({ ...playing, huntState: null })).toBe(true);
  });
  it('not before the hand-over, not out of play, not as her, not caught or dead, not inside the lit house', () => {
    expect(canSave({ ...playing, handedOver: false })).toBe(false);
    expect(canSave({ ...playing, active: false })).toBe(false);
    expect(canSave({ ...playing, asHer: true })).toBe(false);
    expect(canSave({ ...playing, huntState: 'capture' })).toBe(false);
    expect(canSave({ ...playing, huntState: 'dead' })).toBe(false);
    expect(canSave({ ...playing, won: true })).toBe(false);
  });
});

describe('what CONTINUE says', () => {
  it('the difficulty, who you are and how long ago', () => {
    expect(describeRun(run(), run().savedAt + 5 * 60_000)).toBe('Difficult · Daren · 5 min ago');
    expect(describeRun(run({ difficulty: 'normal', protagonist: 'survivor' }), run().savedAt + 10_000)).toBe('Normal · The Survivor · just now');
  });
  it('a character who is no longer in the game shows as the one CONTINUE will give you', () => {
    expect(describeRun(run({ protagonist: 'soon-1' }), run().savedAt)).toMatch(/^Difficult · The Survivor · /);
  });
  it('time in plain words', () => {
    expect(ago(-5)).toBe('just now'); expect(ago(59_000)).toBe('just now'); expect(ago(60_000)).toBe('1 min ago'); expect(ago(3 * 3600_000 + 5)).toBe('3 h ago');
    expect(ago(25 * 3600_000)).toBe('yesterday'); expect(ago(3 * 86400_000)).toBe('3 days ago');
  });
});

describe('back to the main menu', () => {
  it('the mark is taken once, so only the reload it was set for skips the opening', () => {
    const s = mem(); expect(takeBackToMenu(s)).toBe(false); markBackToMenu(s); expect(s.data[BACK_TO_MENU_KEY]).toBe('1');
    expect(takeBackToMenu(s)).toBe(true); expect(takeBackToMenu(s)).toBe(false);
    const old = mem({}, false); markBackToMenu(old); expect(takeBackToMenu(old)).toBe(true); expect(takeBackToMenu(old)).toBe(false);
  });
  it('no session storage, or one that refuses, simply plays the opening again', () => {
    expect(takeBackToMenu(null)).toBe(false); expect(() => markBackToMenu(null)).not.toThrow();
    const throwing: SaveStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(takeBackToMenu(throwing)).toBe(false); expect(() => markBackToMenu(throwing)).not.toThrow();
  });
});
