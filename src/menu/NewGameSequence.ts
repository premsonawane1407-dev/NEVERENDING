/**
 * NEW GAME, as data: the seamless hand-over from the menu to the player's own eyes, one pure function of time (no DOM, no three.js, unit-tested).
 * The owner's timeline, in seconds after NEW GAME is chosen:
 *
 *   0.0 - 0.6   the chosen line brightens; the menu stops answering to the mouse and keyboard
 *   0.6 - 1.8   the menu fades out (the street keeps rendering: no black screen)
 *   1.2 - 2.8   the camera comes down the last few centimetres to the player's real eye height (eased)
 *   2.0 - 3.5   the hand with the torch (still off) comes into view
 *   3.5 - 4.2   the switch is pressed (3.5), the contacts meet 34 ms later and the real flashlight comes on, flickering twice; near road first
 *   4.2 - 5.5   the beam settles: its reach grows from the near road out to its full length, catching what stands further along
 *   5.5         look and walking are given back; walking eases in until 7.0
 *
 * It says what should be true at time t. The director applies it; the state machine (flow.ts) follows `state`.
 */
import { clamp01, easeInOutSine, ramp, smooth } from './timeline';
import type { FlowState } from './flow';

export const NEW_GAME = {
  select: [0, 0.6], menuFade: [0.6, 1.8], lower: [1.2, 2.8], handIn: [2.0, 3.5], click: [3.5, 4.2], settle: [4.2, 5.5], unlock: 5.5, moveEase: [5.5, 7.0],
} as const;

export interface NewGameFrame {
  t: number;
  /** the chosen line's extra brightness, 0..1 */ select: number;
  /** the menu's opacity, 1 -> 0 */ menu: number;
  /** how far the camera has come down, 0 (menu height) .. 1 (the player's eye) */ lower: number;
  /** how far the hand and torch have come up into view, 0..1: LINEAR in time, the pose (player/HandReveal) does the easing */ hand: number;
  /** the real flashlight is switched on */ torchOn: boolean;
  /** the flashlight's output, 0..1 (flicker while it catches, then steady): the director scales the beam by it */ beam: number;
  /** how far the beam reaches, metres: the near road first, then out to the torch's full range (the director sets the light's cutoff distance with it) */ reach: number;
  /** look is the player's again */ look: boolean;
  /** walking, 0..1: eases in after the unlock */ move: number;
  /** the flow state this moment belongs to */ state: Extract<FlowState, 'MENU_TRANSITION' | 'CAMERA_HANDOVER' | 'FLASHLIGHT_ACTIVATION' | 'GAMEPLAY_READY'>;
}

/** The press of the switch: the thumb travels for this long (s) before the contacts meet and the light comes on. The click sound's second stage is at the same moment (audio/synth `torchClick`). */
export const CONTACT = 0.034;
/**
 * The flicker of the beam catching, as seconds after the press and the beam's level then: a weak first contact, a loose contact that drops it, back, one smaller dip, then steady.
 * Two dips only, none to black, and over 0.45 s: well inside the "no more than three flashes a second" rule, and subtle. With "reduced flashing" it is one soft rise instead.
 * The sound's two small ticks (audio/synth `torchClick`) fall on the two dips.
 */
export const FLICKER: ReadonlyArray<readonly [number, number]> = [[CONTACT, 0.62], [0.09, 0.24], [0.13, 0.78], [0.2, 0.46], [0.25, 0.92], [0.33, 0.86], [0.45, 1]];
export function beamAt(t: number, reducedFlashing: boolean): number {
  const [a, b] = NEW_GAME.click; if (t < a + CONTACT) return 0;
  if (reducedFlashing) return smooth(t, a + CONTACT, b + 0.3);
  if (t - a >= 0.45) return 1; let v = 0; for (const [at, level] of FLICKER) { if (t >= a + at) v = level; else break; } return v;
}
/** The torch's reach, metres: the near road only at first (the beam seems to find its way out), the full range by 5.5 s. Eased in the logarithm, so the lit road moves out at a steady pace. */
/** The quiet sounds of the body during NEW GAME, as data (seconds into NEW GAME, how much cloth moves 0..1): a shift of the jacket as the eye lowers, the sleeve sliding as the arm lifts the torch, a last settling into the grip. */
export const NEW_GAME_CLOTH: ReadonlyArray<{ readonly t: number; readonly amount: number }> = [{ t: 1.3, amount: 0.35 }, { t: 2.05, amount: 0.75 }, { t: 3.2, amount: 0.45 }];
/** The cloth sounds that fall due when the clock goes from `t0` (exclusive) to `t1` (inclusive). Each is returned once however the steps fall. */
export function clothBetween(t0: number, t1: number): Array<{ t: number; amount: number }> { return NEW_GAME_CLOTH.filter((c) => c.t > t0 && c.t <= t1); }
export const REACH = { near: 5.5, far: 70 } as const;
export function reachAt(t: number): number { const u = ramp(t, NEW_GAME.click[0] + CONTACT, NEW_GAME.unlock), s = u ** 1.5, k = s * s * (3 - 2 * s); return REACH.near * Math.pow(REACH.far / REACH.near, k); }   // slow to leave the near road, no speed when it arrives

export function sampleNewGame(t: number, reducedFlashing = false): NewGameFrame {
  const tt = Math.max(0, t), N = NEW_GAME;
  const state: NewGameFrame['state'] = tt >= N.unlock ? 'GAMEPLAY_READY' : tt >= N.click[0] ? 'FLASHLIGHT_ACTIVATION' : tt >= N.lower[0] ? 'CAMERA_HANDOVER' : 'MENU_TRANSITION';
  return {
    t: tt, select: smooth(tt, N.select[0], N.select[1]), menu: 1 - smooth(tt, N.menuFade[0], N.menuFade[1]),
    lower: easeInOutSine(clamp01(ramp(tt, N.lower[0], N.lower[1]))), hand: ramp(tt, N.handIn[0], N.handIn[1]),
    torchOn: tt >= N.click[0], beam: tt >= N.settle[1] ? 1 : beamAt(tt, reducedFlashing), reach: reachAt(tt), look: tt >= N.unlock, move: smooth(tt, N.moveEase[0], N.moveEase[1]), state,
  };
}
