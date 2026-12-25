/**
 * Crouching, as states and a posture (Ram's crouch notes, Dec 25; docs/CHARACTER_REALISM/LOCOMOTION.md section 2d). Numbers only, no three.js, so that it can
 * be tested. HumanAnimator lays the posture on the body; Locomotion uses the speeds; PlayerController uses the height against overhangs.
 *
 * States: STANDING_IDLE, STANDING_WALK, STANDING_RUN, CROUCH_ENTER, CROUCH_IDLE, CROUCH_WALK, CROUCH_FAST, CROUCH_EXIT. They are read from the posture rather
 * than driving it: each part of the body (the knees and pelvis drop, the trunk's bend, the head coming back up) chases its own target on its own damped spring,
 * the knees first and the trunk a beat later, so a change of mind halfway down (C pressed twice quickly, a sprint, a blow) just turns the movement round where
 * it is, with no jump. That is how a person moves (Burdett 1982 and Schenkman et al. 1990 on sit-to-stand and stand-to-squat: the knees and hips start
 * together, the trunk flexes over the feet to keep the centre of mass over them, then extends last on the way up), and what an inertialized blend between
 * authored clips gives in the RE remakes and TLOU2.
 *
 * Going down: the knees bend, the pelvis goes back and down, the trunk leans forward a beat later, the head dips with it and comes back up to look ahead; the rear
 * foot steps back onto its toes (a staggered stance, one knee lower, as every reference crouch shows). Getting up: the trunk tips forward first to bring the
 * weight over the feet, the legs extend, the trunk comes up last, and the body rises a hair past standing and settles (the pelvis spring is a little
 * underdamped). Standing up needs headroom: under an overhang lower than a standing person she stays down.
 */
export type CrouchState = 'STANDING_IDLE' | 'STANDING_WALK' | 'STANDING_RUN' | 'CROUCH_ENTER' | 'CROUCH_IDLE' | 'CROUCH_WALK' | 'CROUCH_FAST' | 'CROUCH_EXIT';

/** All the numbers, in one place (Ram: configurable). Lengths in metres, angles in degrees, speeds in m/s. */
export const CROUCH_CFG = {
  /** how far the pelvis comes down: crouched still (a deep crouch, hips not far above the heels), walking, moving fast */ drop: { idle: 0.47, walk: 0.40, fast: 0.33 },
  /** how far the pelvis goes back behind the feet, to keep the weight over the middle of the feet as the knees come forward */ back: { idle: 0.10, walk: 0.06, fast: 0.05 },
  /** forward bend of the pelvis and of the trunk on top of it */ hips: { idle: 18, walk: 15, fast: 20 }, trunk: { idle: 26, walk: 22, fast: 34 },
  /** share of the forward bend the neck and head give back, so she looks ahead, not at the floor */ headBack: 0.8,
  /** the rear (right) foot back this far when crouched still, up on its toes by this much */ stagger: 0.17, rearHeel: 34,
  /** wider stance per foot, toe-out */ stance: 0.05, toeOut: 10,
  /** speeds: a crouched walk and a fast crouch (shift held while crouched), accelerations and braking */ walk: 0.85, fast: 1.7, accel: 3.2, decel: 5.0,
  /** the springs (rad/s): the knees and pelvis, the trunk (it follows a beat later), the head; the pelvis is a little underdamped so getting up settles */ legs: 9, trunkRate: 7, headRate: 6, settle: 0.78,
  /** the trunk starts this long after the knees (s) */ trunkLag: 0.07,
  /** getting up from still: a kick forward to the trunk's spring (its share of a full crouch's bend, per second) that tips it ~7 degrees further over the feet before it comes up */ rise: 6,
  /** a standing person's height and a crouched one's (m): an overhang lower than standing + margin keeps her down */ standHeight: 1.75, crouchHeight: 1.2, margin: 0.05,
  /** speed bands for the states */ moving: 0.2, fastFrom: 1.25,
  /** shift held this long while moving crouched fast: she comes up into a run, the trunk rising last (the refs' crouch-to-run) */ breakAfter: 1.1,
};

interface Spring { x: number; v: number }
function damped(s: Spring, target: number, w: number, zeta: number, dt: number): void {
  if (dt <= 0) return;
  // semi-implicit, sub-stepped so any frame time is stable
  const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
  for (let i = 0; i < n; i++) { const a = -2 * zeta * w * s.v - w * w * (s.x - target); s.v += a * h; s.x += s.v * h; }
}

export interface CrouchPosture {
  /** pelvis drop (m), pelvis and trunk forward bend (degrees), head correction (degrees, applied back), rear foot back (m) and its heel up (degrees), stance and toe-out */
  drop: number; back: number; hips: number; trunk: number; head: number; stagger: number; rearHeel: number; stance: number; toeOut: number;
  /** 0..1 how crouched, for anything else that scales with it (camera, gait style) */ k: number;
}

