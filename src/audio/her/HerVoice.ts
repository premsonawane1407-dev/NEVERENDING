/**
 * What she sounds like, moment to moment (the sound brief of 2026-12-26, part 8: "antagonist audio: movement, breathing and vocalisations, presence,
 * one for each behaviour state"). Pure: from her state of mind (hunt/Perception.ts `Mind`, the directive's twelve words), her distance and the time,
 * it says when her next breath or sound falls, which recording bank and how loud. HerSound plays it at her.
 *
 * The rules, and where they come from (references in docs/EXPANSION/STAGE5_SOUND.md, "Her"):
 *  - she is heard before she is seen, and what is heard says what she is doing: wandering, a slow heavy breath now and then, and when she has known
 *    nothing for a long while, humming to herself far off; suspicious, the breath stops and she sniffs; searching, a harder breath, a grunt as she
 *    pulls things about; stalking, a slow breath through the teeth; the charge, a growl and then panting in time with her running; struck, a groan;
 *    lost you, a snarl of anger once; giving up, one long breath out, and quiet. Alien: Isolation (the alien's sounds tell the player its state:
 *    PC Gamer, "Seeing with your ears", 2014); Resident Evil 2 (2019, Mr. X's steps and Nemesis's growls give his place away); Outlast (the
 *    pursuers' breathing and grunts); Dead by Daylight (The Huntress hums a lullaby that carries further than her heartbeat radius, so she is
 *    heard coming before she is near).
 *  - never a loop: each breath is a different recording, picked without repeats, with its own little change of pitch and level (SfxBank);
 *    the gaps vary by a quarter either way, as a real breath does.
 *  - an adult's breath at rest is 12 - 16 a minute (one every 4 - 5 s); a large person walking with a load, 18 - 24; running flat out, 40 - 50
 *    (Guyton and Hall, ch. 42). Her charge breath is paced by her strides (runners lock breath to stride, 2:1 or 3:1: Bramble and Carrier 1983).
 */
import type { Mind } from '../../hunt/Perception';
import { mulberry32, type Rng } from '../rng';
import { HerSpeech, LINE_BANK, SPEECH, SPEECH_BANKS } from './HerSpeech';

export interface HerCue { bank: string; /** linear */ gain: number; /** s from now */ delay: number; rate: number; /** cut short (s) */ length?: number }
interface Breath { /** seconds between sounds (min..max) */ every: [number, number]; banks: Array<[string, number]>; /** dB */ db: number }

const DB = (d: number): number => 10 ** (d / 20);

/** The breath of each state: how often, which banks (with weights), how loud (dB against a levelled recording). */
export const HER: Record<Mind, Breath | null> = {
  dormant: null,
  wandering: { every: [3.6, 5.4], banks: [['her_breath', 1]], db: -9 },
  patrol: { every: [3.4, 5.0], banks: [['her_breath', 1]], db: -9 },
  suspicious: { every: [2.6, 3.8], banks: [['her_sniff', 3], ['her_breath', 1]], db: -6 },
  investigating: { every: [2.2, 3.4], banks: [['her_sniff', 2], ['her_breath', 2]], db: -5 },
  searching: { every: [1.9, 3.0], banks: [['her_breath', 4], ['her_grunt', 1], ['her_sniff', 1]], db: -4 },
  stalking: { every: [3.0, 4.4], banks: [['her_breath', 3], ['her_hiss', 1]], db: -10 },
  pursuing: { every: [0.62, 0.8], banks: [['her_pant', 1]], db: -2 },
  lostTarget: { every: [1.5, 2.4], banks: [['her_breath', 3], ['her_growl', 1]], db: -3 },
  recovering: { every: [0.9, 1.4], banks: [['her_pain', 1], ['her_breath', 1]], db: -2 },
  attacking: { every: [0.9, 1.3], banks: [['her_breath', 1]], db: -1 },
  cooldown: { every: [4.5, 6.5], banks: [['her_breath', 1]], db: -15 },
};
/** Said once, on coming into a state (bank, dB, delay s). Suspicious: the breath stops a moment first (`hush`). */
export const ON_ENTER: Partial<Record<Mind, { bank: string; db: number; delay: number; hush?: number }>> = {
  suspicious: { bank: 'her_sniff', db: -3, delay: 1.1, hush: 1.6 },
  pursuing: { bank: 'her_growl', db: 0, delay: 0.15 },
  lostTarget: { bank: 'her_growl', db: -2, delay: 0.6 },
  recovering: { bank: 'her_pain', db: 0, delay: 0.05 },
  cooldown: { bank: 'her_sigh', db: -6, delay: 0.8 },
};
/** Her humming: only wandering or on patrol, only after she has known nothing new for `after` s, only beyond `far` m, at most every `cool` s. */
export const HUM = { after: 45, far: 11, chance: 0.12, cool: 80, db: -4 };
/** Her effort on a blow (the wind-up) and on a shoulder into a blocked door. */
export const EFFORT = { swing: -1, shove: -3 };
/** All the banks she uses (HerSound loads them). */
export const HER_BANKS = [...SPEECH_BANKS, 'glass_crunch', 'her_breath', 'her_sniff', 'her_grunt', 'her_hiss', 'her_pant', 'her_growl', 'her_pain', 'her_sigh', 'her_hum', 'her_step_wet', 'her_step_wood', 'her_step_soft'];

