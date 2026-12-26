/**
 * Your own feet (the sound brief of 2026-12-26, part 2): which recordings a footstep is made of, from the ground, the gait and the foot. Pure (no Web Audio):
 * `planStep` and friends return layers that PlayerSound plays from the recorded banks (tools/assets/sfx.json, SfxBank).
 *
 * How it is built, and why (references in docs/EXPANSION/STAGE5_SOUND.md, "Footsteps"):
 *  - one recording per surface and gait, picked with no repeat, each varied a little in pitch (+-4 %) and level (+-1.5 dB): game Foley practice (Stevens and
 *    Raybould 2011; the footstep systems of The Last of Us and Resident Evil 2 (2019) layer a surface "body" with sweeteners such as grit and cloth);
 *  - the gait changes the recording, not only its level: running and sprinting use takes of running (a heavier heel, a shorter roll; walking speeds of
 *    1.2 - 1.6 m/s and running from about 2.5 m/s are different movements: Nilsson and Thorstensson 1989), creeping uses a take of soft rubber soles set down
 *    slowly, much quieter and duller (Thief and Hitman: crouching is the quiet way to move);
 *  - left and right differ a touch (the two feet never land exactly the same: a fixed 1.5 % pitch offset) and sit either side of the body;
 *  - walking backwards the toe lands first, then the heel;
 *  - sweeteners: a little grit under the sole on the road, leaves on soft ground, cloth on most steps (always when running), a hollow board now and then indoors
 *    (a house floor is boards over joists, not a slab).
 */
import type { Rng } from '../rng';

export type StepSurface = 'asphalt' | 'concrete' | 'grass' | 'dirt' | 'wood' | 'tile' | 'carpet' | 'metal';
export type Gait = 'sneak' | 'walk' | 'run' | 'sprint';
export interface StepLayer { bank: string; /** s after the foot lands */ delay: number; /** linear */ gain: number; rate: number; /** low-pass (Hz), for a softer contact */ lowpass?: number; /** high-pass (Hz), for grit and toe scuffs */ highpass?: number; /** cut short (s) */ length?: number; skip?: number }

export const FOOTSTEPS = {
  /** walking speed of the body (m/s, PlayerController walkSpeed) and the speed above which it is a run */ walk: 1.55, run: 2.3,
  /** crouched at least this much (0 standing .. 1 down) is creeping */ sneak: 0.45,
  /** level of each gait against a walk (dB) */ gaitDb: { sneak: -13, walk: 0, run: 3, sprint: 4.5 } as Record<Gait, number>,
  /** creeping: the sole meets the floor slowly, so the click of the contact is gone: low-passed here (Hz) */ sneakLowpass: 2400,
  /** pitch: random spread (+-), the second foot's offset, and how much lower a sprint's heavier landings are */ spread: 0.04, footOffset: 0.985, sprintRate: 0.97,
  /** level spread (dB, +-) */ levelSpread: 1.5,
  /** how often each sweetener is added, and how loud (dB against the step) */
  grit: { chance: 0.3, db: -15, highpass: 2600, length: 0.12 }, leaves: { grass: 0.15, dirt: 0.35, db: -11 },
  cloth: { chance: { sneak: 0.55, walk: 0.35, run: 0.8, sprint: 1 } as Record<Gait, number>, db: { sneak: -3, walk: -5, run: 0, sprint: 2 } as Record<Gait, number> },
  hollow: { chance: 0.25, db: -4 },
  /** carpet: the pile takes the click of the heel (a low-pass) and most of the level */ carpet: { lowpass: 2200, db: -5 },
  /** broken glass under the sole: every step crunches, louder at a run; creeping still crunches, but less */ glass: { db: { sneak: -6, walk: 0, run: 3, sprint: 4 } as Record<Gait, number> },
  /** a wet road or walk (Weather.wet above `from`): the sole slaps the film of water, a short splash over the step, louder at a run */ wet: { from: 0.45, db: { sneak: -16, walk: -8, run: -4, sprint: -3 } as Record<Gait, number>, highpass: 900 },
  /** an iron grate or lid: always the ring of the iron, and now and then a loose one clanks */ metal: { db: -5, loose: 0.3, looseDb: 2, lowpass: 6000 },
  /** per recording set (dB), from the measured renders (tools/audio/body-render.mjs): soft sneakers on asphalt read quieter than shoes on concrete at the same level */
  trim: { step_asphalt: 3 } as Record<string, number>,
};

