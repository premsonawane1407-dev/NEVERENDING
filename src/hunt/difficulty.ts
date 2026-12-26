/** Easy to Extreme: how she differs. Normal is HUNT_DEFAULTS. For scale, you sprint at about 3.5 m/s. */
import type { Difficulty } from '../core/Settings';
import type { HuntConfig } from './Hunt';

export interface Level { id: Difficulty; name: string; line: string; tune: Partial<HuntConfig> }

export const LEVELS: readonly Level[] = [
  { id: 'easy', name: 'Easy', line: 'Slow to find you. Three cuts.', tune: {
    walk: 1.0, sprint: 3.4, lurch: 1.4, sprintFor: 3.5, lurchFor: 2.2, hitsToKill: 3, windup: 0.75, strikeAt: 1.0, reach: 1.8, hitReach: 2.0, sight: 0.8,
    hearRun: 11, hearWalk: 3, searchFor: 14, returnMin: 40, returnMax: 70, chargeWithin: 10, chargeRunnerWithin: 18, patience: 14, meetGrace: 4, loseSightAfter: 1.1,
    shotStun: 3.5, withdrawWithin: 20, shotCarry: 300 } },
  { id: 'normal', name: 'Normal', line: 'The hunt as it is meant. Two cuts.', tune: {} },
  { id: 'difficult', name: 'Difficult', line: 'Hears more, gives up less.', tune: {
    walk: 1.35, sprint: 4.45, lurch: 1.95, sight: 1.15,
    hearRun: 20, hearWalk: 7, searchFor: 30, returnMin: 18, returnMax: 35, chargeWithin: 16, patience: 8, meetGrace: 1.8, loseSightAfter: 2.2,
    shotStun: 2.5, withdrawWithin: 10, shotCarry: 1200 } },
  { id: 'extreme', name: 'Extreme', line: 'One cut.', tune: {
    walk: 1.5, sprint: 4.9, lurch: 2.3, sprintFor: 6, lurchFor: 1.2, hitsToKill: 1, windup: 0.45, strikeAt: 0.65, sight: 1.3,
    hearRun: 26, hearWalk: 10, searchFor: 45, returnMin: 10, returnMax: 22, chargeWithin: 20, chargeRunnerWithin: 32, patience: 6, meetGrace: 1.0, loseSightAfter: 3,
    shotStun: 2, withdrawWithin: 0, shotCarry: 1200 } },
];

/**
 * The revolver by difficulty (GUN_PLAN.md, "Difficulty"): rounds in the gun when it is found (the loose rounds come with the story, G6), and how much
 * of the aim's wander there is. Her side (the stun, the withdrawal, how far the shot carries) is in each level's `tune` above.
 */
export const GUN_BY_LEVEL: Readonly<Record<Difficulty, { inGun: number; loose: number; sway: number }>> = {
  easy: { inGun: 2, loose: 3, sway: 0.8 }, normal: { inGun: 2, loose: 1, sway: 1 }, difficult: { inGun: 2, loose: 0, sway: 1 }, extreme: { inGun: 1, loose: 0, sway: 1.2 },
};

export const level = (id: Difficulty): Level => LEVELS.find((l) => l.id === id) ?? LEVELS[1]!;

/** One step easier (dir -1) or harder (+1) from `id`, for the main menu's corner and its arrow keys. It stops at the ends (null) rather than wrapping from Extreme to Easy. */
export const stepLevel = (id: Difficulty, dir: 1 | -1): Difficulty | null => {
  const i = LEVELS.findIndex((l) => l.id === id), k = (i < 0 ? 1 : i) + dir;
  return k < 0 || k >= LEVELS.length ? null : LEVELS[k]!.id;
};
