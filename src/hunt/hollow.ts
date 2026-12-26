/**
 * The Hollow as a hunter (docs/PREPRODUCTION/HOLLOW_CONCEPT.md section 5; the references are in docs/CHARACTER_REALISM/HOLLOW_MODEL.md): the same senses,
 * memory and search as the Huntress (Hunt.ts), with what is his own:
 *   - no saw: nothing to start, nothing that revs (he is announced by what is missing: the street goes quiet round him)
 *   - observing: still; stalking: slow testing steps (0.9-1.3 m/s, the pace uneven); hunting: leaning in, 3-4 m/s that comes in pulses (2-3 Hz)
 *   - the Unnatural Pause while he stalks and is looked at, with its cooldown, its random skip and its hard cap (stared at to the end within 12 m, he comes)
 *   - the attack: the long arm first, the last ~3 m closed in about a quarter of a second, and one grab is the end (a capture, not cuts)
 * Who hunts is chosen in the Antagonists studio (Settings `play.antagonist`).
 */
import { HUNT_DEFAULTS, type HuntConfig } from './Hunt';

export type AntagonistId = 'huntress' | 'hollow';
export const ANTAGONISTS: readonly AntagonistId[] = ['huntress', 'hollow'];
export const asAntagonist = (v: unknown): AntagonistId => (v === 'hollow' ? 'hollow' : 'huntress');

/** the model the hunt shows for him (tools/characters/hollow.mjs) and his height, for whatever has to look at him */
export const HOLLOW_MODEL = 'hollow', HOLLOW_HEIGHT = 2.65;

/**
 * His numbers over a difficulty's: the speeds keep the difficulty's share of Normal (a Difficult Hollow is quicker than a Normal one), what is his in kind is fixed.
 */
export function hollowHunt(tune: Partial<HuntConfig>): Partial<HuntConfig> {
  const d = HUNT_DEFAULTS, k = (key: 'walk' | 'sprint' | 'searchWalk'): number => (tune[key] ?? d[key]) / d[key];
  return {
    noSaw: 1, pauseMin: 2, pauseMax: 6, pauseCoolMin: 20, pauseCoolMax: 40, pauseSkip: 0.35, pauseBreak: 12,
    walk: 1.1 * k('walk'), wanderWalk: 0.95, patrolWalk: 0.95, searchWalk: 1.25 * k('searchWalk'), leaveWalk: 1.0, investigateWalk: 1.2, investigateRun: 2.6 * k('sprint'),
    sprint: 3.5 * k('sprint'), burstHz: 2.5, lurch: 3.0, sprintFor: 9, lurchFor: 0.01,
    reach: 2.5, hitReach: 2.75, windup: 0.18, strikeAt: 0.26, lunge: 11, hitsToKill: 1, captureFor: 2.8,
    seenToStart: 2.2, observeMax: 14, startWhenWithin: 14,
  };
}