const DB = (d: number): number => 10 ** (d / 20);
/** The gait from the body's speed (m/s), whether it is sprinting, and how far down it is crouched (0..1). */
export function gaitOf(speed: number, sprinting: boolean, crouch: number): Gait {
  if (crouch >= FOOTSTEPS.sneak) return 'sneak';
  if (sprinting) return 'sprint';
  return speed > FOOTSTEPS.run ? 'run' : 'walk';
}
/** The surface's main recording for a gait. */
export function mainBank(surface: StepSurface, gait: Gait): string {
  const fast = gait === 'run' || gait === 'sprint';
  switch (surface) {
    case 'asphalt': return fast ? 'run_hard' : 'step_asphalt';
    case 'concrete': return fast ? 'run_hard' : 'step_concrete';
    case 'grass': return 'step_grass';
    case 'dirt': return fast ? 'run_gravel' : 'step_gravel';
    case 'wood': return gait === 'sneak' ? 'sneak_hard' : 'step_wood';
    case 'tile': return gait === 'sneak' ? 'sneak_hard' : fast ? 'run_hard' : 'step_tile';
    case 'carpet': return 'step_carpet';
    case 'metal': return fast ? 'run_hard' : 'step_asphalt';                                // (the sole on the iron; the iron itself is a layer, planStep)
  }
}

/** The layers of one footstep. `speed` m/s; `backward`: walking backwards (toe first); `indoor`: inside a house (no grit or leaves; boards). */
/** `wet`: how wet the ground is (atmosphere/Weather, 0..1): a wet road splashes under the sole */
/** `glass`: broken glass lies on that floor (gameplay/BrokenGlass.ts): the crunch goes over the floor's own step */
export function planStep(surface: StepSurface, gait: Gait, speed: number, foot: 0 | 1, backward: boolean, rng: Rng, indoor = surface === 'wood' || surface === 'tile' || surface === 'carpet', glass = false, wet = 0): StepLayer[] {
  const F = FOOTSTEPS, out: StepLayer[] = [];
  const speedDb = gait === 'walk' ? Math.max(-4, Math.min(3, 6 * Math.log2(Math.max(0.3, speed) / F.walk))) : 0;
  const mainB = mainBank(surface, gait);
  const base = DB(F.gaitDb[gait] + speedDb + (F.trim[mainB] ?? 0) + (surface === 'carpet' ? F.carpet.db : 0) + (rng() * 2 - 1) * F.levelSpread);
  const rate = (1 + (rng() * 2 - 1) * F.spread) * (foot ? F.footOffset : 1) * (gait === 'sprint' ? F.sprintRate : 1);
  const soft = gait === 'sneak' ? F.sneakLowpass : surface === 'carpet' ? F.carpet.lowpass : undefined, main = mainB;
  if (backward && gait !== 'sprint') {                                                  // toe, then heel
    out.push({ bank: main, delay: 0, gain: base * DB(-8), rate: rate * 1.06, highpass: 900, length: 0.09, ...(soft ? { lowpass: soft } : {}) });
    out.push({ bank: main, delay: 0.07, gain: base * DB(-2), rate, ...(soft ? { lowpass: soft } : {}) });
  } else out.push({ bank: main, delay: 0, gain: base, rate, ...(soft ? { lowpass: soft } : {}) });
  if (gait === 'sneak' && (surface === 'wood' || surface === 'tile')) out.push({ bank: surface === 'wood' ? 'step_wood' : 'step_tile', delay: 0.01, gain: base * DB(-6), rate, lowpass: 1500 });   // the floor itself, under the soft sole
  if (!indoor && (surface === 'asphalt' || surface === 'concrete') && rng() < F.grit.chance) out.push({ bank: 'step_gravel', delay: 0.02 + rng() * 0.03, gain: base * DB(F.grit.db), rate: 1.1 + rng() * 0.2, highpass: F.grit.highpass, length: F.grit.length });
  if (!indoor && (surface === 'grass' || surface === 'dirt') && rng() < F.leaves[surface]) out.push({ bank: 'leaves', delay: 0.015, gain: base * DB(F.leaves.db), rate: 0.95 + rng() * 0.1, length: 0.35 });
  if (glass) out.push({ bank: 'glass_crunch', delay: 0.008 + rng() * 0.015, gain: DB(F.glass.db[gait] + (rng() * 2 - 1) * 2), rate: 0.94 + rng() * 0.12, ...(gait === 'sneak' ? { lowpass: 4000 } : {}) });
  const w = indoor || !(surface === 'asphalt' || surface === 'concrete' || surface === 'metal') ? 0 : Math.max(0, (wet - F.wet.from) / (1 - F.wet.from));
  if (w > 0) out.push({ bank: 'step_wet', delay: 0.004 + rng() * 0.01, gain: base * w * DB(F.wet.db[gait]), rate: 0.95 + rng() * 0.1, highpass: F.wet.highpass, length: 0.3 });
  if (surface === 'metal') { out.push({ bank: 'metal_clank', delay: 0.003, gain: base * DB(F.metal.db), rate: 0.97 + rng() * 0.06, lowpass: F.metal.lowpass, length: 0.25 }); if (rng() < F.metal.loose) out.push({ bank: 'metal_clank', delay: 0.06 + rng() * 0.04, gain: base * DB(F.metal.looseDb), rate: 0.9 + rng() * 0.1 }); }
  if (surface === 'wood' && gait !== 'sneak' && rng() < F.hollow.chance) out.push({ bank: 'step_hollow', delay: 0.005, gain: base * DB(F.hollow.db), rate, lowpass: 900 });
  if (rng() < F.cloth.chance[gait]) out.push({ bank: 'cloth', delay: -0.03 + rng() * 0.05, gain: DB(F.cloth.db[gait] + (rng() * 2 - 1) * 2), rate: 0.94 + rng() * 0.12 });
  return out;
}

