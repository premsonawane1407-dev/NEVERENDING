/**
 * The quiet at the start of a run (docs/EXPANSION/PLAN.md, stage 2; the owner's plan, Acts I and II): 8 to 12 minutes in which she does not
 * hunt, so the player explores the street and her house and finds her things; then the first meeting, then the hunt. RE7 and Alien:
 * Isolation both hold their stalker back for the first stretch and let sounds and the place do the work (STAGE2_ENCOUNTER.md).
 *
 *   the hunt is held while the run is younger than `length` (picked once per run, 480 to 720 s), while the first meeting runs, and for
 *   `after` s once it has ended (the player gets a breath before she comes for them). If the player never reaches her house, the hunt
 *   still begins when the quiet is over: the meeting is not forced.
 *
 * Counted only while the player is walking around (not in the menu, not paused). Once over it stays over for the run (StoryState event
 * `explore.done`, so Continue does not give the quiet again). URL: `?explore=0` skips it, `?explore=40` makes it 40 s (for trying things);
 * `?hunt=now` (her close at once, for trying the hunt) skips it too unless `explore` is given.
 */
export const EXPLORE = { min: 480, max: 720, after: 90 } as const;

export function exploreRequested(): number | null {
  if (typeof location === 'undefined') return null; const q = new URLSearchParams(location.search), v = q.get('explore');
  if (v === null || v === '') return q.get('hunt') === 'now' ? 0 : null;
  const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null;
}

export class Exploration {
  readonly length: number;
  /** seconds of play in this run */ t = 0;
  private meetingEnd = -1;
  constructor(rand: () => number, given: number | null = null, over = false) { this.length = over ? 0 : given ?? EXPLORE.min + (EXPLORE.max - EXPLORE.min) * rand(); }
  update(dt: number): void { this.t += dt; }
  /** the first meeting has just ended */ met(): void { this.meetingEnd = this.t; }
  get over(): boolean { return this.t >= this.length; }
  /** hold the hunt back now (`meeting`: the first meeting is running) */
  hold(meeting: boolean): boolean { return meeting || this.t < this.length || (this.meetingEnd >= 0 && this.t < this.meetingEnd + EXPLORE.after); }
  /** seconds of the quiet left (0 when over), for the street scares' pacing */ get left(): number { return Math.max(0, this.length - this.t, this.meetingEnd >= 0 ? this.meetingEnd + EXPLORE.after - this.t : 0); }
}
