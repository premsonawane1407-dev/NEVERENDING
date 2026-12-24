/**
 * The top-level flow of a play session, as one small deterministic state machine (no DOM, no three.js, unit-tested).
 *
 *   GATE -> INTRO -> MENU_IDLE -> MENU_TRANSITION -> CAMERA_HANDOVER -> FLASHLIGHT_ACTIVATION -> GAMEPLAY_READY
 *
 * GATE            black screen: the game is loading, then "click to begin" (the click is what lets the browser play sound)
 * INTRO           the cinematic opening in the real street (skippable)
 * MENU_IDLE       the main menu over the live street; the only state in which NEW GAME can be chosen
 * MENU_TRANSITION .. GAMEPLAY_READY   the seamless NEW GAME hand-over (the owner's brief, timeline in NewGameSequence)
 * Every move goes through `go()`: an illegal or repeated request returns false and changes nothing, which is what makes a double click, a key
 * mash or a late timer harmless.
 */
export type FlowState = 'GATE' | 'INTRO' | 'MENU_IDLE' | 'MENU_TRANSITION' | 'CAMERA_HANDOVER' | 'FLASHLIGHT_ACTIVATION' | 'GAMEPLAY_READY';

const NEXT: Readonly<Record<FlowState, readonly FlowState[]>> = {
  GATE: ['INTRO', 'MENU_IDLE'],                 // MENU_IDLE straight from the gate = opening switched off (?intro=0)
  INTRO: ['MENU_IDLE'],
  MENU_IDLE: ['MENU_TRANSITION'],
  MENU_TRANSITION: ['CAMERA_HANDOVER'],
  CAMERA_HANDOVER: ['FLASHLIGHT_ACTIVATION'],
  FLASHLIGHT_ACTIVATION: ['GAMEPLAY_READY'],
  GAMEPLAY_READY: [],
};

export class GameFlow {
  private s: FlowState = 'GATE';
  /** Every state entered, in order (tests, diagnostics). */
  readonly history: FlowState[] = ['GATE'];
  private readonly listeners = new Set<(to: FlowState, from: FlowState) => void>();

  get state(): FlowState { return this.s; }
  is(...states: FlowState[]): boolean { return states.includes(this.s); }

  /** Move to `to` if the machine allows it from here. Returns false (and changes nothing) otherwise. */
  go(to: FlowState): boolean {
    if (!NEXT[this.s].includes(to)) return false;
    const from = this.s; this.s = to; this.history.push(to);
    for (const l of [...this.listeners]) l(to, from);
    return true;
  }
  on(fn: (to: FlowState, from: FlowState) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** The menu answers the mouse and keyboard only while it is idle: not during the opening, not once NEW GAME has been chosen. */
  get acceptsMenuInput(): boolean { return this.s === 'MENU_IDLE'; }
  get canSkipIntro(): boolean { return this.s === 'INTRO'; }
  /** Walking and mouse-look stay locked until the hand-over is finished. */
  get playerLocked(): boolean { return this.s !== 'GAMEPLAY_READY'; }
}
