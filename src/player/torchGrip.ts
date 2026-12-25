/**
 * How a person carries a torch in one hand when they are not also holding a gun: a hammer grip (the barrel across the palm, the fingers round it, the thumb over the
 * fingers), the wrist bent toward the little finger and a little back to bring the beam level, the elbow bent and the hand in front of the hip, the forearm angled down
 * from the beam and turned over a little. Pure arithmetic, no three.js scene: the third-person figures (SurvivorFigure) pose their arm, wrist and fingers from it.
 * The reasons behind each number are in docs/CHARACTER_REALISM/TORCH_GRIP.md.
 *
 * Frames: `hand` axes are the rig's bind axes (tools/characters/rig.mjs: world-aligned in the T-pose), so for a RIGHT hand the fingers point -x, the back of the hand
 * +y and the thumb +z. World vectors are plain {x,y,z}; the character's right is the `right` vector passed in.
 */
export interface V3 { x: number; y: number; z: number }

export const GRIP = {
  /** degrees between the finger line and the barrel in a power grip: the barrel lies diagonally from the heel of the hand to the base of the index finger */
  oblique: 50,
  /** degrees the hand is bent toward the little finger, and back (extension): inside the functional range of the wrist (about 40 flexion/extension and 40 radial-ulnar together) */
  ulnar: 22, extension: 10,
  /** degrees the forearm is turned over (palm toward the ground) from the handshake position: the back of the hand faces out and a little up */
  pronation: 28,
  /** where the wrist sits from the shoulder joint, metres: forward (along where the torch points, flattened), down, and in toward the middle of the body (negative: out to the side, clear of the hip) */
  reach: 0.3, drop: 0.38, inward: -0.07,
  /** aiming up lifts the whole arm (the shoulder does it); aiming down mostly the wrist, so the hand drops less than the beam */
  liftUp: 0.34, liftDown: 0.12,
  /** finger flexion, degrees, at the knuckle, the middle and the end joint, around a 4 to 5 cm barrel; the little finger closes a little more, the index a little less */
  curl: { index: [62, 78, 38], middle: [68, 84, 42], ring: [72, 86, 44], pinky: [76, 86, 44] } as Record<'index' | 'middle' | 'ring' | 'pinky', [number, number, number]>,
  /** the axis (bind frame) a right finger bends about toward the palm: measured on the survivor, Daren and the man in the suit (same rig) */
  fingerAxis: [0, 0, -1] as [number, number, number],
  /** thumb: its base joint turned (bind-frame degrees) so it crosses over the top of the barrel, then bent at its two outer joints so it lies on the index finger */
  thumb: { base: [40, 0, 0] as [number, number, number], bendAxis: [0, 0, -1] as [number, number, number], bend: [20, 30] as [number, number] },
  /** from the wrist joint to the middle of the grip, as a share of wrist-to-knuckle, and how far below the palm the barrel's axis runs (m) */
  palm: 0.55, below: 0.034,
  /** the barrel's middle sits this far ahead of the grip (m): more of the torch shows in front of the fist than behind it */
  ahead: 0.03,
};

const D = Math.PI / 180;
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: V3): V3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });

export interface HandFrame {
  /** world directions of the hand's own axes: where the fingers point, where the back of the hand faces, where the thumb side faces */
  fingers: V3; back: V3; thumb: V3;
  /** elbow -> wrist, the line the forearm takes for that hand */
  forearm: V3;
}

/**
 * The hand's orientation that puts the barrel along `aim` (unit, world), with the back of the hand turned out to the character's `right` and a little up,
 * and the forearm line that a wrist bent by GRIP.ulnar / GRIP.extension needs. `up` is world up.
 */
export function handFrame(aim: V3, right: V3, up: V3, g = GRIP): HandFrame {
  const a = norm(aim), p = g.pronation * D;
  // back of the hand: out to the right, turned up by the pronation, and square to the barrel
  let back = add(scale(right, Math.cos(p)), up, Math.sin(p)); back = norm(add(back, a, -dot(back, a)));
  const side = cross(a, back);                       // the third axis, square to both
  // in the hand's frame the barrel = fingers cos(o) + thumb sin(o), so barrel x back = fingers sin(o) - thumb cos(o) (right hand: thumb = back x fingers);
  // solving the two gives fingers = barrel cos(o) + side sin(o)
  const o = g.oblique * D;
  const fingers = norm(add(scale(a, Math.cos(o)), side, Math.sin(o)));
  const thumb = norm(cross(back, fingers));
  // the forearm comes into the wrist from the thumb's side (ulnar bend) and from the palm's side (extension)
  const u = g.ulnar * D, e = g.extension * D;
  const forearm = norm(add(add(scale(fingers, Math.cos(u) * Math.cos(e)), thumb, Math.sin(u)), back, -Math.sin(e)));
  return { fingers, back, thumb, forearm };
}

/**
 * Where the wrist goes, from the shoulder joint `shoulder`: in front of the hip and a little inside the shoulder line, lifted with the beam.
 * `flat` = the aim flattened onto the ground (unit), `pitch` = the aim's elevation (radians, + up).
 */
export function wristTarget(shoulder: V3, flat: V3, right: V3, up: V3, pitch: number, g = GRIP): V3 {
  const lift = pitch > 0 ? Math.sin(pitch) * g.liftUp : Math.sin(pitch) * g.liftDown;
  return add(add(add(shoulder, flat, g.reach + Math.max(0, lift) * 0.4), up, -g.drop + lift), right, -g.inward);
}

/** The middle of the grip (where the barrel's axis crosses the palm), from the wrist joint, the hand frame and the wrist-to-knuckle length. */
export function gripPoint(wrist: V3, f: HandFrame, knuckle: number, g = GRIP): V3 {
  return add(add(wrist, f.fingers, knuckle * g.palm), f.back, -g.below);
}
