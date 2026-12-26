/**
 * The revolver in the player's hands, as a state machine (docs/EXPANSION/GUN_PLAN.md). Pure: inputs in, phases and blend values out; the first-person
 * view (player/ViewModel.ts) and the third-person figure pose themselves from it.
 *
 *  away  --draw-->  drawing (the torch passes to the left hand below the frame, the gun comes out of the coat)  -->  lowered (gun by the thigh, torch carried)
 *  lowered --aim held-->  raising  -->  aimed (both hands up, the torch under the gun: the Harries hold)  --released-->  lowering  -->  lowered
 *  lowered --draw-->  putting away  -->  away (the torch back to the right hand); asked to put away while it is up, it comes down first
 *
 * Times: a trained officer's draw to a first shot is about 1.5 s; drawing to a low ready from a coat pocket, untrained and frightened, about a second.
 * Raising from low ready to the eyes 0.35 s (the plan); lowering 0.3 s.
 */
export type GunPhase = 'away' | 'drawing' | 'lowered' | 'raising' | 'aimed' | 'lowering' | 'stowing';

export const GUN_TIMES = { draw: 1.05, stow: 0.95, raise: 0.35, lower: 0.3 };

export interface GunInput {
  /** the draw / put away key was pressed this frame */ toggle: boolean;
  /** the aim button is held */ aim: boolean;
  /** something else has the hands (climbing through a window, throwing, examining, in her grip): the gun lowers and cannot be raised */ busy: boolean;
}

export class GunState {
  phase: GunPhase = 'away';
  /** seconds into the current phase */ t = 0;
  /** the player has the gun at all (found it) */ owned = false;
  /** seconds the gun has been fully up (for the aim's settling) */ held = 0;
  /** put away was asked for while it was up: it comes down, then goes away */ private stowNext = false;

  /** 0 away .. 1 in the hand (and the torch in the left), eased */
  get drawn(): number {
    const T = GUN_TIMES;
    switch (this.phase) { case 'away': return 0; case 'drawing': return ease(this.t / T.draw); case 'stowing': return 1 - ease(this.t / T.stow); default: return 1; }
  }
  /** 0 lowered .. 1 aimed, eased */
  get aim(): number {
    const T = GUN_TIMES;
    switch (this.phase) { case 'raising': return ease(this.t / T.raise); case 'aimed': return 1; case 'lowering': return 1 - ease(this.t / T.lower); default: return 0; }
  }
  /** the hands are on the gun (drawn or being drawn): the torch is in the left hand */
  get inHand(): boolean { return this.phase !== 'away'; }
  /** fully up and steady enough to fire */
  get ready(): boolean { return this.phase === 'aimed'; }

  update(dt: number, i: GunInput): void {
    const T = GUN_TIMES; this.t += dt;
    const to = (p: GunPhase): void => { this.phase = p; this.t = 0; };
    if (!this.owned) { if (this.phase !== 'away') to('away'); this.stowNext = false; return; }
    if (i.toggle && (this.phase === 'raising' || this.phase === 'aimed' || this.phase === 'lowering')) this.stowNext = true;
    const aim = i.aim && !this.stowNext;
    switch (this.phase) {
      case 'away': if (i.toggle && !i.busy) to('drawing'); break;
      case 'drawing': if (this.t >= T.draw) to('lowered'); break;
      case 'stowing': if (this.t >= T.stow) to('away'); break;
      case 'lowered': if (i.toggle || this.stowNext) { this.stowNext = false; to('stowing'); } else if (aim && !i.busy) to('raising'); break;
      case 'raising': if (!aim || i.busy) { const k = this.aim; to('lowering'); this.t = (1 - k) * T.lower; } else if (this.t >= T.raise) { to('aimed'); this.held = 0; } break;
      case 'aimed': this.held += dt; if (!aim || i.busy) to('lowering'); break;
      case 'lowering': if (aim && !i.busy) { const k = this.aim; to('raising'); this.t = k * T.raise; } else if (this.t >= T.lower) to('lowered'); break;
    }
  }
}

/** smoothstep: limbs start and stop gently */
export const ease = (x: number): number => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
