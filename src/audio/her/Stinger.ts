/**
 * The jump scares' sound (the sound brief of 2026-12-26, part 9: "silence, foreground sound, impact, texture, tail, return to the bed; several
 * variations; no excessive loudness spikes"). A sting is built each time from parts, so no two are the same:
 *
 *   1. silence: the street and the music are pulled away in the same instant (about 20 ms), so the hit lands in an empty room. The silence comes
 *      *with* the hit, not as a short gap before it: a gap of 30 - 300 ms in the background just before a startling sound weakens the startle
 *      (gap prepulse inhibition: Ison and Hoffman 1983; Turner et al. 2006), so a gap is only used where it can be long (`found`: she is at
 *      the door already, and HuntHost has been taking the street away as she came);
 *   2. foreground: her, where she is (a breath, a hiss or a growl from HerSound's banks), or the saw that is already running;
 *   3. impact: a recorded low boom with a hard front (startle grows with level and with a fast rise, under 10 ms: Blumenthal et al. 2005,
 *      "Committee report: guidelines for human startle eyeblink EMG studies"), plus the game's own built thump below 60 Hz;
 *   4. texture: one of a dissonant stab, scraped metal or the game's own unresolved string cluster (HuntAudio.sting), picked without repeats;
 *   5. tail: into the reverb (the street's fog or the room's, whichever you are in);
 *   6. return: the street and the music come back over 3 - 5 s, not at once.
 *
 * Loudness: every part goes through the engine's limiter (-2 dBFS); the sting's own level is set so its peak sits about 12 dB over the street bed
 * (EBU R 128 s2: short peaks well above the programme loudness are fine, a constant high level is not), and stings close together come down:
 * each within two minutes of the last is 3 dB quieter, to 9 dB down, as a startle habituates anyway (Davis 1970) and a loud sound repeated
 * only wears the player out (Sony ASWG-R001 on loudness in games). Two stings never overlap: within `cool` s the second is the small one.
 *
 * Film and games: the "bus" of Cat People (1942, the hiss of the bus brakes as the scare), Psycho (1960, the shower's string stabs), the
 * Resident Evil 2 (2019) and Alien: Isolation stingers, all short, all over silence.
 */
import type { AudioEngine } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';

export type StingKind = 'seen' | 'found' | 'close' | 'again';
export const STING = {
  /** level of each kind (dB) */ db: { seen: 0, found: 1, close: -1, again: -6 } as Record<StingKind, number>,
  /** how far the street and the music go down at the hit, and how fast they come back (s) */ duck: 0.12, back: 3.5, hold: 1.1,
  /** two minutes: each sting within it of the last is 3 dB down, to 9 */ window: 120, step: -3, floor: -9,
  /** a second sting within this many seconds is the small one */ cool: 6,
  /** the impact's level and the texture's (linear, against a levelled bank) */ impact: 1.4, texture: 0.9,
};
/** The level of a sting of `kind` (dB) with `before` stings in the last two minutes. */
export const stingDb = (kind: StingKind, before: number): number => STING.db[kind] + Math.max(STING.floor, STING.step * before);
export const STING_BANKS = ['sting_impact', 'sting_stab', 'sting_scrape'];

export class Stinger {
  /** what has played (checks): kinds and their levels in dB */
  readonly log: Array<{ kind: StingKind; db: number; texture: string }> = [];
  private returnAt = -1; private last = -1e9; private recent: number[] = []; private lastTexture = -1; private readonly rng: Rng; private readonly out: GainNode;
  /** the game's built string cluster, as one of the textures (HuntAudio.sting) */
  builtCluster: (() => void) | null = null;
  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxBank, seed = 811) {
    this.rng = mulberry32(seed); const ctx = engine.ctx, bus = engine.buses.ambience;
    this.out = ctx.createGain(); this.out.connect(bus.dry); const wet = ctx.createGain(); wet.gain.value = 0.6; this.out.connect(wet); wet.connect(bus.wet);
    sfx.preload(...STING_BANKS);
  }
  get ready(): boolean { return this.sfx.ready('sting_impact') && this.sfx.ready('sting_stab'); }

  /** Once a frame (game time, so a paused game holds it): bring the street and the music back once the hit has had its moment. */
  frame(dt: number): void { if (this.returnAt >= 0 && (this.returnAt -= dt) <= 0) { this.returnAt = -1; this.engine.setStreetDuck(1, STING.back); this.engine.setBusDuck('music', 1, STING.back + 1); } }
  /** the street is still held down by a sting */
  get holding(): boolean { return this.returnAt >= 0; }

  /** The level a sting of `kind` would have now (dB), after the ones before it. */
  level(kind: StingKind, now: number): number {
    this.recent = this.recent.filter((t) => now - t < STING.window);
    return stingDb(kind, this.recent.length);
  }

  /** Play one. `foreground`: her sound for it (HerSound plays it at her), called at the hit. */
  play(kind: StingKind, foreground?: () => void): boolean {
    const e = this.engine; if (!e.running || !this.ready) return false;
    const now = e.now; if (now - this.last < STING.cool) kind = 'again';
    const db = this.level(kind, now), k = 10 ** (db / 20), t = now + 0.01; this.last = now; this.recent.push(now);
    // 1. the bed goes, at the hit, and comes back slowly
    e.setStreetDuck(STING.duck, 0.02); e.setBusDuck('music', STING.duck, 0.02);
    this.returnAt = STING.hold;
    // 2. her
    foreground?.();
    // 3. the impact (the small one has none: only the texture)
    const rate = 0.92 + this.rng() * 0.14;
    if (kind !== 'again') this.sfx.play('sting_impact', this.out, t, { gain: STING.impact * k, rate });
    // 4. a texture, never the same kind twice running
    let pick = Math.floor(this.rng() * 3); if (pick === this.lastTexture) pick = (pick + 1) % 3; this.lastTexture = pick;
    const texture = pick === 2 && this.builtCluster ? 'cluster' : pick === 1 ? 'sting_scrape' : 'sting_stab';
    if (texture === 'cluster') this.builtCluster!(); else this.sfx.play(texture, this.out, t + 0.015 + this.rng() * 0.04, { gain: STING.texture * k * (kind === 'again' ? 0.8 : 1), rate: 0.94 + this.rng() * 0.1 });
    this.log.push({ kind, db: +db.toFixed(1), texture });
    return true;
  }
}
