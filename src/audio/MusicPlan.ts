/**
 * What music plays, and how loud, from moment to moment: pure (state in, target gains out), so it can be tested without sound.
 * The rules are the Resident Evil ones written down in docs/EXPANSION/RE_REFERENCES.md ("Music"), from the series' own practice:
 *   - exploring is near silence: the street's ambience carries it, and only now and then a low drone comes in, stays a minute or two and goes
 *     (RE2 remake and RE7 explore on ambience and sound design; the score stays out of the way);
 *   - the one safe place (the lit house) has its own quiet theme: a slow piano loop (the RE save-room theme: a simple piano line over held chords,
 *     "anxious yet soothing", Laced Records' study of the genre);
 *   - when she is about, a tension layer rises with her closeness (the hunt's `fear`), and a sparser one plays while she searches;
 *     when she gives up it drops to silence quickly, so the silence itself says she has lost you;
 *   - in the instant of the charge and the attack the music steps back and her saw and the heartbeat (HuntAudio) carry it;
 *   - one-shot cues (the arrival, finding evidence) duck everything else while they play.
 */
import type { MusicRole } from './music.data';

/** Her state, as Hunt names it, or 'none' when there is no hunt. */
export type HerState = 'none' | 'dormant' | 'wander' | 'patrol' | 'suspicious' | 'investigate' | 'observe' | 'startSaw' | 'stalk' | 'charge' | 'attack' | 'stagger' | 'search' | 'leave' | 'capture' | 'dead';
export interface MusicInput { /** 0 calm .. 1 she is on you (Hunt.fear) */ fear: number; state: HerState; /** inside or at the door of the lit house, and nothing near */ safe: boolean; /** a story moment that wants silence (the first meeting: footsteps, the door, her): every layer goes quiet */ hush?: boolean }
export type LoopRole = Exclude<MusicRole, 'story' | 'prologue'>;
export interface MusicMix { explore: number; safe: number; tension: number; hunt: number; /** which explore track is playing (index into the explore list) */ exploreTrack: number }

/** Levels relative to the music bus (linear). The tension layer is loudest; the explore drone sits well under the wind. */
export const MIX = { explore: 0.35, safe: 0.6, tension: 0.85, hunt: 0.55, duckForCue: 0.25, duckInCharge: 0.4 } as const;
/** Exploring: seconds of calm before a drone may come in (min..max), how long it stays, and how fast layers move (time constants). */
export const PACE = { quietMin: 150, quietMax: 330, droneMin: 70, droneMax: 130, fadeIn: 6, fadeOut: 10, toTension: 1.2, toSilence: 2.5 } as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class MusicPlan {
  /** current (smoothed) gains */
  readonly mix: MusicMix = { explore: 0, safe: 0, tension: 0, hunt: 0, exploreTrack: 0 };
  /** a one-shot cue is playing (set by the player for the length of the cue) */
  cueOn = false;
  private calm = 0; private quietFor: number; private droneLeft = 0; private next = 0;
  constructor(private readonly rand: () => number = Math.random, private readonly exploreTracks = 2) { this.quietFor = this.span(PACE.quietMin, PACE.quietMax); }
  private span(a: number, b: number): number { return a + (b - a) * this.rand(); }

  /** The gains each layer is heading for now (before smoothing). */
  targets(i: MusicInput, dt: number): Omit<MusicMix, 'exploreTrack'> {
    const about = i.state !== 'none' && i.state !== 'dormant' && i.state !== 'dead';
    const lost = i.state === 'leave';
    const searching = i.state === 'search' || i.state === 'investigate' || i.state === 'suspicious';
    const rushing = i.state === 'charge' || i.state === 'attack' || i.state === 'capture';
    // exploring: count calm time; after a long quiet a drone comes in for a while
    if (!about && !i.safe) {
      this.calm += dt;
      if (this.droneLeft > 0) { this.droneLeft -= dt; if (this.droneLeft <= 0) { this.quietFor = this.span(PACE.quietMin, PACE.quietMax); this.calm = 0; } }
      else if (this.calm >= this.quietFor) { this.droneLeft = this.span(PACE.droneMin, PACE.droneMax); this.mix.exploreTrack = this.next; this.next = (this.next + 1) % Math.max(1, this.exploreTracks); }
    } else { this.calm = 0; this.droneLeft = 0; }
    const explore = !about && !i.safe && this.droneLeft > 0 ? MIX.explore : 0;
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
    for (const k of ['explore', 'safe', 'tension', 'hunt'] as const) {
      const cur = this.mix[k], goal = t[k], up = goal > cur;
      // down moves are slow fades, except: she has come (the drone and the safe theme get out of the way), she charges (the music steps back),
      // a cue starts (the loops duck), she gives up (silence)
      const quick = !up && (this.cueOn || !!i.hush || (about && (k === 'explore' || k === 'safe')) || (k === 'tension' && rushing));
      const tc = up ? (k === 'tension' ? PACE.toTension : PACE.fadeIn) : quick ? PACE.toTension : k === 'tension' && i.state === 'leave' ? PACE.toSilence : PACE.fadeOut;
      this.mix[k] = goal + (cur - goal) * Math.exp(-dt / tc);
      if (Math.abs(this.mix[k] - goal) < 1e-4) this.mix[k] = goal;
    }
    return this.mix;
  }
}
