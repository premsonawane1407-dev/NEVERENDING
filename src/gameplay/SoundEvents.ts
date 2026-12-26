/**
 * Noises in the world as events her hearing can use (the ChatGPT directive, part 4 "Hearing": every sound has a position, a category,
 * a loudness, an audible radius, a duration, the time it was made and how it fades). Nothing here plays audio: the audio side plays the
 * sound, this side records that it happened, so that a listener can only learn of the player through what they actually did.
 *
 * Loudness to radius: sound pressure falls about 6 dB for each doubling of distance in the open (inverse-square law), so the distance a
 * sound carries grows exponentially with its level. Radii here are the distance at which an attentive listener in a quiet suburban night
 * (about 30 dB(A) background) would still pick the sound out: a door latch (~60 dB at 1 m) carries roughly 15 m, a door slammed
 * (~85 to 90 dB at 1 m) 40 m or more, footsteps on a hard floor (~50 to 55 dB) 6 to 8 m, running (~65 dB) about 16 m.
 * Indoors a closed wall takes 30 to 40 dB off (a light timber stud wall about 35 dB STC), which `muffle` models for listeners on the
 * other side of walls.
 *
 * A gunshot (the revolver, docs/EXPANSION/GUN_PLAN.md) is another matter: a .38 Special from a 2-inch barrel is about 155 to 160 dB at the
 * shooter's ear, and carries well over a kilometre in a quiet town; 400 m (the plan's figure, set per difficulty through `carryOver`) covers the
 * streamed town. A wall takes about 35 dB off it too, but that leaves a shot plainly audible, so walls cut it far less (`WALL_PASS`). A dry
 * click or the hammer thumbed back is a few metres at most.
 */
export type SoundKind = 'step' | 'run' | 'door' | 'slam' | 'rattle' | 'fall' | 'throw' | 'break' | 'voice' | 'disturb' | 'shot' | 'click';
export interface SoundEvent {
  kind: SoundKind; x: number; z: number;
  /** 0..1 */ loud: number;
  /** metres at which it can just be picked out */ radius: number;
  /** seconds it lasts */ duration: number;
  /** when it was made (seconds, the world clock) */ at: number;
  /** made by the player (a listener may react to anything, but only these tell it where the player is) */ byPlayer: boolean;
  /** who else made it, when that matters (her own door is no news to her) */ source?: string;
}

/** How far each kind carries at full loudness (m). */
export const CARRY: Record<SoundKind, number> = { step: 8, run: 16, door: 15, slam: 45, rattle: 12, fall: 22, throw: 26, break: 35, voice: 20, disturb: 18, shot: 400, click: 4 };
/** How much of a sound's reach is left through each closed wall (the default for every kind not named). */
export const WALL_PASS: Partial<Record<SoundKind, number>> = { shot: 0.7 };

export class SoundEvents {
  readonly list: SoundEvent[] = [];
  time = 0;
  /** keep events this long after they end (s): a listener that looks a moment later still knows where it came from */
  memory = 4;
  /** a kind's reach for this game, over CARRY (the shot's, by difficulty: hunt/difficulty.ts) */
  readonly carryOver: Partial<Record<SoundKind, number>> = {};
  emit(kind: SoundKind, x: number, z: number, loud: number, byPlayer: boolean, duration = 0.3, source?: string): SoundEvent {
    const l = Math.max(0, Math.min(1, loud));
    const e: SoundEvent = { kind, x, z, loud: l, radius: (this.carryOver[kind] ?? CARRY[kind]) * (0.35 + 0.65 * l), duration, at: this.time, byPlayer, ...(source ? { source } : {}) }; this.list.push(e); return e;
  }
  update(dt: number): void { this.time += dt; const t = this.time; let j = 0; for (const e of this.list) if (t - e.at - e.duration < this.memory) this.list[j++] = e; this.list.length = j; }
  /** How audible `e` is at (x, z) now, 0..1: falls off over its radius, fades after it ends; `walls` closed walls between (each takes most of it). */
  heard(e: SoundEvent, x: number, z: number, walls = 0): number {
    const d = Math.hypot(e.x - x, e.z - z), r = e.radius * Math.pow(WALL_PASS[e.kind] ?? 0.32, walls); if (d >= r) return 0;
    const age = this.time - e.at, fade = age <= e.duration ? 1 : Math.max(0, 1 - (age - e.duration) / 0.5);
    return (1 - d / r) * fade;
  }
  /** Events a listener at (x, z) can hear now, loudest first. */
  audible(x: number, z: number, wallsTo: (e: SoundEvent) => number = () => 0): Array<{ e: SoundEvent; level: number }> {
    const out: Array<{ e: SoundEvent; level: number }> = [];
    for (const e of this.list) { const level = this.heard(e, x, z, wallsTo(e)); if (level > 0) out.push({ e, level }); }
    return out.sort((a, b) => b.level - a.level);
  }
}
