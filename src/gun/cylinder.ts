/**
 * What is in the revolver's six chambers, and what the mechanism does with them (docs/EXPANSION/GUN_PLAN.md). Pure: no three.js.
 *
 * A double-action revolver (the Colt Detective Special): pulling the trigger raises the hammer and turns the cylinder one chamber (60 degrees) by the
 * hand (the pawl), the cylinder stop locks it, the hammer falls on the chamber that is now under it. A Colt turns clockwise seen from behind. Cocking the
 * hammer by thumb does the turn at once, and then a short light pull drops it (single action). A fired case stays in its chamber until the cylinder is
 * swung out and the ejector rod pushed; the shooter can then pick the live rounds back in by hand. Loose rounds go in one at a time.
 *
 * Chambers are numbered by the model's cartridges (round_0 at the top when the cylinder is as modelled, then clockwise from behind 60 degrees apart):
 * `top` is the chamber under the hammer now; one turn brings chamber `top - 1` (mod 6) up, because a clockwise turn carries the chamber on the left (5)
 * to the top.
 */
export type Chamber = 'live' | 'fired' | 'empty';
export type PullResult = 'bang' | 'click';

export class Cylinder {
  readonly chambers: Chamber[] = ['empty', 'empty', 'empty', 'empty', 'empty', 'empty'];
  /** the chamber under the hammer */
  top = 0;
  /** the hammer is back (cocked by thumb): the cylinder has already turned */
  cocked = false;
  /** swung out on its crane (nothing fires) */
  open = false;

  /** The chamber that comes up next (one turn on). */
  next(): number { return (this.top + 5) % 6; }
  private turn(): void { this.top = this.next(); }

  /** Thumb the hammer back: the cylinder turns at once. Nothing when open or already cocked. */
  cock(): boolean { if (this.open || this.cocked) return false; this.turn(); this.cocked = true; return true; }
  /**
   * A double-action pull taken past the point where the cylinder locks, then let go before the hammer falls: the cylinder has turned one chamber and
   * stays there, nothing fired (people who "stage" a double-action trigger know this: the next pull turns it again). Nothing when open or cocked.
   */
  index(): boolean { if (this.open || this.cocked) return false; this.turn(); return true; }
  /** Ease the hammer down without firing (the chamber stays where it is). */
  decock(): void { this.cocked = false; }

  /** The hammer falls: double action turns first, single action has turned already. A live round fires and becomes a fired case; anything else clicks. */
  pull(): PullResult | null {
    if (this.open) return null;
    if (!this.cocked) this.turn(); this.cocked = false;
    if (this.chambers[this.top] === 'live') { this.chambers[this.top] = 'fired'; return 'bang'; }
    return 'click';
  }

  /** How many live rounds are in it. */
  live(): number { return this.chambers.filter((c) => c === 'live').length; }
  fired(): number { return this.chambers.filter((c) => c === 'fired').length; }

  swingOut(): void { this.open = true; this.cocked = false; }
  /** Push the ejector rod: the fired cases fall out (returns how many); the live rounds are caught and put back in their chambers. */
  eject(): number { if (!this.open) return 0; let n = 0; for (let i = 0; i < 6; i++) if (this.chambers[i] === 'fired') { this.chambers[i] = 'empty'; n++; } return n; }
  /**
   * Push one loose round in: into the empty chamber that will come under the hammer soonest, so that the next pulls find it (people load with the
   * turn in mind). Returns the chamber, or -1 if none is empty or the cylinder is shut.
   */
  load(): number {
    if (!this.open) return -1;
    for (let k = 1; k <= 6; k++) { const c = (this.top + 6 - k) % 6; if (this.chambers[c] === 'empty') { this.chambers[c] = 'live'; return c; } }
    return -1;
  }
  /** Swing it shut; it locks with the same chamber under the hammer. */
  close(): void { this.open = false; }
  /** An empty chamber that a round could go into (the cylinder must be open to load). */
  hasRoom(): boolean { return this.chambers.includes('empty'); }

  /**
   * The detective's gun as it is found (GUN_PLAN.md): he fired four times and two live rounds are left, the next two to come up, so the first pull
   * fires. `live` 1 .. 6 (difficulty: Extreme leaves one).
   */
  static found(live: number): Cylinder {
    const c = new Cylinder(); const n = Math.max(0, Math.min(6, live));
    c.top = 0;
    for (let k = 0; k < 6; k++) { const ch = (6 - k) % 6; c.chambers[ch] = k === 0 ? 'fired' : k <= n ? 'live' : 'fired'; }
    // chamber 0 (under the hammer) was the last fired; chambers 5, 4, .. come up next and hold the live rounds
    return c;
  }
}
