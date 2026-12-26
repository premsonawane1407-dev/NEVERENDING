import { advanceBreath, aimSway, mechanicalSpread, type AimSway } from './aim';
import { RECOIL, recoilCurve } from './shot';
import { BreathModel, HeartModel } from '../audio/body/Breathing';
import { Cylinder, type PullResult } from './cylinder';
import { GunState } from './GunState';
import { Reload } from './reload';
import type { GunPose } from '../player/ViewModel';

/**
 * The player's revolver (docs/EXPANSION/GUN_PLAN.md): owns the state machine, the six chambers, the aim's wander and the trigger, and gives the
 * first-person view (ViewModel) and the third-person figure (SurvivorFigure, through PlayerBody) one pose a frame. Keys: 1 or H draws and puts it away;
 * the right mouse button, held, raises it (in third person that is also the "focus" turn toward the view, as the Resident Evil remakes aim over the
 * shoulder); the left button, held, pulls the trigger once it is up; the middle button thumbs the hammer back.
 *
 * The trigger (a Colt Detective Special, double action): the left button held pulls it through its long stroke in TRIGGER.da seconds; the hammer rises
 * with it and the cylinder turns, locking at TRIGGER.lock of the way; at the end the hammer falls. Let go early and the trigger goes forward, and the
 * cylinder stays as far as it got; let go after it locked and it has turned one chamber with nothing fired (a "staged" trigger). Cocked by thumb first,
 * the turn is done, the trigger has already moved back most of its travel, and a short light pull (TRIGGER.sa) drops the hammer. After the hammer
 * falls the trigger stays back until the button is let go, and the gun has to come back down from its flip (RECOIL.again) before the next pull: so a
 * frightened person cannot empty it in a second, and each shot is a decision, as the plan wants.
 *
 * The story gives it (G6: the detective's revolver beside his page in the empty house, src/story/StoryHost.ts); `?gun` in the address hands it over at the start for testing,
 * found as the plan says: four fired cases and two live rounds.
 */
/** what the body is doing: how frightened (0..1), how hard it works (0 still .. 0.15 walking .. 0.6 running .. 1 sprinting), crouched 0..1, speed m/s */
export interface BodyFeel { fear: number; effort: number; crouch: number; speed: number; hiding: boolean }

export const GUN_KEYS = { toggle: ['Digit1', 'KeyH'], aim: 'Mouse2', fire: 'Mouse0', cock: 'Mouse1', reload: 'KeyR' };

/**
 * The trigger's times (s) and travel (0..1). A Detective Special's double-action pull is about 11 to 12 lb through a long stroke; at a careful pace
 * that is a quarter to a third of a second (GUN_PLAN.md: 0.3 s). Single action: about 4 lb and a short break, under a tenth. The cylinder locks a
 * little before the hammer falls (the cylinder stop drops into its notch at about three quarters of the stroke); a released trigger returns in about
 * a tenth of a second on its spring. Thumbing the hammer back takes a fifth of a second.
 */
export const TRIGGER = { da: 0.3, sa: 0.08, lock: 0.75, back: 0.1, cock: 0.2, /** cocking brings the trigger back this far by itself */ cockedTravel: 0.7 };

/** What the trigger did this frame: the hammer fell on a live round (bang) or on a fired case or an empty chamber (click), and where the sights were. */
export interface GunShot {
  result: PullResult;
  /** the aim's wander at the instant (degrees, + right, + up), as GunPose.swayYaw / swayPitch */ swayYaw: number; swayPitch: number;
  /** the gun's own spread (radians, + right, + up) */ spreadYaw: number; spreadPitch: number;
  /** fired single action */ cocked: boolean;
}

export interface GunControls {
  /** the aim button is down */ aim: boolean;
  /** the fire button is down */ fire: boolean;
  /** the hands are needed for something else (climbing through a window, throwing, examining, in her grip) */ busy: boolean;
  /** R is held (a short press checks the cylinder, held it reloads) */ reload?: boolean;
}

