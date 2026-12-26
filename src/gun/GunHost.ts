import { advanceBreath, aimSway, type AimSway } from './aim';
import { BreathModel, HeartModel } from '../audio/body/Breathing';
import { Cylinder } from './cylinder';
import { GunState } from './GunState';
import type { GunPose } from '../player/ViewModel';

/**
 * The player's revolver (docs/EXPANSION/GUN_PLAN.md): owns the state machine, the six chambers and the aim's wander, and gives the first-person view
 * (ViewModel) and the third-person figure (SurvivorFigure, through PlayerBody) one pose a frame. Keys: 1 or H draws and puts it away; the right mouse
 * button, held, raises it (in third person that is also the "focus" turn toward the view, as the Resident Evil remakes aim over the shoulder).
 *
 * Until the story gives it (stage 7: the detective's revolver in the abandoned house), `?gun` in the address hands it over at the start for testing,
 * found as the plan says: four fired cases and two live rounds.
 */
/** what the body is doing: how frightened (0..1), how hard it works (0 still .. 0.15 walking .. 0.6 running .. 1 sprinting), crouched 0..1, speed m/s */
export interface BodyFeel { fear: number; effort: number; crouch: number; speed: number; hiding: boolean }

export const GUN_KEYS = { toggle: ['Digit1', 'KeyH'], aim: 'Mouse2' };

export class GunHost {
  readonly state = new GunState();
  cylinder = Cylinder.found(2);
  private breathPhase = 0; private time = 0;
  /** the same breath and heart models the body's sounds use (audio/body/Breathing.ts), run here so that the aim follows the breathing without the sound engine */
  private readonly breath = new BreathModel(seeded(31)); private readonly heart = new HeartModel();
  private readonly sway: AimSway = { yaw: 0, pitch: 0 };
  readonly pose: GunPose = { drawn: 0, aim: 0, swayYaw: 0, swayPitch: 0, onTrigger: 0, pull: 0, recoil: 0, hammer: 0, trigger: 0, crane: 0, turn: 0, eject: 0, chambers: this.cylinder.chambers };
  /** the cylinder's turn as drawn (chambers turned from the modelled position; follows `cylinder.top`) */
  private turnShown = 0;

  /** Hand the gun over (found): as the detective left it, `live` rounds left (difficulty: two, one on Extreme). */
  give(live = 2): void { this.state.owned = true; this.cylinder = Cylinder.found(live); this.pose.chambers = this.cylinder.chambers; this.turnShown = this.turnFor(this.cylinder.top); }

  /** chambers turned from the modelled position so that chamber `top` is under the hammer: a clockwise turn brings chamber (top - 1) up */
  private turnFor(top: number): number { return (6 - top) % 6; }

  /**
   * One frame. `pressed`/`n`: the keys pressed since the last frame; `aimHeld`: the aim button is down; `busy`: the hands are needed for something
   * else (climbing through a window, throwing, examining, in her grip).
   */
  update(dt: number, pressed: readonly string[], n: number, aimHeld: boolean, busy: boolean, feel: BodyFeel): GunPose {
    this.time += dt; let toggle = false;
    for (let i = 0; i < n; i++) if (GUN_KEYS.toggle.includes(pressed[i]!)) toggle = true;
    const st = this.state; st.update(dt, { toggle, aim: aimHeld, busy });
    this.breath.update(dt, { effort: feel.effort, fear: feel.fear, hiding: feel.hiding, near: false, alive: true }); this.heart.update(dt, feel.fear, this.breath.debt, true);
    this.breathPhase = advanceBreath(this.breathPhase, this.breath.rate, dt);
    aimSway({ time: this.time, fear: feel.fear, breathRate: this.breath.rate, debt: this.breath.debt, pulse: this.heart.pulse, heart: this.heart.level, held: st.held, pull: this.pose.pull, cocked: this.cylinder.cocked, crouch: feel.crouch, speed: feel.speed }, this.breathPhase, this.sway);
    const p = this.pose; p.drawn = st.drawn; p.aim = st.aim; p.swayYaw = this.sway.yaw; p.swayPitch = this.sway.pitch;
    // the finger goes onto the trigger only once the gun is up (the rule every course teaches: finger off the trigger until on target)
    const onT = st.ready ? 1 : 0; p.onTrigger += (onT - p.onTrigger) * Math.min(1, dt * 10);
    // the cylinder shown turns to where the chambers are (a turn takes the hammer's travel, so it is never seen to jump)
    const want = this.turnFor(this.cylinder.top); let d = want - (this.turnShown % 6); if (d < -3) d += 6; if (d > 3) d -= 6; this.turnShown += d * Math.min(1, dt * 20); p.turn = this.turnShown;
    p.hammer = this.cylinder.cocked ? 1 : p.pull; p.trigger = p.pull;
    p.recoil = Math.max(0, p.recoil - dt / 0.35);
    return p;
  }

  /** The gun is in the hands (drawn or being drawn): the torch is in the left hand. */
  get inHand(): boolean { return this.state.inHand; }
}

/** a small seeded generator for the breath's unevenness */
function seeded(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** `?gun` in the address: the revolver from the start (until the story places it). */
export const gunRequested = (): boolean => typeof location !== 'undefined' && /[?&]gun(=|&|$)/.test(location.search);
