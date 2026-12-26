/**
 * The memory sequence in the final room (stage 7b of docs/EXPANSION/PLAN.md; the owner's plan: "Use environmental flashbacks: brief,
 * cinematic, partially obscured visual fragments rather than long cutscenes", and the finale's "cinematic memory sequence").
 *
 * When the last of the final room's pieces has been found and put down, the room is seen as it was that night, in a few short shots cut by
 * black: the table for two with its candle lit and her beside it in her dress, waiting (her calm face; PLAN "Her three faces"); her face,
 * turning to whoever has come in; the dark doorway, from where she stood; the candle going out. Then the room as it is. About ten seconds,
 * the player's hands off the controls and the hunt held, as a cutscene does.
 *
 * The look (references): What Remains of Edith Finch and The Vanishing of Ethan Carter (a past moment staged in the very room the player
 * stands in), Silent Hill 2 and Resident Evil 7 (flashbacks drained of colour, soft and grainy, cut hard to black), Layers of Fear (the
 * memory breaks off on a cut, not a fade). The shots stay short and the camera barely moves (a slow push, a held look): film flashbacks
 * hold for one to three seconds a shot so the eye reads one thing in each. Pure timeline here; StoryHost does the camera, her and the screen.
 */

export interface MemoryPlace { /** the middle of the table for two (world, at its top) */ table: { x: number; y: number; z: number }; /** the room's floor (world y) */ floor: number; /** the way the room was entered: a unit direction from the table toward the player */ toward: { x: number; z: number }; /** how far the camera can stand from the table that way, and the other way, before a wall (m) */ room: number; back: number }
export interface MemoryLook {
  /** the camera (world), or null for the player's own eyes */ cam: { x: number; y: number; z: number; yaw: number; pitch: number } | null;
  /** her, or null when she is not in the shot */ her: { x: number; z: number; yaw: number; gaze: boolean } | null;
  /** the candle lit */ candle: number;
  /** the screen: how drained of colour (0..1), how soft (px), how grainy (0..1), how black (0..1) */ sat: number; blur: number; grain: number; black: number;
}
export type MemoryBeat = 'in' | 'room' | 'cut' | 'look' | 'door' | 'out' | 'back';
/** the shots, in seconds: when each begins */
export const MEMORY = { in: 0, room: 0.9, cut1: 3.5, look: 3.7, cut2: 5.7, door: 5.9, out: 7.6, back: 9.2, end: 10.2 } as const;

const ease = (u: number): number => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
const look = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) => ({ ...from, yaw: Math.atan2(-(to.x - from.x), -(to.z - from.z)), pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });

/** What is seen `t` seconds into the memory. */
export function memoryAt(t: number, p: MemoryPlace, flicker: number): MemoryLook {
  const T = p.table, u = p.toward, eyeY = p.floor + 1.52, M = MEMORY;                 // (her eyes, and a standing camera, about 1.5 m up)
  const herAt = { x: T.x - u.x * Math.min(0.85, p.back - 0.35), z: T.z - u.z * Math.min(0.85, p.back - 0.35) }, herFace = { x: herAt.x, y: eyeY + 0.02, z: herAt.z };
  const grade = { sat: 0.32, blur: 1.1, grain: 0.42 };
  if (t < M.room) return { cam: null, her: null, candle: 0, sat: 1 - 0.68 * ease(t / M.room), blur: grade.blur * ease(t / M.room), grain: grade.grain * ease(t / M.room), black: ease(t / M.room) };
  if (t < M.cut1) {                                                                      // the room as it was: from the doorway's side, pushing in a little
    const k = (t - M.room) / (M.cut1 - M.room), d = Math.min(2.7, p.room - 0.3) - 0.35 * ease(k), c = { x: T.x + u.x * d, y: eyeY, z: T.z + u.z * d };
    return { cam: look(c, { x: T.x, y: T.y + 0.45, z: T.z }), her: { x: herAt.x, z: herAt.z, yaw: Math.atan2(u.x, u.z) + 0.5, gaze: false }, candle: 1, ...grade, black: 1 - ease(k * 5) };
  }
  if (t < M.look) return { cam: null, her: null, candle: 1, ...grade, black: 1 };
  if (t < M.cut2) {                                                                      // her face, turning to whoever has come in
    const k = (t - M.look) / (M.cut2 - M.look), d = 1.25 - 0.12 * ease(k), side = { x: -u.z, z: u.x }, c = { x: herAt.x + u.x * d + side.x * 0.25, y: eyeY + 0.03, z: herAt.z + u.z * d + side.z * 0.25 };
    return { cam: look(c, herFace), her: { x: herAt.x, z: herAt.z, yaw: Math.atan2(u.x, u.z) + 0.5 * (1 - ease((k - 0.2) * 2)), gaze: k > 0.35 }, candle: 1, ...grade, blur: grade.blur + 0.6, black: 1 - ease(k * 6) };
  }
  if (t < M.door) return { cam: null, her: null, candle: 1, ...grade, black: 1 };
  if (t < M.out) {                                                                       // the doorway, dark, from where she stood; the light gutters
    const k = (t - M.door) / (M.out - M.door), c = { x: herAt.x - u.x * 0.15, y: eyeY - 0.05, z: herAt.z - u.z * 0.15 }, at = { x: T.x + u.x * (p.room + 1), y: eyeY + 0.05, z: T.z + u.z * (p.room + 1) };
    return { cam: look({ x: c.x + u.x * 0.3 * ease(k), y: c.y, z: c.z + u.z * 0.3 * ease(k) }, at), her: null, candle: 0.55 + 0.45 * flicker, ...grade, blur: grade.blur + 0.4, black: Math.max(1 - ease(k * 6), flicker < 0.18 ? 0.55 : 0) };
  }
  if (t < M.back) return { cam: null, her: null, candle: 0, sat: grade.sat, blur: grade.blur, grain: grade.grain, black: 1 };   // the candle goes out
  const k = ease((t - M.back) / (M.end - M.back));
  return { cam: null, her: null, candle: 0, sat: grade.sat + (1 - grade.sat) * k, blur: grade.blur * (1 - k), grain: grade.grain * (1 - k), black: 1 - k };
}
/** The beat a moment falls in (for sound: the sound plan's hooks). */
export function memoryBeat(t: number): MemoryBeat {
  const M = MEMORY; return t < M.room ? 'in' : t < M.cut1 ? 'room' : t < M.look ? 'cut' : t < M.cut2 ? 'look' : t < M.door ? 'cut' : t < M.out ? 'door' : t < M.back ? 'out' : 'back';
}