export class GunHost {
  readonly state = new GunState();
  /** checking and reloading (src/gun/reload.ts) */ readonly reload = new Reload();
  cylinder = Cylinder.found(2);
  private breathPhase = 0; private time = 0;
  /** the same breath and heart models the body's sounds use (audio/body/Breathing.ts), run here so that the aim follows the breathing without the sound engine */
  private readonly breath = new BreathModel(seeded(31)); private readonly heart = new HeartModel();
  private readonly sway: AimSway = { yaw: 0, pitch: 0 };
  readonly pose: GunPose = { drawn: 0, aim: 0, swayYaw: 0, swayPitch: 0, onTrigger: 0, pull: 0, recoil: 0, flash: 0, hammer: 0, trigger: 0, crane: 0, turn: 0, eject: 0, chambers: this.cylinder.chambers, reload: this.reload };
  /** the cylinder's turn as drawn (chambers turned from the modelled position; follows `cylinder.top`) */
  private turnShown = 0;
  /** the trigger's travel 0..1 */ private pullT = 0;
  /** the hammer has fallen, or the cylinder has turned on a staged pull: the trigger goes forward without turning anything until it is let go and back */
  private returning = false;
  /** the trigger has to be let go before another pull (after the hammer fell, the finger is still back) */ private needRelease = false;
  /** the cylinder has locked on this pull */ private locked = false;
  /** how far the cylinder was turned by a pull that was let go before it locked (0..1 of a chamber) */ private partTurn = 0;
  /** the hammer as drawn while cocked (0..1, it takes TRIGGER.cock to come back) */ private hammerShown = 0;
  /** seconds since the last shot */ sinceShot = Infinity;
  /** what the trigger did this frame (null: nothing) */ shot: GunShot | null = null;
  /** shots and clicks so far (for the tools) */ shots = 0; clicks = 0;
  /** the hammer was thumbed back this frame */ cockedNow = false;
  /** how much of the aim's wander there is (difficulty: hunt/difficulty.ts GUN_BY_LEVEL) */ swayK = 1;
  /** loose rounds in the coat pocket */ loose = 0;
  /** fired cases dropped this frame (they fall to the floor: a clatter she can hear a few metres off) */ casingsNow = 0;
  /** the view's jolt from the last shot (degrees, + up, + right): PlayMode adds it to the camera */ readonly kick = { pitch: 0, yaw: 0 };
  private kickSide = 0; private flashFrame = 9;
  private readonly rng = seeded(97);

  /** Hand the gun over (found): as the detective left it, `live` rounds left (difficulty: two, one on Extreme). */
  give(live = 2, loose = this.loose): void {
    this.state.owned = true; this.loose = loose; this.cylinder = Cylinder.found(live); this.pose.chambers = this.cylinder.chambers; this.turnShown = this.turnFor(this.cylinder.top);
    this.pullT = 0; this.returning = this.needRelease = this.locked = false; this.partTurn = this.hammerShown = 0; this.sinceShot = Infinity;
  }

  /** What is in the gun and the pocket, to keep between visits (StoryState.gun): the six chambers as l(ive), f(ired), e(mpty), the chamber under the hammer, the loose rounds. */
  saved(): { chambers: string; top: number; loose: number } { const c = this.cylinder; return { chambers: c.chambers.map((ch) => ch[0]).join(''), top: c.top, loose: this.loose }; }
  /** Hand back a gun kept from an earlier visit (saved()): shut, hammer down, as it was put away. */
  restore(k: { chambers: string; top: number; loose: number }): void {
    this.give(0, k.loose); const c = this.cylinder, map = { l: 'live', f: 'fired', e: 'empty' } as const;
    for (let i = 0; i < 6; i++) c.chambers[i] = map[(k.chambers[i] ?? 'e') as 'l' | 'f' | 'e'] ?? 'empty';
    c.top = ((k.top % 6) + 6) % 6; this.turnShown = this.turnFor(c.top);
  }