export class Crouch {
  /** what the player asked for (C toggles it) */ wanted = false;
  state: CrouchState = 'STANDING_IDLE';
  /** true while an overhang keeps her from standing up */ blocked = false;
  /** the height she takes up now, for overhangs (m) */ height = CROUCH_CFG.standHeight;
  readonly posture: CrouchPosture = { drop: 0, back: 0, hips: 0, trunk: 0, head: 0, stagger: 0, rearHeel: 0, stance: 0, toeOut: 0, k: 0 };
  private readonly legs: Spring = { x: 0, v: 0 }; private readonly trunkS: Spring = { x: 0, v: 0 }; private readonly headS: Spring = { x: 0, v: 0 };
  private lag = 0; private down = false; private fastHeld = 0;

  toggle(): void { this.wanted = !this.wanted; }

  /** is she (or will she be) crouched: the speeds and the camera go by this */
  get crouched(): boolean { return this.down; }

  /**
   * `speed` how fast she is going (m/s), `fast` shift held, `headroom` the lowest overhang over her (m, Infinity for open sky), `stop` a sprint or a blow that
   * should stand her up (ignored while an overhang keeps her down).
   */
  update(dt: number, speed: number, fast: boolean, headroom: number, stop = false): CrouchState {
    const C = CROUCH_CFG, canStand = headroom >= C.standHeight + C.margin;
    const moving = speed > C.moving, quick = moving && (fast || speed > C.fastFrom);
    this.fastHeld = this.down && fast && moving ? this.fastHeld + dt : 0;
    if ((stop || this.fastHeld > C.breakAfter) && canStand) { this.wanted = false; this.fastHeld = 0; }
    const wasDown = this.down;
    this.down = this.wanted || (wasDown && !canStand);                                 // an overhang keeps her down whatever is asked (but never pulls her down)
    this.blocked = this.down && !this.wanted && !canStand;
    if (this.down && !wasDown) this.lag = C.trunkLag;
    if (!this.down && wasDown) { this.lag = 0; this.trunkS.v += C.rise * Math.max(0, 1 - speed / 0.8); }   // getting up from still: the weight forward over the feet first (on the move it is already over them)
    const band = !this.down ? null : quick ? 'fast' : moving ? 'walk' : 'idle';
    const want = band ? { drop: C.drop[band], hips: C.hips[band], trunk: C.trunk[band] } : { drop: 0, hips: 0, trunk: 0 };
    // the knees and pelvis now; the trunk after its lag; the head after the trunk
    damped(this.legs, want.drop / C.drop.idle, C.legs, this.down ? 1 : C.settle, dt);
    this.lag = Math.max(0, this.lag - dt);
    damped(this.trunkS, this.lag > 0 ? this.trunkS.x : (want.hips + want.trunk) / (C.hips.idle + C.trunk.idle), C.trunkRate, 1, dt);
    damped(this.headS, this.trunkS.x, C.headRate, 1, dt);
    const k = Math.max(0, Math.min(1.1, this.legs.x)), t = this.trunkS.x, P = this.posture, still = band === 'idle' ? 1 : 0;
    P.k = Math.max(0, Math.min(1, k));
    P.drop = Math.max(-0.02, this.legs.x) * C.drop.idle; P.back += (Math.max(0, this.legs.x) * (band ? C.back[band] : C.back.idle) - P.back) * Math.min(1, dt * 6);                               // (a hair below zero: the rise past standing as she settles)
    P.hips = t * C.hips.idle; P.trunk = t * C.trunk.idle; P.head = this.headS.x * (C.hips.idle + C.trunk.idle) * C.headBack;
    P.stance = C.stance * P.k; P.toeOut = C.toeOut * P.k;
    // the staggered stance only crouched still (walking, the gait places the feet)
    const st = (P.stagger / C.stagger) + ((still * P.k) - P.stagger / C.stagger) * Math.min(1, dt * 5);
    P.stagger = st * C.stagger; P.rearHeel = st * C.rearHeel;
    this.height = C.standHeight - (C.standHeight - C.crouchHeight) * Math.min(1, P.drop / C.drop.walk);
    // the state, read from where the body is
    const goingDown = this.down && k < 0.85 * (want.drop / C.drop.idle), comingUp = !this.down && k > 0.08;
    this.state = goingDown ? 'CROUCH_ENTER' : comingUp ? 'CROUCH_EXIT'
      : this.down ? (band === 'fast' ? 'CROUCH_FAST' : band === 'walk' ? 'CROUCH_WALK' : 'CROUCH_IDLE')
      : !moving ? 'STANDING_IDLE' : speed > 2.4 ? 'STANDING_RUN' : 'STANDING_WALK';
    return this.state;
  }
}