/** Leaving the ground (a jump or a vault): both feet push off, the toes scuffing; cloth. */
export function planTakeoff(surface: StepSurface, rng: Rng): StepLayer[] {
  const main = mainBank(surface, 'run');
  return [
    { bank: main, delay: 0, gain: DB(-3), rate: 1.05 + rng() * 0.04, highpass: 600, length: 0.14 },
    { bank: main, delay: 0.035 + rng() * 0.02, gain: DB(-6), rate: 1.08, highpass: 800, length: 0.12 },
    { bank: 'cloth', delay: 0.02, gain: DB(1), rate: 1.0 + rng() * 0.08 },
  ];
}
/**
 * Coming down: the two feet a few ms apart, the body's weight landing on them (the land recordings) and, after a heavy one, the knees and the trunk taking the
 * rest a moment later (a second, lower thud: the "secondary body-weight sound" of the brief; the knee flexes over about 0.1 s after the first contact,
 * Devita and Skelly 1992). `heavy` 0..1.
 */
export function planLanding(surface: StepSurface, heavy: number, rng: Rng): StepLayer[] {
  const main = mainBank(surface, 'run'), k = DB(2 + 5 * heavy), out: StepLayer[] = [
    { bank: main, delay: 0, gain: k, rate: 0.95 + rng() * 0.05 },
    { bank: main, delay: 0.012 + rng() * 0.02, gain: k * DB(-3), rate: 0.93 + rng() * 0.05 },
    { bank: 'land', delay: 0.004, gain: DB(-6 + 6 * heavy), rate: 0.96 + rng() * 0.08, lowpass: surface === 'grass' || surface === 'dirt' ? 1800 : 6000 },
    { bank: 'cloth', delay: 0.02, gain: DB(0), rate: 0.9 + rng() * 0.1 },
  ];
  if (heavy > 0.5) out.push({ bank: 'land', delay: 0.09 + rng() * 0.03, gain: DB(-12 + 6 * heavy), rate: 0.7, lowpass: 500 });
  return out;
}
/** Stopping short from a run: the sole skids and grips. */
export function planStop(surface: StepSurface, rng: Rng): StepLayer[] {
  const out: StepLayer[] = [{ bank: mainBank(surface, 'walk'), delay: 0, gain: DB(1), rate: 0.9 + rng() * 0.05, length: 0.3 }];
  if (surface === 'asphalt' || surface === 'concrete') out.push({ bank: 'step_gravel', delay: 0.03, gain: DB(-9), rate: 1.2, highpass: 2200, length: 0.2 });
  if (surface === 'dirt') out.push({ bank: 'run_gravel', delay: 0.02, gain: DB(-4), rate: 0.85, length: 0.35 });
  out.push({ bank: 'cloth', delay: 0.01, gain: DB(-2), rate: 1 });
  return out;
}
/** Walking into a wall or a fence: the body and its clothes against it (`impact` m/s). */
export function planBump(impact: number, rng: Rng): StepLayer[] {
  const k = Math.min(1, impact / 3);
  return [{ bank: 'land', delay: 0, gain: DB(-16 + 12 * k), rate: 0.8 + rng() * 0.1, lowpass: 700 }, { bank: 'cloth', delay: 0, gain: DB(-2 + 4 * k), rate: 0.95 + rng() * 0.1 }];
}