  /** chambers turned from the modelled position so that chamber `top` is under the hammer: a clockwise turn brings chamber (top - 1) up */
  private turnFor(top: number): number { return (6 - top) % 6; }

  /**
   * One frame. `pressed`/`n`: the keys pressed since the last frame; `c`: the buttons held and whether the hands are needed for something else.
   * After it, `shot` says whether the hammer fell this frame.
   */
  update(dt: number, pressed: readonly string[], n: number, c: GunControls, feel: BodyFeel): GunPose {
    this.time += dt; this.shot = null; this.cockedNow = false; this.casingsNow = 0; let toggle = false, cockKey = false, rKey = false;
    for (let i = 0; i < n; i++) { const k = pressed[i]!; if (GUN_KEYS.toggle.includes(k)) toggle = true; else if (k === GUN_KEYS.cock) cockKey = true; else if (k === GUN_KEYS.reload) rKey = true; }
    const st = this.state, cyl = this.cylinder, T = TRIGGER, rl = this.reload;
    // checking and reloading: only with the gun lowered in the hand; raising it, putting it away or the hands being needed stops it (the cylinder is shut first)
    const was = rl.active;
    rl.update(dt, { press: rKey, held: !!c.reload, stop: c.aim || toggle || c.busy || !st.owned, fear: feel.fear }, st.phase === 'lowered' && !c.busy && this.pullT <= 0, cyl, () => this.loose, () => (this.loose > 0 ? (this.loose--, true) : false));
    for (const e of rl.events) if (e === 'ejected') this.casingsNow = rl.dropped;
    const handsOnIt = rl.active || was;
    st.update(dt, { toggle: toggle && !handsOnIt, aim: c.aim && !handsOnIt, busy: c.busy });
    if (dt > 0) this.sinceShot += dt;
    this.breath.update(dt, { effort: feel.effort, fear: feel.fear, hiding: feel.hiding, near: false, alive: true }); this.heart.update(dt, feel.fear, this.breath.debt, true);
    this.breathPhase = advanceBreath(this.breathPhase, this.breath.rate, dt);
    aimSway({ time: this.time, fear: feel.fear, breathRate: this.breath.rate, debt: this.breath.debt, pulse: this.heart.pulse, heart: this.heart.level, held: st.held, pull: this.pullT, cocked: cyl.cocked, crouch: feel.crouch, speed: feel.speed }, this.breathPhase, this.sway);
    const p = this.pose; p.drawn = st.drawn; p.aim = st.aim; p.swayYaw = this.sway.yaw * this.swayK; p.swayPitch = this.sway.pitch * this.swayK;

    // the hammer: thumbed back (only with the gun in the hand and the trigger forward); eased down without a shot when the gun is put away
    if (cockKey && !c.busy && !rl.active && st.drawn >= 1 && st.phase !== 'stowing' && this.pullT <= 0 && !this.returning && !cyl.cocked && !cyl.open) {
      const from = this.turnFor(cyl.top) + this.partTurn; if (cyl.cock()) { this.turnShown = from; this.partTurn = 0; this.cockedNow = true; }
    }
    if (st.phase === 'stowing' && cyl.cocked && this.pullT <= 0) cyl.decock();
    this.hammerShown = cyl.cocked ? Math.min(1, this.hammerShown + dt / T.cock) : 0;

    // the trigger
    const canPull = st.ready && !c.busy && !this.needRelease && !this.returning && !cyl.open && this.sinceShot >= RECOIL.again;
    if (!c.fire) this.needRelease = false;
    if (c.fire && canPull) {
      this.pullT = Math.min(1, this.pullT + dt / (cyl.cocked ? T.sa : T.da));
      if (!cyl.cocked && this.pullT >= T.lock) this.locked = true;
      if (this.pullT >= 1) {
        const wasCocked = cyl.cocked, r = cyl.pull()!;
        this.turnShown = this.turnFor(cyl.top); this.partTurn = 0; this.locked = false; this.returning = true; this.needRelease = true; this.hammerShown = 0;
        const sp = mechanicalSpread(this.rng(), this.rng());
        this.shot = { result: r, swayYaw: p.swayYaw, swayPitch: p.swayPitch, spreadYaw: sp.yaw, spreadPitch: sp.pitch, cocked: wasCocked };
        if (r === 'bang') { this.shots++; this.sinceShot = 0; this.kickSide = (this.rng() * 2 - 1) * RECOIL.kickSide; this.flashFrame = 0; } else this.clicks++;
      }
    } else if (this.pullT > 0) {
      // let go (or the gun went down) part way: a pull that got past the lock has turned the cylinder; one that did not leaves it where it got
      if (!this.returning) {
        if (this.locked) { cyl.index(); this.turnShown = this.turnFor(cyl.top); this.partTurn = 0; this.locked = false; this.returning = true; }
        else if (!cyl.cocked) this.partTurn = Math.max(this.partTurn, this.rotFor(this.pullT));
      }
      if (!c.fire || this.returning) this.pullT = Math.max(0, this.pullT - (this.needRelease ? 0 : dt / T.back));
    }
    if (this.pullT <= 0) this.returning = false;

    // the finger goes onto the trigger only once the gun is up (the rule every course teaches: finger off the trigger until on target)
    const onT = st.ready || this.pullT > 0 ? 1 : 0; p.onTrigger += (onT - p.onTrigger) * Math.min(1, dt * 10);
    // the cylinder shown: where the chambers are, plus how far a pull has turned it (a turn takes the hammer's travel, so it is never seen to jump)
    const want = this.turnFor(cyl.top); let d = want - (this.turnShown % 6); if (d < -3) d += 6; if (d > 3) d -= 6; this.turnShown += d * Math.min(1, dt * 20);
    const rot = cyl.cocked || this.returning ? 0 : Math.max(this.partTurn, this.rotFor(this.pullT)); p.turn = this.turnShown + rot;
    // the hammer rises with a double-action pull and falls at the break; cocked, it is back; the trigger moves back with the hammer when it is thumbed
    p.hammer = cyl.cocked ? this.hammerShown : this.returning ? 0 : Math.min(1, this.pullT / 0.97);
    p.trigger = cyl.cocked ? T.cockedTravel * this.hammerShown + (1 - T.cockedTravel) * this.pullT : this.pullT; p.pull = p.trigger;
    // recoil and the flash (the flash is drawn on the frame of the shot and, faintly, the next: a real one is over in a millisecond or two)
    p.recoil = this.sinceShot < 2 ? recoilCurve(this.sinceShot) : 0;
    this.kick.pitch = RECOIL.kick * p.recoil; this.kick.yaw = this.kickSide * p.recoil;
    p.flash = this.flashFrame === 0 ? 1 : this.flashFrame === 1 ? 0.3 : 0; if (dt > 0 && this.flashFrame < 9) this.flashFrame++;
    return p;
  }

  /** how far through its turn (0..1 of a chamber) the cylinder is at trigger travel `t`: the hand turns it from the start, locked at TRIGGER.lock */
  private rotFor(t: number): number { const u = Math.max(0, Math.min(1, t / TRIGGER.lock)); return u * u * (3 - 2 * u); }
  /** the trigger's travel 0..1 (for the tools) */
  get triggerTravel(): number { return this.pullT; }

  /** The gun is in the hands (drawn or being drawn): the torch is in the left hand. */
  get inHand(): boolean { return this.state.inHand; }
}

/** a small seeded generator for the breath's unevenness */
function seeded(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** `?gun` in the address: the revolver from the start (until the story places it). */
export const gunRequested = (): boolean => typeof location !== 'undefined' && /[?&]gun(=|&|$)/.test(location.search);
