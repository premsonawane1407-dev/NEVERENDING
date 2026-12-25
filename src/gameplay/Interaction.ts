/**
 * Things the player can use (doors now; evidence, hiding places, throwables in later stages), and which one a button press means.
 * The directive asks for no quest markers and no clutter on screen, so there is one small prompt, and only for the thing in reach that the
 * player is facing (games with contextual prompts that the directive points to work this way: Resident Evil 7 and Village show a small
 * icon only when the item is within reach and in view; Alan Wake 2 the same with a short verb).
 * Pure logic: positions in, a choice out.
 */
export interface Interactable {
  id: string;
  /** where the hand goes (world) */ x: number; y: number; z: number;
  /** how close the player must stand (m, horizontal) */ reach: number;
  /** the verb to show now ("Open", "Close", "Locked"), or null when it cannot be used now */ label(): string | null;
  use(): void;
}

export const REACH = 1.45, CONE = (58 * Math.PI) / 180;

export class Interactions {
  private readonly items = new Map<string, Interactable>();
  focus: Interactable | null = null;
  add(i: Interactable): void { this.items.set(i.id, i); }
  remove(id: string): void { this.items.delete(id); if (this.focus?.id === id) this.focus = null; }
  get size(): number { return this.items.size; }
  /**
   * Pick what the player means: in reach, in front (within the cone of where they look, horizontally), and at about hand height for
   * someone standing there; the nearest-and-most-in-front wins. `look`: the view's heading as atan2(dz, dx).
   */
  pick(x: number, y: number, z: number, look: number): Interactable | null {
    let best: Interactable | null = null, score = Infinity; const lx = Math.cos(look), lz = Math.sin(look);
    for (const i of this.items.values()) {
      const dx = i.x - x, dz = i.z - z, d = Math.hypot(dx, dz); if (d > i.reach || Math.abs(i.y - y) > 1.6) continue;
      const a = d < 0.25 ? 0 : Math.acos(Math.max(-1, Math.min(1, (dx * lx + dz * lz) / d))); if (a > CONE) continue;
      if (i.label() === null) continue;
      const s = d + a * 0.9; if (s < score) { score = s; best = i; }
    }
    this.focus = best; return best;
  }
  use(): boolean { if (!this.focus) return false; this.focus.use(); return true; }
}
