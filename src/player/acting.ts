/**
 * What the one you play does with their body beyond putting one foot in front of the other, worked out from what is happening to them: where they look,
 * how hard they breathe, how frightened they hold themselves, where the free hand goes. No three.js; numbers only, so that it can be tested.
 * Angles are radians against the way they face, + to their left.
 */
export interface Moment {
  speed: number; sprinting: boolean;
  /** how fast the body is turning (radians a second, + to their left) */ turn: number;
  /** while the hunt is on: how far the Huntress is and where, against the way they face */ threat: { distance: number; bearing: number } | null;
  wounded: boolean;
  /** how fast the view is being swung about (radians a second, yaw and pitch together) and where it points up or down (radians): a searching look raises the torch */
  look?: number; pitch?: number;
}
export interface Acting {
  /** head turn on top of where the player looks */ lookYaw: number; lookPitch: number;
  breathHz: number; breathDepth: number; tension: number; tremble: number; slump: number; elbow: number; sway: number; limp: number;
  /** bend (+ forward) and bank (+ to their left) of the upper body, degrees */ lean: number; bank: number;
  /** 0..1: the free hand drawn up to the chest; held against the side that hurts */ guard: number; clutch: number;
  /** 0..1: the torch arm pumping with the stride instead of held out */ pump: number;
  /** m/s of stepping on the spot, to turn round without sliding */ step: number;
  /** 0 torch lowered beside the leg, 0.5 carried at the hip, 1 raised to the shoulder to search (player/torchGrip.ts) */ raise: number;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const toward = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * (1 - Math.exp(-rate * dt));
function mulberry(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Performer {
  /** 0..1 out of breath */ exertion = 0;
  /** 0..1 frightened: rises quickly, leaves slowly */ fear = 0;
  private readonly rnd: () => number;
  private next = 2; private hold = 0; private yaw = 0; private pitch = 0;
  private speed = 0; private accel = 0; private raise = 0.5; private searched = 0; private calm = 0; private held = 0; private guard = 0; private clutch = 0; private pump = 0; private lean = 0; private bank = 0;

  constructor(seed = 7) { this.rnd = mulberry(seed); }
  private between(a: number, b: number): number { return a + (b - a) * this.rnd(); }

  update(dt: number, m: Moment): Acting {
    dt = clamp(dt, 0, 0.1);
    this.exertion = clamp(this.exertion + (m.sprinting && m.speed > 2 ? dt / 6 : -dt / 10), 0, 1);
    const scare = m.threat ? clamp((32 - m.threat.distance) / 24, 0, 1) : 0;
    this.fear = scare > this.fear ? toward(this.fear, scare, 2.5, dt) : Math.max(scare, this.fear - dt * 0.12);
    this.glances(dt, m);

    if (dt > 0) this.accel = toward(this.accel, (m.speed - this.speed) / dt, 6, dt); this.speed = m.speed;
    this.lean = toward(this.lean, clamp(this.accel * 1.6, -6, 7) + (m.wounded ? 4 : 0), 6, dt);
    this.bank = toward(this.bank, clamp(m.turn * m.speed * 1.6, -7, 7), 6, dt);
    this.guard = toward(this.guard, this.fear > 0.55 && m.speed < 0.5 && !m.wounded ? 1 : 0, 4, dt);
    this.clutch = toward(this.clutch, m.wounded && !m.sprinting ? 1 : 0, 4, dt);
    this.pump = toward(this.pump, m.sprinting && m.speed > 2.2 ? 1 : 0, 5, dt);

    const winded = Math.max(this.exertion, this.fear * 0.7), still = m.speed < 0.3;
    this.raise = toward(this.raise, this.raiseTarget(dt, m, still), 3, dt);
    return {
      lookYaw: this.yaw, lookPitch: this.pitch,
      breathHz: 0.24 + 0.3 * winded, breathDepth: 1 + 1.1 * this.exertion + 0.3 * this.fear,
      tension: 0.2 + 0.65 * this.fear, tremble: 0.5 * Math.max(0, this.fear - 0.4) + (m.wounded ? 0.2 : 0),
      slump: 0.08 + (still ? 0.2 * this.exertion : 0) + (m.wounded ? 0.35 : 0) + 0.1 * this.fear,
      elbow: 14 + 14 * this.fear, sway: still ? 1 - 0.5 * this.fear : 0.5, limp: m.wounded ? 0.7 : 0,
      lean: this.lean, bank: this.bank, guard: this.guard, clutch: this.clutch, pump: this.pump,
      step: m.speed < 0.25 && Math.abs(m.turn) > 0.5 ? Math.min(0.55, Math.abs(m.turn) * 0.22) : 0,
      raise: this.raise,
    };
  }

  /**
   * Where the torch wants to be. Searching (sweeping the view, standing to look, aiming up, or frightened) brings it up to the shoulder; walking on with the view
   * still lets it settle to the hip, and after a long quiet spell it hangs beside the leg. Held up at the shoulder it tires the arm: after about a minute with
   * nothing happening it comes down to the hip again (sustained shoulder flexion fatigues within minutes).
   */
  private raiseTarget(dt: number, m: Moment, still: boolean): number {
    const look = m.look ?? 0;
    this.searched = look > 0.6 || (m.pitch ?? 0) > 0.25 ? 2.5 : Math.max(0, this.searched - dt);          // a look round keeps it up for a couple of seconds after
    if (look > 0.6) this.held = 0;                                                                        // a fresh search: the arm finds the strength again
    const quiet = this.fear < 0.15 && this.searched <= 0 && look < 0.25;
    this.calm = quiet ? this.calm + dt : 0;
    if (this.fear > 0.3) { this.held = 0; return 1; }
    const want = this.searched > 0 || (still && this.calm < 4) ? 1 : this.calm > 12 ? 0 : 0.5;
    this.held = want >= 1 && this.fear < 0.15 ? this.held + dt : 0;
    return want >= 1 && this.held > 60 ? 0.5 : want;
  }

  /** every few seconds they look somewhere else: idly aside, or, when she is behind them, over that shoulder */
  private glances(dt: number, m: Moment): void {
    if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) { this.yaw = 0; this.pitch = 0; } return; }
    this.next -= dt;
    const behind = !!m.threat && this.fear > 0.25 && Math.abs(m.threat.bearing) > 1.75;
    if (behind) this.next = Math.min(this.next, 1.6);                                 // they cannot keep from checking
    if (this.next > 0 || (m.sprinting && !behind)) return;
    const side = this.rnd() < 0.5 ? -1 : 1;
    if (behind) { this.yaw = Math.sign(m.threat!.bearing) * this.between(1.2, 1.4); this.pitch = 0.05; this.hold = this.between(0.5, 0.9); this.next = this.between(1.6, 3.2); }
    else if (m.speed < 0.3) { this.yaw = side * this.between(0.35, 1.1); this.pitch = this.between(-0.15, 0.2); this.hold = this.between(0.7, 1.8); this.next = this.between(2, 5); }
    else { this.yaw = side * this.between(0.2, 0.6); this.pitch = this.between(-0.05, 0.1); this.hold = this.between(0.5, 1.2); this.next = this.between(3, 7); }
  }
}
