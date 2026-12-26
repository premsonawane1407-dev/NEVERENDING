/**
 * The street scares of New game (to-do item 3, plan approved 2026-12-25): what happens between her hunts, and when. Pure logic: it knows nothing of three.js, the city or sound.
 * The scares themselves are `Scare` objects the host builds (SiteEncounter for peek / tree / doorway, the far silhouette, and the street events); the director only decides.
 *
 * Pacing rules (the plan's numbering):
 *  1. only while the hunt is idle (she has left and is not back), never paused, never on a card;   2. not before the player has met her;
 *  3. a breather after she leaves;   4. her return waits: no start when she is due within `dueSoon` s, and the host holds her return while one runs (`holdHunt`);
 *  5. a gap between any two scares;   6. never the same kind twice in a row, and each kind has its own cool-down (her appearances a longer one);
 *  7. a quiet stretch after a few scares;   8. about two street events for every appearance of her;   9. none near the lit house;
 *  10. (host) the distant noises keep quiet while one plays.
 */
import type { Difficulty } from '../../core/Settings';

export const APPEARANCES = ['peek', 'hide', 'doorway', 'silhouette', 'window', 'weeping'] as const;
export const EVENTS = ['lamp', 'door', 'behind', 'fog', 'phone'] as const;
export type AppearanceKind = (typeof APPEARANCES)[number];
export type EventKind = (typeof EVENTS)[number];
export type ScareKind = AppearanceKind | EventKind;
export const ALL_KINDS: readonly ScareKind[] = [...APPEARANCES, ...EVENTS];
export const isAppearance = (k: ScareKind): k is AppearanceKind => (APPEARANCES as readonly string[]).includes(k);

/** One scare as the director sees it. `start` returns false when there is no place for it here and now (no tree near, no lamp lit ahead...): the director tries another. */
export interface Scare {
  start(): boolean;
  update(dt: number): void;
  /** true from a successful start until it has fully ended (she is gone, the sound has played out, the fog has thinned) */
  readonly busy: boolean;
  /** end it at once, out of sight (the hunt is starting regardless): only ever called as a safety net */
  stop(): void;
}

export interface ScarePacing {
  /** seconds of nothing after she leaves */ breather: number;
  /** seconds between any two scares (the end of one to the start of the next), a random value in [min, max] */ gap: readonly [number, number];
  /** seconds between two appearances of her, at least */ appearanceEvery: number;
  /** seconds before the same kind (any kind) may run again */ kindCooldown: number;
  /** after this many scares, a quiet stretch of `quietFor` seconds */ quietAfter: number; quietFor: number;
  /** no start when she is due back within this many seconds */ dueSoon: number;
  /** a running scare holds her return until it has ended plus this */ holdAfter: number;
  /** metres from the lit house inside which nothing starts */ goalClear: number;
  /** weight of a street event against an appearance of her */ eventWeight: number;
}
const BASE = { dueSoon: 8, holdAfter: 4, goalClear: 30, eventWeight: 2 } as const;
export const PACING: Record<Difficulty, ScarePacing> = {
  easy:      { ...BASE, breather: 20, gap: [62, 78], appearanceEvery: 180, kindCooldown: 150, quietAfter: 2, quietFor: 90 },
  normal:    { ...BASE, breather: 15, gap: [38, 52], appearanceEvery: 120, kindCooldown: 110, quietAfter: 3, quietFor: 70 },
  difficult: { ...BASE, breather: 10, gap: [30, 40], appearanceEvery: 90,  kindCooldown: 90,  quietAfter: 3, quietFor: 50 },
  extreme:   { ...BASE, breather: 6,  gap: [22, 28], appearanceEvery: 75,  kindCooldown: 75,  quietAfter: 4, quietFor: 40, dueSoon: 6 },
};

/**
 * The quiet at the start of a run (src/story/Exploration.ts; the owner's plan, Act II "Something is wrong"): before she has hunted, only the
 * subtle things happen ("a curtain moves", "a distant door slowly closes", "a streetlight turns off behind the player", "a telephone rings",
 * "a female silhouette briefly appears at an upstairs window", "a distant figure disappears when the player turns toward it"), far apart,
 * and "sometimes nothing happens for several minutes. That silence is important." Not her in the street close by (peek, tree, doorway):
 * the first time the player sees her near is the first meeting in her house.
 */
export const QUIET_KINDS: readonly ScareKind[] = ['lamp', 'door', 'behind', 'fog', 'phone', 'window', 'silhouette'];
export const QUIET_PACING: ScarePacing = { ...BASE, breather: 45, gap: [60, 120], appearanceEvery: 240, kindCooldown: 200, quietAfter: 2, quietFor: 150, dueSoon: 0, eventWeight: 2.5 };

/** What the director needs to know each frame. */
export interface ScareSituation {
  /** the hunt is dormant (she is not out there); false in any other state, and on the death or the "got inside" card */
  idle: boolean;
  /** the player has had a real look at her this game */
  met: boolean;
  /** seconds until she is due back (Infinity when she will not come by herself) */
  returnIn: number;
  paused: boolean;
  /** metres to the lit house (Infinity when there is none) */
  goalDistance: number;
  /** the quiet at the start of a run: she has not hunted yet; only the subtle kinds, far apart (QUIET_KINDS, QUIET_PACING), and no need to have met her */
  quiet?: boolean;
}

export interface ScareLogEntry { t: number; kind: ScareKind | null; note: string }

