/**
 * The saved run behind CONTINUE: where you were standing (and facing), where this run began, the lit house you were making for, the difficulty and who you were.
 * Pure and hand-validated like Settings (no DOM, no three.js, unit-tested): a stored value that is missing, damaged or from another city is "no saved game",
 * never an exception. One run is kept; NEW GAME's first save replaces it, and reaching the lit house ends it.
 *
 * Not saved on purpose: her (where she is, the cuts you have taken). CONTINUE puts you back in the street with the hunt starting over around you, as a new
 * visit to the same run. Time of day and every other option are settings and are already kept on their own.
 */
import type { Difficulty } from './Settings';
import { level } from '../hunt/difficulty';
import { protagonist } from '../player/protagonists';

export const SAVE_KEY = 'neverending.save';
/** Set just before the page reloads for BACK TO MAIN MENU, so the next load goes straight to the menu instead of playing the opening again. */
export const BACK_TO_MENU_KEY = 'neverending.backToMenu';
/** While you play, the run is written this often (s), and also at once when the game pauses or the page is hidden. */
export const SAVE_EVERY = 5;

export interface SaveStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void }
export interface SavedPlace { x: number; z: number; yaw: number; pitch: number }
export interface SavedHome { x: number; z: number; yaw: number }
/** The lit house (the hunt's SafeHouse, as plain data). */
export interface SavedGoal { x: number; z: number; variant: number; house: { x: number; y: number; z: number; yaw: number } }
export interface SavedRun {
  version: 1;
  /** Date.now() when it was written */ savedAt: number;
  /** the city's seed (0 for the Lab street): a run from another city is not offered */ seed: number;
  place: SavedPlace;
  home: SavedHome;
  goal: SavedGoal | null;
  difficulty: Difficulty;
  /** a protagonist id (player/protagonists.ts) */ protagonist: string;
  /** who was hunting (hunt/hollow.ts); older saves have none: the Huntress */ antagonist?: 'huntress' | 'hollow';
}

const LIMIT = 1e6;   // metres: anything further out is damage, not a place
const fin = (v: unknown, lim = LIMIT): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const rec = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const DIFFS: readonly Difficulty[] = ['easy', 'normal', 'difficult', 'extreme'];

/** A complete SavedRun, or null if any part of it is missing or out of shape. Unlike Settings nothing is defaulted: half a run is no run. */
export function validateRun(raw: unknown): SavedRun | null {
  const r = rec(raw); if (!r || r['version'] !== 1) return null;
  const p = rec(r['place']), h = rec(r['home']);
  if (!p || !fin(p['x']) || !fin(p['z']) || !fin(p['yaw'], 1e4) || !fin(p['pitch'], 2)) return null;
  if (!h || !fin(h['x']) || !fin(h['z']) || !fin(h['yaw'], 1e4)) return null;
  if (!fin(r['savedAt'], Number.MAX_SAFE_INTEGER) || !fin(r['seed'], Number.MAX_SAFE_INTEGER)) return null;
  const d = r['difficulty']; if (typeof d !== 'string' || !(DIFFS as readonly string[]).includes(d)) return null;
  const who = r['protagonist']; if (typeof who !== 'string' || !who || who.length > 64) return null;
  let goal: SavedGoal | null = null;
  if (r['goal'] !== null && r['goal'] !== undefined) {
    const g = rec(r['goal']), gh = rec(g?.['house']);
    if (!g || !gh || !fin(g['x']) || !fin(g['z']) || !Number.isInteger(g['variant']) || (g['variant'] as number) < 0 || !fin(gh['x']) || !fin(gh['y'], 1e4) || !fin(gh['z']) || !fin(gh['yaw'], 1e4)) return null;
    goal = { x: g['x'] as number, z: g['z'] as number, variant: g['variant'] as number, house: { x: gh['x'] as number, y: gh['y'] as number, z: gh['z'] as number, yaw: gh['yaw'] as number } };
  }
  return {
    version: 1, savedAt: r['savedAt'] as number, seed: r['seed'] as number,
    place: { x: p['x'] as number, z: p['z'] as number, yaw: p['yaw'] as number, pitch: p['pitch'] as number },
    home: { x: h['x'] as number, z: h['z'] as number, yaw: h['yaw'] as number },
    goal, difficulty: d as Difficulty, protagonist: who, ...(r['antagonist'] === 'hollow' ? { antagonist: 'hollow' as const } : {}),
  };
}

/** The saved run, if there is one for this city (`seed`). Never throws. */
export function loadRun(storage: SaveStorage | null, seed: number): SavedRun | null {
  if (!storage) return null;
  try { const s = storage.getItem(SAVE_KEY); if (!s) return null; const run = validateRun(JSON.parse(s)); return run && run.seed === seed ? run : null; }
  catch { return null; }
}
/** Write the run; false if the browser refused (private mode, full storage). */
export function saveRun(storage: SaveStorage | null, run: SavedRun): boolean {
  if (!storage) return false;
  try { storage.setItem(SAVE_KEY, JSON.stringify(run)); return true; } catch { return false; }
}
export function clearRun(storage: SaveStorage | null): void {
  try { if (storage?.removeItem) storage.removeItem(SAVE_KEY); else storage?.setItem(SAVE_KEY, ''); } catch { /* nothing to do */ }
}

/** BACK TO MAIN MENU: mark the reload, and on the next load take the mark (once). */
export function markBackToMenu(storage: SaveStorage | null): void { try { storage?.setItem(BACK_TO_MENU_KEY, '1'); } catch { /* the opening simply plays again */ } }
export function takeBackToMenu(storage: SaveStorage | null): boolean {
  try {
    if (!storage || storage.getItem(BACK_TO_MENU_KEY) !== '1') return false;
    if (storage.removeItem) storage.removeItem(BACK_TO_MENU_KEY); else storage.setItem(BACK_TO_MENU_KEY, '');
    return true;
  } catch { return false; }
}

/** Where the game stands, as far as saving is concerned. */
export interface SaveMoment {
  /** NEW GAME's hand-over is finished: the player has the street */ handedOver: boolean;
  /** play mode is on (not the lab camera) */ active: boolean;
  /** you are playing as her (the studio's "Play as her"): that is not your run */ asHer: boolean;
  /** the hunt's state ('capture' and 'dead' are not saved: you would come back already caught) */ huntState: string | null;
  /** inside the lit house: the run is over */ won: boolean;
}
/** May the run be written now? (Pausing is no bar: the pause and BACK TO MAIN MENU are the moments that matter most.) */
export const canSave = (m: SaveMoment): boolean => m.handedOver && m.active && !m.asHer && !m.won && m.huntState !== 'capture' && m.huntState !== 'dead';

/** How long ago, in plain words. */
export function ago(ms: number): string {
  const s = Math.max(0, ms) / 1000; if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
}
/** The line beside CONTINUE in the menu: "Normal · The Survivor · 5 min ago". */
export const describeRun = (run: SavedRun, now: number): string => `${level(run.difficulty).name} · ${protagonist(run.protagonist).name} · ${ago(now - run.savedAt)}`;
