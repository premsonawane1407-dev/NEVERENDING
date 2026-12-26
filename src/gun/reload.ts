import type { Cylinder } from './cylinder';

/**
 * Checking and reloading the revolver (docs/EXPANSION/GUN_PLAN.md, "Reloading and checking the rounds"). Pure: inputs and the cylinder in, a phase
 * and its progress out; the views (player/ViewModel.ts with src/gun/reloadPose.ts, hunt/SurvivorFigure.ts) pose the hands from them.
 *
 * How a Colt Detective Special is reloaded with loose rounds and a torch, from instruction footage and the plan:
 *  - open: the cylinder latch is drawn back by the right thumb and the cylinder pushed out to the left by the fingers of the left hand (here the
 *    torch hand: its light falls on the gun);
 *  - tuck: the torch goes under the left arm, so the left hand is free; its beam now points wherever the elbow points;
 *  - eject: the muzzle tipped up, the left thumb strikes the ejector rod and the fired cases drop out (the live rounds are pushed out too and caught
 *    by the fingers, then go back in: the plan's partial reload);
 *  - load: the muzzle down, one round at a time from the pocket into the chamber that will come up soonest (about 1.2 s each, slower frightened);
 *  - close: the cylinder pushed back in until it latches; untuck: the torch back into the left hand.
 * Checking (a short press of R): the cylinder swung out with the torch hand and tipped toward the eyes for a look (the brass of live rounds, the dark
 * primers of fired ones: the only way to count, as with a real revolver), then shut. Held past `RELOAD.hold`, a check becomes a reload when there is
 * anything to do. Pressing R again, raising the gun or putting it away stops a reload: it shuts the cylinder, and the rounds already in stay in.
 */
export type ReloadPhase = 'none' | 'open' | 'look' | 'tuck' | 'eject' | 'fetch' | 'insert' | 'close' | 'untuck';

/** seconds for each step (calm); fear stretches the loading by up to `fearSlow` */
export const RELOAD = {
  open: 0.42, look: 0.85, tuck: 0.45, eject: 0.7, fetch: 0.55, insert: 0.65, close: 0.4, untuck: 0.45,
  /** R held this long turns a check into a reload */ hold: 0.35,
  /** frightened hands fumble: the loading takes up to this much longer at full fear */ fearSlow: 0.6,
  /** how far a check swings the cylinder out (of its full travel) */ checkOpen: 0.85,
};

export interface ReloadInput {
  /** R was pressed this frame */ press: boolean;
  /** R is held */ held: boolean;
  /** stop: the gun is raised, put away, or the hands are needed (climbing, her grip) */ stop: boolean;
  /** 0..1 how frightened */ fear: number;
}

export type ReloadEvent = 'opened' | 'ejected' | 'loaded' | 'closed' | 'done';

export class Reload {
  phase: ReloadPhase = 'none';
  /** seconds into the phase */ t = 0;
  /** what was asked for */ mode: 'check' | 'reload' = 'check';
  /** stop at the next chance (shut the cylinder) */ private stopping = false;
  /** seconds since R went down (for the hold) */ private heldFor = 0;
  /** the chamber the round in the fingers goes into (insert), -1 none */ chamber = -1;
  /** how many fired cases the last eject dropped */ dropped = 0; private ejected = false;
  /** events this frame */ readonly events: ReloadEvent[] = [];

  get active(): boolean { return this.phase !== 'none'; }
  /** 0..1 through the current phase */
  get u(): number { const d = this.duration(this.phase); return d > 0 ? Math.min(1, this.t / d) : 1; }
  private slow = 1;
  duration(p: ReloadPhase): number {
    const R = RELOAD; switch (p) {
      case 'open': return R.open; case 'look': return R.look; case 'tuck': return R.tuck; case 'eject': return R.eject; case 'close': return R.close; case 'untuck': return R.untuck;
      case 'fetch': return R.fetch * this.slow; case 'insert': return R.insert * this.slow; default: return 0;
    }
  }

