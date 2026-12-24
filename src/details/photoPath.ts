/**
 * The photograph that sticks out of the mailbox: it comes out of the gap of the door, runs outward a little, then hangs down and curls, and the wind makes the free end move.
 * `photoPath` gives the centre line of the print as points (outward distance along the mailbox, height), integrated from the bend at each point so the print keeps its length.
 */
export const PHOTO = {
  /** print size (m): 9.5 x 12 cm, as a small 4 x 5 print; `visible` of its length is outside the box */
  width: 0.095, length: 0.12, visible: 0.1,
} as const;

/** The angle below horizontal of the print at fraction s (0 at the door, 1 at the free end), wind 0..1 at time t. Radians. */
export function photoBend(s: number, t: number, wind: number): number {
  const rest = 0.12 + 1.25 * Math.pow(s, 1.6);                                                    // out of the gap, then falling away
  const flutter = wind * (0.08 + 0.26 * s) * Math.sin(2 * Math.PI * 1.1 * t + 4 * s) + 0.03 * Math.sin(2 * Math.PI * 0.37 * t + 1.7 * s);
  return rest + flutter;
}

/** Fills `out` (length 2 * (rows + 1)) with [along, up] of each row, row 0 at the door. Returns the visible length actually used. */
export function photoPath(rows: number, t: number, wind: number, out: Float32Array | number[], length: number = PHOTO.visible): number {
  const ds = length / rows; let x = 0, y = 0; out[0] = 0; out[1] = 0;
  for (let j = 1; j <= rows; j++) { const a = photoBend((j - 0.5) / rows, t, wind); x += Math.cos(a) * ds; y -= Math.sin(a) * ds; out[2 * j] = x; out[2 * j + 1] = y; }
  return length;
}
