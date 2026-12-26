/**
 * Moves that play a motion-capture clip (player/MocapClips.ts) instead of the walk: a jump, a vault over a low fence, a duck under a low beam. Chosen from
 * what she is doing and what is just ahead of her, the way TLOU2 picks a vault or a climb from one button by what is in front (and the RE remakes their
 * context actions): Space by a low fence (picket, chain-link: up to 1.3 m) vaults it; Space in the open jumps (a standing jump, or a running leap); running
 * at a beam lower than she stands ducks under it on its own. A privacy fence (1.9 m) is not vaulted: Space there climbs it (gameplay/FenceClimb.ts).
 */
import type { Collider, CollisionWorld } from '../../physics/Collision2D';

export const MOVES = {
  /** the highest obstacle top she vaults (m): a hand-on vault over a waist-to-chest high fence */ vaultMax: 1.3,
  /** how far ahead (m) a fence can be to vault it, and the width of her path checked */ reach: 1.2, path: 0.25,
  /** a beam she ducks under: its underside between these heights (m), when she runs at it faster than duckSpeed (m/s) within duckReach (m) */ duckMin: 0.95, duckMax: 1.75, duckSpeed: 2.0, duckReach: 1.2,
  /** Space faster than this (m/s) is a running leap, slower a standing jump */ runningJump: 2.2,
  /** how much higher than the fence she is taken to clear it (m) */ clearance: 0.1,
  /** how tall she is while ducking (m) */ duckHeight: 1.1,
};

export interface Move { /** for a vault: how far ahead the fence is (m), so the clip's leap can be lined up on it */ at?: number; clip: 'jump-forward' | 'run-jump-over' | 'duck-under'; /** the obstacle top she clears (PlayerController.over) */ over: number; /** how tall she is during it (PlayerController.height) */ height: number; why: 'jump' | 'leap' | 'vault' | 'duck' }

/** what is along her path ahead: the nearest low obstacle (with a top) and the lowest overhang, within `reach` */
export function ahead(world: CollisionWorld, x: number, z: number, heading: number, reach: number, r: number): { low: Collider | null; lowAt: number; tall: number; beam: number; beamAt: number } {
  const sx = Math.sin(heading), sz = Math.cos(heading); let low: Collider | null = null, lowAt = Infinity, tall = Infinity, beam = Infinity, beamAt = Infinity;
  for (let d = 0.3; d <= reach + 1e-6; d += 0.15) {
    for (const c of world.overlapping(x + sx * d, z + sz * d, r)) {
      if (c.ceiling !== undefined) { if (c.ceiling < beam) { beam = c.ceiling; beamAt = d; } continue; }
      if (c.top !== undefined && c.top <= MOVES.vaultMax) { if (!low || d < lowAt) { low = c; lowAt = d; } continue; }
      tall = Math.min(tall, d);                                                          // something she cannot go over (a wall, a house, a tree)
    }
  }
  return { low, lowAt, tall, beam, beamAt };
}

/** the move to make now, if any: `jump` = Space was pressed this step; `speed` m/s; `crouched`: no jumps from a crouch */
export function chooseMove(world: CollisionWorld, x: number, z: number, heading: number, speed: number, jump: boolean, crouched: boolean): Move | null {
  if (crouched) return null;
  const a = ahead(world, x, z, heading, Math.max(MOVES.reach, MOVES.duckReach), MOVES.path);
  if (jump) {
    // a low fence ahead, nothing taller in front of it: vault it
    if (a.low && a.lowAt <= MOVES.reach && a.tall > a.lowAt + 0.6) return { clip: 'run-jump-over', over: a.low.top! + MOVES.clearance, height: Infinity, why: 'vault', at: a.lowAt };
    if (a.tall <= 0.6) return null;                                                      // facing a wall: nowhere to jump
    return speed > MOVES.runningJump ? { clip: 'run-jump-over', over: 0, height: Infinity, why: 'leap' } : { clip: 'jump-forward', over: 0, height: Infinity, why: 'jump' };
  }
  if (speed > MOVES.duckSpeed && a.beam >= MOVES.duckMin && a.beam <= MOVES.duckMax && a.beamAt <= MOVES.duckReach) return { clip: 'duck-under', over: 0, height: MOVES.duckHeight, why: 'duck' };
  return null;
}

/**
 * Reactions that play a clip without a key: she flinches and ducks when she first catches sight of the Huntress, and, left standing still a while, looks
 * round about her. (No stagger when she is hit yet: the CMU stumbles are a small stumble on a turn or a walk into someone, not a blow; the hunt's camera
 * jolt carries the hit until a real hit reaction is found.) Real people standing alone in the dark check over their shoulders; RE2's Leon and TLOU2's Ellie do the same when the
 * player stops (their idle looks), and Alan Wake 2's Saga flinches at a sudden sight. The look is broken off the moment she moves.
 */
export const REACT = {
  /** standing still this long (s, a random time between these) before she looks round */ idleMin: 9, idleMax: 16,
  /** she counts as still below this (m/s); a look round is broken off above `breakAt` */ still: 0.1, breakAt: 0.35,
  /** a flinch needs her slower than this (m/s): the clip is a standing duck */ flinchBelow: 2.6,
};
export type ReactClip = 'startle-duck' | 'look-around';
export class Reactions {
  private idle = 0; private wait: number; private looking = false; private queued: 'seen' | null = null;
  constructor(private readonly rnd: () => number = Math.random) { this.wait = this.between(); }
  private between(): number { return REACT.idleMin + (REACT.idleMax - REACT.idleMin) * this.rnd(); }
  /** something happened to her (the hunt's 'seen': the first sight of the Huntress): react at the next step */
  happen(kind: 'seen'): void { this.queued = kind; }
  /**
   * One step. `busy`: a clip that moves her (a jump, a vault) is playing; `held`: the Huntress has hold of her; `clipOn`: any clip is playing.
   * Returns a clip to start, 'break' to fade the look round out, or null.
   */
  step(dt: number, speed: number, crouched: boolean, clipOn: boolean, busy: boolean, held: boolean): ReactClip | 'break' | null {
    const q = this.queued; this.queued = null;
    if (q === 'seen' && !busy && !held && speed < REACT.flinchBelow && !crouched) { this.reset(); return 'startle-duck'; }
    if (this.looking) { if (!clipOn) this.reset(); else if (speed > REACT.breakAt || crouched) { this.reset(); return 'break'; } return null; }
    if (speed > REACT.still || crouched || clipOn || held) { this.idle = 0; return null; }
    this.idle += dt; if (this.idle < this.wait) return null;
    this.idle = 0; this.wait = this.between(); this.looking = true; return 'look-around';
  }
  private reset(): void { this.idle = 0; this.looking = false; this.wait = this.between(); }
  /** not in the third-person view: forget what happened and start the idle count again */
  clear(): void { this.queued = null; this.reset(); }
}