  /** Can anything be loaded or emptied: rounds in the pocket and room, or fired cases to get out? */
  static worth(c: Cylinder, loose: number): boolean { return c.fired() > 0 || (loose > 0 && c.hasRoom()); }

  /**
   * One frame. `ready`: the gun is in the hand and lowered (a check or a reload can start); `loose`: rounds in the pocket; `take()` takes one out
   * (returns false when there are none). The cylinder is opened, emptied, loaded and shut through `c`.
   */
  update(dt: number, i: ReloadInput, ready: boolean, c: Cylinder, loose: () => number, take: () => boolean): void {
    this.events.length = 0; this.slow = 1 + RELOAD.fearSlow * Math.max(0, Math.min(1, i.fear));
    if (i.held) this.heldFor += dt; else this.heldFor = 0;
    const to = (p: ReloadPhase): void => { this.phase = p; this.t = 0; };
    if (this.phase === 'none') {
      if (i.press && ready && !c.cocked) { this.mode = 'check'; this.stopping = false; this.heldFor = 0; to('open'); c.swingOut(); this.events.push('opened'); }
      return;
    }
    this.t += dt;
    // R again, or the gun wanted elsewhere: finish what the hand is doing and shut it
    if ((i.press && this.mode === 'reload' && this.phase !== 'open') || i.stop) this.stopping = true;
    // a check held long enough becomes a reload, when there is anything to do
    if (this.mode === 'check' && i.held && this.heldFor >= RELOAD.hold && !this.stopping && Reload.worth(c, loose()) && (this.phase === 'open' || this.phase === 'look')) this.mode = 'reload';
    const done = this.t >= this.duration(this.phase);
    switch (this.phase) {
      case 'open': if (done) to(this.stopping ? 'close' : this.mode === 'reload' ? 'tuck' : 'look'); break;
      case 'look': if (this.mode === 'reload' && !this.stopping) to('tuck'); else if (done || this.stopping) to('close'); break;
      case 'tuck': if (done) { if (this.stopping) to('close'); else if (c.fired() > 0) to('eject'); else this.nextRound(c, loose, to); } break;
      case 'eject':
        // the cases come free at the top of the rod's stroke (reloadPose: about half way through), and the rod springs back
        if (this.t >= this.duration('eject') * 0.55 && !this.ejected) { this.ejected = true; this.dropped = c.eject(); this.events.push('ejected'); }
        if (done) { this.ejected = false; if (this.stopping) to('close'); else this.nextRound(c, loose, to); }
        break;
      case 'fetch': if (done) { if (this.stopping) { to('close'); this.chamber = -1; } else if (take()) { to('insert'); this.chamber = this.nextChamber(c); } else to('close'); } break;
      case 'insert':
        if (done) { const ch = c.load(); this.chamber = -1; if (ch >= 0) this.events.push('loaded'); if (this.stopping) to('close'); else this.nextRound(c, loose, to); }
        break;
      case 'close': if (done) { c.close(); this.events.push('closed'); if (this.mode === 'reload') to('untuck'); else { to('none'); this.events.push('done'); this.reset(); } } break;
      case 'untuck': if (done) { to('none'); this.events.push('done'); this.reset(); } break;
      default: break;
    }
  }
  private reset(): void { this.mode = 'check'; this.stopping = false; this.chamber = -1; this.ejected = false; }
  private nextRound(c: Cylinder, loose: () => number, to: (p: ReloadPhase) => void): void { if (loose() > 0 && c.hasRoom()) to('fetch'); else to('close'); }
  /** the chamber Cylinder.load would fill (the empty one that comes under the hammer soonest) */
  private nextChamber(c: Cylinder): number { for (let k = 1; k <= 6; k++) { const ch = (c.top + 6 - k) % 6; if (c.chambers[ch] === 'empty') return ch; } return -1; }
}
