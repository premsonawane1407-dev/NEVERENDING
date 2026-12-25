/**
 * Keyboard + mouse input for desktop play (DECISIONS Q5/Q14: WASD, mouse, Shift, F, Esc; no gamepad).
 * Mouse movement is accumulated as RAW deltas (pointer lock, `unadjustedMovement` where supported) and consumed once per
 * rendered frame by the aim code — nothing here smooths or delays it. `inject*` lets tests and scripted playback drive
 * the exact same code path as a real user.
 */
export interface LockResult {
  ok: boolean;
  /** DOMException name when it failed (SecurityError, WrongDocumentError, NotSupportedError, ...) */
  reason?: string;
  /** the browser's own message, for diagnostics */
  message?: string;
  /** true = this window can never capture the mouse (e.g. an embedded pane whose root document is not allowed to), so retrying is pointless */
  permanent?: boolean;
}

/**
 * Request pointer lock without ever leaving an unhandled rejection behind. Tries raw (`unadjustedMovement`) input first and falls back to
 * the plain request ONLY when the raw option is what failed (NotSupportedError). An error that says the document is not valid for
 * pointer lock (SecurityError or WrongDocumentError, depending on the browser and gesture) is permanent for this window; any other SecurityError is the browser's short cool-down after Esc ("user exited the lock") — the
 * next click works.
 */
export async function requestPointerLockSafe(el: HTMLElement): Promise<LockResult> {
  if (typeof el.requestPointerLock !== 'function') return { ok: false, reason: 'NotSupportedError', permanent: true };
  const attempt = async (opts?: object): Promise<void> => { const r = el.requestPointerLock(opts as never) as unknown; if (r && typeof (r as Promise<void>).then === 'function') await (r as Promise<void>); };
  const fail = (e: unknown): LockResult => { const x = e as { name?: string; message?: string }; const msg = x?.message ?? ''; return { ok: false, reason: x?.name ?? 'Error', message: msg, permanent: x?.name === 'WrongDocumentError' || /not valid for pointer lock/i.test(msg) }; };
  try { await attempt({ unadjustedMovement: true }); return { ok: true }; }
  catch (e) {
    if ((e as { name?: string })?.name !== 'NotSupportedError') return fail(e);
    try { await attempt(); return { ok: true }; } catch (e2) { return fail(e2); }
  }
}

export class Input {
  private readonly down = new Set<string>();
  private readonly pressedQ: string[] = [];
  private dx = 0; private dy = 0; private wheelY = 0;
  locked = false;
  /** Called when pointer lock is gained/lost (Esc, alt-tab). */
  onLockChange: ((locked: boolean) => void) | null = null;
  /** Called when a lock request is refused (see LockResult). */
  onLockDenied: ((r: LockResult) => void) | null = null;
  /** set once the window has told us it can never lock the mouse */
  lockBlocked = false;

  constructor(private readonly el: HTMLElement, target: Window & typeof globalThis = window) {
    target.addEventListener('keydown', (e) => { if (!e.repeat) { this.pressedQ.push(e.code); } this.down.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && this.locked) e.preventDefault(); });
    target.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    target.addEventListener('blur', () => { this.down.clear(); });             // never leave a key "stuck" after alt-tab
    target.addEventListener('mousemove', (e) => { if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; } });
    // the mouse buttons and wheel while the mouse is captured (third person: right button holds the facing on the view, the wheel draws the camera in and out)
    target.addEventListener('mousedown', (e) => { if (this.locked) { if (!this.down.has(`Mouse${e.button}`)) this.pressedQ.push(`Mouse${e.button}`); this.down.add(`Mouse${e.button}`); } });
    target.addEventListener('mouseup', (e) => { this.down.delete(`Mouse${e.button}`); });
    target.addEventListener('wheel', (e) => { if (this.locked) this.wheelY += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; }, { passive: true });
    target.addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.el; if (!this.locked) this.down.clear(); this.onLockChange?.(this.locked); });
  }

  requestLock(): void {
    if (this.lockBlocked) { this.onLockDenied?.({ ok: false, reason: 'SecurityError', permanent: true }); return; }
    void requestPointerLockSafe(this.el).then((r) => { if (r.ok) return; if (r.permanent) this.lockBlocked = true; this.onLockDenied?.(r); });
  }
  exitLock(): void { if (document.pointerLockElement === this.el) document.exitPointerLock(); }

  isDown(code: string): boolean { return this.down.has(code); }
  /** Edge-triggered key presses since the last call (each code at most once per press). */
  drainPressed(out: string[]): number { const n = this.pressedQ.length; for (let i = 0; i < n; i++) out[i] = this.pressedQ[i] as string; out.length = n; this.pressedQ.length = 0; return n; }
  /** Raw mouse delta since the last call. */
  consumeMouse(out: { x: number; y: number }): void { out.x = this.dx; out.y = this.dy; this.dx = 0; this.dy = 0; }

  /** Wheel movement since the last call, in notches (+ toward you: draw the camera out). */
  consumeWheel(): number { const n = this.wheelY / 100; this.wheelY = 0; return n; }

  /** Movement axes from WASD: forward (+1 W, -1 S) and right (+1 D, -1 A). */
  axes(out: { fwd: number; right: number }): void {
    out.fwd = (this.down.has('KeyW') ? 1 : 0) - (this.down.has('KeyS') ? 1 : 0);
    out.right = (this.down.has('KeyD') ? 1 : 0) - (this.down.has('KeyA') ? 1 : 0);
  }
  get sprintHeld(): boolean { return this.down.has('ShiftLeft') || this.down.has('ShiftRight'); }

  // --- test / scripted-playback hooks (same state the real listeners write)
  injectKey(code: string, isDown: boolean): void { if (isDown) { if (!this.down.has(code)) this.pressedQ.push(code); this.down.add(code); } else this.down.delete(code); }
  injectMouse(dx: number, dy: number): void { this.dx += dx; this.dy += dy; }
  injectWheel(notches: number): void { this.wheelY += notches * 100; }
  releaseAll(): void { this.down.clear(); }
}
