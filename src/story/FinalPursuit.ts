/**
 * When the final pursuit begins (the owner's plan, Act VI "The Hunt": "The player has discovered enough information for the major hunt to
 * begin"; the gun plan: the detective's revolver "can only be found once the final pursuit has begun"). Pure: from what has been found.
 *
 * It begins the moment the player, having pieced together most of her night (at least `majors` of the major pieces from her house, Marlowe's
 * and the corner), finds a major piece in the empty house he rented: the moment they understand who he was and that she was not the first.
 * From then on it stays begun for that city (StoryState event `final.pursuit`): she comes for them soon after, and between her hunts she is
 * back sooner (Hunt `final`). The lit house at the end of the street (place E, stage 7b) is where it leads.
 *
 * References: Alien: Isolation (the alien's pressure rises as the story moves into its last act), Resident Evil 2 (2019: Mr. X arrives when the
 * player has made enough progress, and hunts through the rest), Outlast (the last stretch is one long pursuit), Amnesia: The Dark Descent
 * (the shadow's pursuit tightens toward the end).
 */
import { EVIDENCE } from './evidence';

export const FINAL = { /** majors needed from places A to C before a find in place D sets it off */ majors: 7, event: 'final.pursuit', /** seconds after it begins that she is called (when she is away) */ comeIn: [6, 12] as const };

/** Whether finding `id` (with `found` already found, including it) begins the final pursuit. */
export function beginsFinal(found: readonly string[], id: string): boolean {
  const e = EVIDENCE.find((x) => x.id === id); if (!e || e.place !== 'D' || !e.major) return false;
  const majorsAtoC = EVIDENCE.filter((x) => x.major && x.place !== 'D' && x.place !== 'E' && found.includes(x.id)).length;
  return majorsAtoC >= FINAL.majors;
}
/** Or, for a run picked up again, whether what was found already adds up to it (a D major and enough before). */
export function finalReached(found: readonly string[]): boolean { return found.some((id) => beginsFinal(found, id)); }
