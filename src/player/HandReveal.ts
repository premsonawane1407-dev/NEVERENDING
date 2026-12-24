/**
 * The hand and torch coming up into view (NEW GAME, 2.0 - 3.5 s), as one pure function of its progress k (0 = still below the edge of the screen, 1 = resting in the grip).
 * No three.js, no DOM: unit-tested here, applied by `ViewModel` on top of its own resting pose, so the ordinary sway, breathing and lag keep working during the reveal.
 *
 * What a person does when they bring a torch up to look: the arm lifts it from below and a little outside the frame, the wrist is still turned down and in (the beam end
 * points at the road in front of the feet), and it comes up and rolls level as it arrives, overshooting the grip by a few millimetres before it settles.
 * Offsets are in the view camera's space (metres / degrees), added to the resting pose. At k = 1 every offset is exactly 0.
 */
export interface RevealPose {
  /** metres: +x right, +y up, +z toward the eye */ dx: number; dy: number; dz: number;
  /** degrees: pitch of the torch's beam end (negative = pointing down), yaw (positive = turned in toward the middle of the screen), roll */ pitch: number; yaw: number; roll: number;
}

/** How far below, to the right and in toward the body the hand starts: far enough that nothing of it (torch included) is inside the view frustum at k = 0. */
export const REVEAL_FROM = { dx: 0.12, dy: -0.12, dz: 0.05, pitch: -26, yaw: 10, roll: 8 } as const;
/** The small rise (metres) the hand adds before it settles back into the grip, and where in the move it starts: the net result is an overshoot of about 7 mm at four fifths of the way. */
export const REVEAL_SETTLE = { rise: 0.012, from: 0.55 } as const;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Zero slope at both ends. */
const s3 = (k: number): number => k * k * (3 - 2 * k);

/** Writes the pose into `out` (so a frame allocates nothing) and returns it. */
export function revealPose(k: number, out: RevealPose = { dx: 0, dy: 0, dz: 0, pitch: 0, yaw: 0, roll: 0 }): RevealPose {
  const u = clamp01(k), F = REVEAL_FROM;
  // the arm lifts first and the wrist follows: the position is ahead of the turn
  const pos = 1 - (1 - u) * (1 - u);                                  // quick off the mark, slowing as the hand arrives
  const turn = s3(clamp01((u - 0.08) / 0.92));                         // the wrist comes level a little later, and gently
  const v = clamp01((u - REVEAL_SETTLE.from) / (1 - REVEAL_SETTLE.from)), sv = v >= 1 ? 0 : Math.sin(Math.PI * v), settle = sv * sv * REVEAL_SETTLE.rise;   // sin^2: no speed at either end of the settle
  out.dx = F.dx * (1 - pos); out.dz = F.dz * (1 - pos); out.dy = F.dy * (1 - pos) + settle;
  out.pitch = F.pitch * (1 - turn); out.yaw = F.yaw * (1 - turn); out.roll = F.roll * (1 - turn);
  return out;
}
