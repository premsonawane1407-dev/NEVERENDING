/**
 * What music plays, and how loud, from moment to moment: pure (state in, target gains out), so it can be tested without sound.
 * The rules are written down in docs/EXPANSION/RE_REFERENCES.md ("Music"):
 *   - exploring has a soft, low, mysterious bed under the street's sound, the whole time you walk (the owner's ask of 2026-12-27, in place of the
 *     old near silence with a noisy drone now and then, which was heard as wind). It sits well under the sound effects, the way a film or AAA score
 *     leaves room for them, and it is calm on purpose: Akira Yamaoka (Silent Hill 2) on fear having "the same wavelength you have when you are
 *     relaxed", with "ma" (a pause, space) between phrases, so after each bed there is a short breath of silence before the next one;
 *   - the one safe place (the lit house) has its own quiet theme: a slow piano loop (the RE save-room theme: a simple piano line over held chords,
 *     "anxious yet soothing", Laced Records' study of the genre);
 *   - when she is about the bed gets out of the way and a tension layer rises with her closeness (the hunt's `fear`), and a sparser one plays while
 *     she searches (Alien: Isolation and Dead Space cross-fade from the calm into tension as the threat nears); when she gives up it drops to
 *     silence quickly, so the silence itself says she has lost you, and the bed comes back slowly after;
 *   - in the instant of the charge and the attack the music steps back and her saw and the heartbeat (HuntAudio) carry it;
 *   - one-shot cues (the arrival, finding evidence) duck everything else while they play.
 */
import type { MusicRole } from './music.data';

/** Her state, as Hunt names it, or 'none' when there is no hunt. */
export type HerState = 'none' | 'dormant' | 'wander' | 'patrol' | 'suspicious' | 'investigate' | 'observe' | 'startSaw' | 'stalk' | 'charge' | 'attack' | 'stagger' | 'search' | 'leave' | 'capture' | 'dead';
export interface MusicInput { /** 0 calm .. 1 she is on you (Hunt.fear) */ fear: number; state: HerState; /** inside or at the door of the lit house, and nothing near */ safe: boolean; /** a story moment that wants silence (the first meeting: footsteps, the door, her): every layer goes quiet */ hush?: boolean }
export type LoopRole = Exclude<MusicRole, 'story' | 'prologue' | 'menu' | 'credits'>;
export interface MusicMix { /** the explore beds together */ explore: number; safe: number; tension: number; hunt: number; /** which explore bed is current (index into the explore list) */ exploreTrack: number; /** each explore bed's own level (they cross over after a breath) */ exploreLevels: number[] }

/** Levels relative to the music bus (linear). The tension layer is loudest; the explore bed is soft, under the street and your own steps. */
export const MIX = { explore: 0.6, safe: 0.6, tension: 0.85, hunt: 0.55, duckForCue: 0.25, duckInCharge: 0.4 } as const;
/** Exploring: seconds of calm before the bed comes in, how long one bed plays (min..max), the breath of silence between beds (min..max), and how fast layers move (time constants). */
export const PACE = { settle: 4, bedMin: 150, bedMax: 260, breathMin: 12, breathMax: 28, fadeIn: 6, fadeOut: 10, toTension: 1.2, toSilence: 2.5 } as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class MusicPlan {
  /** current (smoothed) gains */
  readonly mix: MusicMix;
  /** a one-shot cue is playing (set by the player for the length of the cue) */
  cueOn = false;
  private calm = 0; private bedLeft = 0; private breathLeft = 0; private started = false;
  constructor(private readonly rand: () => number = Math.random, exploreTracks = 3) {
    this.mix = { explore: 0, safe: 0, tension: 0, hunt: 0, exploreTrack: 0, exploreLevels: new Array<number>(Math.max(1, exploreTracks)).fill(0) };
  }
  private span(a: number, b: number): number { return a + (b - a) * this.rand(); }

  /** The gains each layer is heading for now (before smoothing). `explore` is the current bed's. */
  targets(i: MusicInput, dt: number): Omit<MusicMix, 'exploreTrack' | 'exploreLevels'> {
    const about = i.state !== 'none' && i.state !== 'dormant' && i.state !== 'dead';
    const lost = i.state === 'leave';
    const searching = i.state === 'search' || i.state === 'investigate' || i.state === 'suspicious';
    const rushing = i.state === 'charge' || i.state === 'attack' || i.state === 'capture';
    // exploring: after a few calm seconds the bed comes in and plays; when a bed has had its time there is a breath, then the next bed
    let bedOn = false;
    if (!about && !i.safe) {
      this.calm += dt;
      if (this.calm >= PACE.settle) {
        if (!this.started) { this.started = true; this.bedLeft = this.span(PACE.bedMin, PACE.bedMax); }
        if (this.bedLeft > 0) { this.bedLeft -= dt; bedOn = true; if (this.bedLeft <= 0) this.breathLeft = this.span(PACE.breathMin, PACE.breathMax); }
        else if ((this.breathLeft -= dt) <= 0) { this.mix.exploreTrack = (this.mix.exploreTrack + 1) % this.mix.exploreLevels.length; this.bedLeft = this.span(PACE.bedMin, PACE.bedMax); bedOn = true; }
      }
    } else this.calm = 0;    // (the bed keeps its place: it comes back where it was, once things are calm again)
    const explore = bedOn ? MIX.explore : 0;
    const safe = i.safe && !about ? MIX.safe : 0;
    let tension = about && !lost && !searching ? MIX.tension * (0.35 + 0.65 * smooth(0.15, 0.7, i.fear)) : 0;
    if (rushing) tension *= MIX.duckInCharge;
    const hunt = searching ? MIX.hunt : 0;
    const k = i.hush ? 0 : this.cueOn ? MIX.duckForCue : 1;
    return { explore: explore * k, safe: safe * k, tension: tension * k, hunt: hunt * k };
  }

  /** Advance by dt seconds: smoothed gains toward the targets (up quickly when she comes, down slowly, except to silence when she gives up). */
  update(i: MusicInput, dt: number): MusicMix {
    const t = this.targets(i, dt);
    const about = i.state !== 'none' && i.state !== 'dormant' && i.state !== 'dead', rushing = i.state === 'charge' || i.state === 'attack' || i.state === 'capture';
    const glide = (cur: number, goal: number, k: 'explore' | 'safe' | 'tension' | 'hunt'): number => {
      const up = goal > cur;
      // down moves are slow fades, except: she has come (the bed and the safe theme get out of the way), she charges (the music steps back),
      // a cue starts (the loops duck), she gives up (silence)
      const quick = !up && (this.cueOn || !!i.hush || (about && (k === 'explore' || k === 'safe')) || (k === 'tension' && rushing));
      const tc = up ? (k === 'tension' ? PACE.toTension : PACE.fadeIn) : quick ? PACE.toTension : k === 'tension' && i.state === 'leave' ? PACE.toSilence : PACE.fadeOut;
      const v = goal + (cur - goal) * Math.exp(-dt / tc); return Math.abs(v - goal) < 1e-4 ? goal : v;
    };
    for (const k of ['safe', 'tension', 'hunt'] as const) this.mix[k] = glide(this.mix[k], t[k], k);
    const L = this.mix.exploreLevels; let sum = 0;
    for (let n = 0; n < L.length; n++) { L[n] = glide(L[n]!, n === this.mix.exploreTrack ? t.explore : 0, 'explore'); sum += L[n]!; }
    this.mix.explore = sum;
    return this.mix;
  }
}
