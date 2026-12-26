/**
 * The last shots of the endings (stage 7c of docs/EXPANSION/PLAN.md; the owner's plan, "three possible endings ... based on discovered
 * evidence and player decisions"):
 *
 * * **Escape** (the lit house reached before the truth is known): from its porch, the street the player came down, and her standing on the
 *   far sidewalk with her face in her hands, weeping where they left her (PLAN "Her three faces": the player lived, the mystery stays). Then
 *   the card, YOU GOT INSIDE.
 * * **Truth** (every major piece found, after the memory in his house): from his porch, the empty street. The light that would not go off goes
 *   off, the house behind goes dark, and the screen whitens like a morning coming up. Then the card, THE NIGHT ENDS. The repeating night is
 *   broken.
 * * **Lost** (caught during the final pursuit) has no shot: the card is THE SAME NIGHT AGAIN, and the night starts over where it began
 *   (HuntHost).
 *
 * References: Silent Hill 2 (each ending's last shot is one held image, then the card), Resident Evil 7 and Village (endings end on a slow
 * fade to white in daylight), Outlast (the last shot looks back at what was escaped), Amnesia: The Dark Descent (endings set by what the
 * player found and did). One held image, a slow push, no cuts: an ending shot is read as a picture. Pure timeline; HuntHost does the rest.
 */
export type EndingKind = 'escape' | 'truth';
export interface EndingPlace { /** the front walk of the house (world, its ground) */ spot: { x: number; y: number; z: number }; /** from the house out to the street (unit) */ out: { x: number; z: number } }
export interface EndingLook {
  cam: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** her (Escape only), weeping on the far sidewalk */ her: { x: number; z: number; yaw: number } | null;
  /** the house's lights still on */ lit: boolean;
  /** the screen: black and white over it (0..1) */ black: number; white: number;
}
export const ENDING = { escape: { length: 6.2, fadeOut: 5.3 }, truth: { length: 8.0, lightsOut: 2.2, white: 3.9 } } as const;

const ease = (u: number): number => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };

/** Where she stands in the Escape shot: across the street, a little to one side of the house, facing it (m). */
export function herSpot(p: EndingPlace, side = 1): { x: number; z: number; yaw: number } {
  const s = { x: -p.out.z * side, z: p.out.x * side }, x = p.spot.x + p.out.x * 15 + s.x * 6, z = p.spot.z + p.out.z * 15 + s.z * 6;
  return { x, z, yaw: Math.atan2(p.spot.x - x, p.spot.z - z) };
}

export function endingAt(kind: EndingKind, t: number, p: EndingPlace, side = 1): EndingLook {
  const o = p.out, eye = p.spot.y + 1.62, back = 0.7 - 0.45 * ease(t / (kind === 'escape' ? ENDING.escape.length : ENDING.truth.length));   // on the porch, pushing slowly out
  const cx = p.spot.x - o.x * back, cz = p.spot.z - o.z * back;
  if (kind === 'escape') {
    const her = herSpot(p, side), aim = { x: (her.x + p.spot.x + o.x * 18) / 2, z: (her.z + p.spot.z + o.z * 18) / 2 };      // between her and the street ahead
    const cam = { x: cx, y: eye, z: cz, yaw: Math.atan2(-(aim.x - cx), -(aim.z - cz)), pitch: Math.atan2(p.spot.y + 1.2 - eye, Math.hypot(aim.x - cx, aim.z - cz)) };
    return { cam, her, lit: true, black: Math.max(1 - ease(t / 0.8), ease((t - ENDING.escape.fadeOut) / 0.8)), white: 0 };
  }
  const T = ENDING.truth, ahead = { x: p.spot.x + o.x * 20, z: p.spot.z + o.z * 20 };
  const cam = { x: cx, y: eye, z: cz, yaw: Math.atan2(-(ahead.x - cx), -(ahead.z - cz)), pitch: -0.04 };
  return { cam, her: null, lit: t < T.lightsOut, black: 1 - ease(t / 0.8), white: ease((t - T.white) / (T.length - T.white - 0.3)) };
}
