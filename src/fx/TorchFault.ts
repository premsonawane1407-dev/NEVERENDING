/**
 * A loose contact in the torch (the owner's audio brief of 2026-12-26, "Flashlight / torch sounds": battery malfunction, flickering, light failure).
 * Nothing supernatural: an ordinary hand torch whose contacts do not quite hold, so a jolt opens the circuit for a moment. That is the commonest
 * fault of a hand torch: Fenix's own troubleshooting guide (fenix-store.com, "Troubleshooting your Fenix flashlight") puts a light that flickers,
 * "shines intermittently or fails to turn on" down to dirty contacts, a tail cap that is a little loose on its thread, or a loose tail switch;
 * the batteries it links to dimming, not to flicker. So the light flickers when the torch is knocked or carried at a run, and a slap against the
 * palm or a click of the switch off and on seats the contact again. Horror games use the same moment for dread (Outlast's camera going dark).
 *
 * So: a fault can only start from a jolt (a heavy landing, walking into a wall, a blow from her, now and then a footfall at a sprint), never more
 * than once every `gap` s, and not before `firstAfter` s of play. A fault is a flicker (the circuit opening and closing, each break a tiny tick of
 * the contact inside) that ends either lit again or out. Out, the body slaps the torch after a second or two (most often that puts it back); a click
 * of the switch (F, or T over the shoulder) seats the contact again at once. With reduced flashing (Settings, accessibility) the flicker is one
 * smooth dip instead of a strobe, and going out is a fade.
 */
import type { Rng } from '../audio/rng';

export const TORCH_FAULT = {
  /** s of play before the first fault can happen, and between faults */
  firstAfter: 150, gap: 90,
  /** chance that a jolt starts a fault */
  chance: { sprintStep: 0.006, land: 0.15, heavy: 0.35, bump: 0.25, blow: 0.6 },
  /** share of faults that end with the light out */
  outShare: 0.32,
  /** s, once out, before the body slaps the torch; before a second slap if the first did not do it */
  tapAfter: [1.3, 2.4] as const, tapAgain: [0.9, 1.6] as const,
  /** chance that the first slap brings it back (the second always does) */
  tapFixes: 0.6,
  /** a flicker: this long in all (s), each break and each make this long (s) */
  flicker: [0.35, 1.1] as const, piece: [0.025, 0.11] as const,
} as const;

export type TorchJolt = 'sprintStep' | 'land' | 'heavy' | 'bump' | 'blow';
/** what the ear hears: `tick` the contact breaking inside the torch (0..1 how hard), `tap` the palm slapping it, `back` the contact made again by a tap */
export interface TorchSoundEvent { kind: 'tick' | 'tap' | 'back'; k: number }
type State = 'ok' | 'flicker' | 'out';

export class TorchFault {
  /** the light's output 0..1 now (1 = an ordinary torch) */
  beam = 1;
  state: State = 'ok';
  /** seconds of play counted (only while `update` runs with the torch on) */
  t = 0;
  reducedFlashing = false;
  /** what happened since the last `drain` */
  readonly events: TorchSoundEvent[] = [];
  /** faults started (tests, checks) */
  count = 0;
  private last = -Infinity; private keys: Array<[number, number]> = []; private kt = 0; private endsOut = false; private tapIn = 0; private taps = 0;
  constructor(private readonly rng: Rng) {}

  private span(r: readonly [number, number]): number { return r[0] + (r[1] - r[0]) * this.rng(); }
  get out(): boolean { return this.state === 'out'; }
  get busy(): boolean { return this.state !== 'ok'; }

  /** A jolt to the torch while it is on: maybe the contact breaks. */
  jolt(kind: TorchJolt): boolean {
    if (this.state !== 'ok' || this.t < TORCH_FAULT.firstAfter || this.t - this.last < TORCH_FAULT.gap) return false;
    if (this.rng() >= TORCH_FAULT.chance[kind]) return false;
    this.start(this.rng() < TORCH_FAULT.outShare); return true;
  }
  /** Start a fault now (tests, the lab): a flicker that ends lit, or out. */
  start(endsOut: boolean): void {
    this.state = 'flicker'; this.endsOut = endsOut; this.last = this.t; this.count++; this.kt = 0; this.taps = 0;
    this.keys = this.pattern(this.span(TORCH_FAULT.flicker), endsOut ? 0 : 1);
  }
  /** a flicker of `secs`: breaks (dim or dark) and makes (nearly full) one after the other, ending at `end` */
  private pattern(secs: number, end: number): Array<[number, number]> {
    const k: Array<[number, number]> = [];
    if (this.reducedFlashing) { k.push([0, 1], [secs * 0.45, end ? 0.55 : 0.3], [secs, end]); return k; }
    let at = 0, broken = false;
    while (at < secs) { broken = !broken; k.push([at, broken ? this.rng() * 0.3 : 0.75 + this.rng() * 0.25]); at += this.span(TORCH_FAULT.piece) * (broken ? 1 : 1.4); }
    k.push([secs, end]); return k;
  }
  /** The switch was clicked while the light was out: off and on again seats the contact. */
  reseat(): void { if (this.state === 'out') this.back(0.12); }
  /** the torch was switched off (or out of play): whatever the contact was doing stops with it */
  clear(): void { this.state = 'ok'; this.beam = 1; this.keys = []; }
  private back(secs: number): void { this.state = 'flicker'; this.endsOut = false; this.kt = 0; this.keys = this.reducedFlashing ? [[0, 0], [secs * 2, 1]] : [[0, 0], [secs * 0.4, 0.8], [secs * 0.6, 0.3], [secs, 1]]; }

  /** Once a frame while the torch is on and the game is being played. */
  update(dt: number): void {
    this.t += dt;
    if (this.state === 'flicker') {
      const before = this.level(this.kt); this.kt += dt; const now = this.level(this.kt);
      if (!this.reducedFlashing && now < 0.5 && before >= 0.5) this.events.push({ kind: 'tick', k: 1 - now });       // the contact breaks: a tick inside the torch
      this.beam = now;
      if (this.kt >= this.keys[this.keys.length - 1]![0]) { if (this.endsOut) { this.state = 'out'; this.beam = 0; this.tapIn = this.span(TORCH_FAULT.tapAfter); this.taps = 0; } else { this.state = 'ok'; this.beam = 1; } }
    } else if (this.state === 'out') {
      this.beam = 0; this.tapIn -= dt;
      if (this.tapIn <= 0) {
        this.taps++; this.events.push({ kind: 'tap', k: 1 });
        if (this.taps >= 2 || this.rng() < TORCH_FAULT.tapFixes) { this.events.push({ kind: 'back', k: 1 }); this.back(0.18); } else this.tapIn = this.span(TORCH_FAULT.tapAgain);
      }
    } else this.beam = 1;
  }
  /** the flicker's level at `t` s into it: held from one key to the next (a contact is open or shut, never half), smooth with reduced flashing */
  private level(t: number): number {
    const k = this.keys; if (!k.length) return 1; let i = 0; while (i + 1 < k.length && k[i + 1]![0] <= t) i++;
    if (!this.reducedFlashing || i + 1 >= k.length) return k[i]![1];
    const [a, va] = k[i]!, [b, vb] = k[i + 1]!, u = (t - a) / Math.max(1e-6, b - a); return va + (vb - va) * u * u * (3 - 2 * u);
  }
  /** take what happened since last time */
  drain(): TorchSoundEvent[] { const e = this.events.slice(); this.events.length = 0; return e; }
}