export class HerVoice {
  private mind: Mind = 'dormant'; private wait = 2; private hush = 0; private humAgo = 1e9;
  /** what was said (tests and checks): by bank */ readonly said: Record<string, number> = {};
  /** her few words (HerSpeech.ts) */ readonly speech: HerSpeech;
  constructor(private readonly rng: Rng) { this.speech = new HerSpeech(mulberry32(Math.floor(rng() * 1e9))); }
  private span([a, b]: [number, number]): number { return a + (b - a) * this.rng(); }
  private weighted(banks: Array<[string, number]>): string { let s = 0; for (const [, w] of banks) s += w; let r = this.rng() * s; for (const [b, w] of banks) { r -= w; if (r <= 0) return b; } return banks[0]![0]; }
  private cue(bank: string, db: number, delay = 0, length?: number): HerCue { this.said[bank] = (this.said[bank] ?? 0) + 1; return { bank, gain: DB(db + (this.rng() * 2 - 1) * 1.5), delay, rate: 0.96 + this.rng() * 0.08, ...(length ? { length } : {}) }; }

  /**
   * Advance by `dt`. `mind`: her state now; `distance`: to the listener (m); `quiet`: seconds since she last knew anything new of the player;
   * `hidden`: the player is in a hiding place. Returns what to play now (often nothing).
   */
  update(dt: number, mind: Mind, distance: number, quiet: number, hidden = false): HerCue[] {
    const out: HerCue[] = []; this.humAgo += dt;
    if (mind !== this.mind) {
      const was = this.mind; this.mind = mind; const e = ON_ENTER[mind], b = HER[mind];
      if (e && was !== 'dormant') { out.push(this.cue(e.bank, e.db, e.delay)); this.hush = e.hush ?? 0; }
      if (b) this.wait = Math.max(this.hush, e?.delay ?? 0) + this.span(b.every) * 0.6;
    }
    const line = this.speech.update(dt, mind, distance, hidden);                     // a word now and then, in place of the next breath
    const b = HER[mind]; if (!b) return out;
    if (this.hush > 0) { this.hush -= dt; }
    if (line) { const c = this.cue(LINE_BANK[line], SPEECH[line].db, 0.05); c.rate = 0.985 + this.rng() * 0.03; out.push(c); this.wait = Math.max(this.wait, 2.6 + SPEECH.breath); return out; }
    this.wait -= dt; if (this.wait > 0) return out;
    this.wait = this.span(b.every);
    if ((mind === 'wandering' || mind === 'patrol') && quiet > HUM.after && distance > HUM.far && this.humAgo > HUM.cool && this.rng() < HUM.chance) {
      this.humAgo = 0; this.wait = Math.max(this.wait, 7); out.push(this.cue('her_hum', HUM.db, 0, 6.5)); return out;
    }
    out.push(this.cue(this.weighted(b.banks), b.db, 0, mind === 'pursuing' ? b.every[1] * 1.15 : undefined));
    return out;
  }
  /** a blow or a shove: an effort sound now */
  effort(kind: keyof typeof EFFORT): HerCue { this.wait = Math.max(this.wait, 0.9); return this.cue('her_grunt', EFFORT[kind]); }
}

/** Which of her feet banks for the ground under her: wet road, concrete and tiles slap; boards thud; grass and earth are soft. */
export function herStepBank(surface: string): string { return surface === 'wood' ? 'her_step_wood' : surface === 'grass' || surface === 'dirt' || surface === 'carpet' ? 'her_step_soft' : 'her_step_wet'; }