export class ScareDirector {
  enabled = true;
  /** the scare running now, if any */
  active: ScareKind | null = null;
  readonly log: ScareLogEntry[] = [];
  /** scares started so far */ count = 0;
  private cfg: ScarePacing;
  private time = 0; private idleFor = 0; private sinceEnd = 1e9; private nextGap: number; private quietLeft = 0; private sinceQuiet = 0; private retry = 0; private force = false; private wasIdle = false;
  private quietNow = false;
  /** the pacing in the quiet (QUIET_PACING; the quick pacing for `?scares=now`) */ quietPacing: ScarePacing = QUIET_PACING;
  private get pace(): ScarePacing { return this.quietNow ? this.quietPacing : this.cfg; }
  private last: ScareKind | null = null; private lastAppearance = -1e9; private readonly lastOf = new Map<ScareKind, number>();

  constructor(private readonly scares: Partial<Record<ScareKind, Scare>>, pacing: ScarePacing = PACING.normal, private readonly rnd: () => number = Math.random) {
    this.cfg = pacing; this.nextGap = this.between(pacing.gap);
  }

  /** New difficulty (at the start of a game). */
  tune(pacing: ScarePacing): void { this.cfg = pacing; this.nextGap = this.between(pacing.gap); }
  /** Back to the start of a run (a retry, another run): nothing running, the waits start again. */
  reset(): void {
    this.stopActive('reset'); this.idleFor = 0; this.wasIdle = false; this.sinceEnd = 1e9; this.quietLeft = 0; this.sinceQuiet = 0; this.retry = 0;   // (what ran last, and when, is kept: no repeat across a retry either)
    this.nextGap = this.between(this.cfg.gap);
  }
  /** Skip the waits (not the safety rules): the next scare is tried as soon as the hunt is idle and the player has met her. `?scares=now` and the tests. */
  trigger(): void { this.force = true; this.retry = 0; }
  /** True while a scare runs, or has just ended: the host keeps her return waiting (rule 4). */
  get holdHunt(): boolean { return this.active !== null || this.sinceEnd < this.pace.holdAfter; }
  get busy(): boolean { return this.active !== null; }

  update(dt: number, s: ScareSituation): void {
    if (dt <= 0) return;
    if (s.paused) return;                                                                 // paused: nothing moves, nothing starts
    const q = !!s.quiet; if (q !== this.quietNow) { this.quietNow = q; this.nextGap = this.between(this.pace.gap); }
    this.time += dt; this.sinceEnd += dt;
    if (this.active) {
      const sc = this.scares[this.active]!;
      if (!s.idle) { this.stopActive('the hunt began'); this.wasIdle = false; this.idleFor = 0; return; }                        // safety net: her return is held while one runs, but a retry or a new game can still cut in
      sc.update(dt);
      if (!sc.busy) { this.log.push({ t: this.r(this.time), kind: this.active, note: 'ended' }); this.ended(); }
      return;
    }
    this.idleFor = s.idle ? (this.wasIdle ? this.idleFor + dt : 0) : 0; this.wasIdle = s.idle;   // (counted from the frame she was gone)
    if (this.quietLeft > 0) { this.quietLeft -= dt; return; }
    if (!this.enabled || !s.idle || !(s.met || this.quietNow)) return;
    if (s.goalDistance < this.pace.goalClear || s.returnIn < this.pace.dueSoon) return;
    if (!this.force && (this.idleFor < this.pace.breather || this.sinceEnd < this.nextGap)) return;
    this.retry -= dt; if (this.retry > 0) return; this.retry = 1;                            // a failed try (no place for anything here) is retried a second later
    this.tryStart();
  }

  /** The kinds allowed now, in the order they will be tried: weighted at random, street events `eventWeight` times as likely as her. */
  candidates(): ScareKind[] {
    const c = this.pace, out: Array<{ k: ScareKind; w: number }> = [];
    for (const k of ALL_KINDS) {
      if (!this.scares[k] || k === this.last) continue;
      if (this.quietNow && !QUIET_KINDS.includes(k)) continue;                                  // rule 6: never twice in a row
      if (this.time - (this.lastOf.get(k) ?? -1e9) < c.kindCooldown) continue;
      if (isAppearance(k) && this.time - this.lastAppearance < c.appearanceEvery) continue;
      out.push({ k, w: (isAppearance(k) ? 1 : c.eventWeight) * (0.05 + this.rnd()) });
    }
    return out.sort((a, b) => b.w - a.w).map((o) => o.k);
  }

  private tryStart(): void {
    for (const k of this.candidates()) {
      if (!this.scares[k]!.start()) continue;
      this.active = k; this.last = k; this.lastOf.set(k, this.time); if (isAppearance(k)) this.lastAppearance = this.time;
      this.count++; this.sinceQuiet++; this.force = false; this.nextGap = this.between(this.pace.gap);
      this.log.push({ t: this.r(this.time), kind: k, note: 'started' });
      return;
    }
  }
  /** A scare has ended: the gap starts now, and after every `quietAfter` scares a quiet stretch comes first (rule 7). */
  private ended(): void {
    this.active = null; this.sinceEnd = 0;
    const c = this.pace; if (this.sinceQuiet >= c.quietAfter) { this.sinceQuiet = 0; this.quietLeft = c.quietFor; this.log.push({ t: this.r(this.time), kind: null, note: `quiet for ${c.quietFor} s` }); }
  }
  private stopActive(note: string): void {
    if (!this.active) return; this.scares[this.active]!.stop(); this.log.push({ t: this.r(this.time), kind: this.active, note: `stopped: ${note}` }); this.ended();
  }
  private between(g: readonly [number, number]): number { return g[0] + (g[1] - g[0]) * this.rnd(); }
  private r(t: number): number { return Math.round(t * 100) / 100; }
}
