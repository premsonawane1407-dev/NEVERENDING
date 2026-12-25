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
  /**
   * The three carries, wrist from the shoulder joint in metres (forward along the flattened aim, down, out from the body), blended by `raise` 0 .. 0.5 .. 1:
   * lowered = arm hanging nearly straight beside the thigh, the beam on the ground a couple of metres ahead (resting between searches);
   * carry = hand in front of the hip, elbow bent, beam ahead (walking with it); raised = hand by the shoulder, elbow down and out, forearm up on a slant (searching).
   */
  poses: {
    lowered: { reach: 0.12, drop: 0.5, out: 0.07 },
    carry: { reach: 0.3, drop: 0.38, out: 0.07 },
    raised: { reach: 0.2, drop: -0.01, out: 0.12 },
  },
  /** lowered, the torch points at the ground this far below level (radians), whatever the view's pitch */
  loweredPitch: -0.6,
  /** which way the elbow points while the arm reaches (a pole for the two-bone solve): down, out to their side, a little back */
  pole: { down: 1, out: 0.7, back: 0.2 },
  /** wrist bend beyond its grip-neutral line, degrees, that the hand will take before the torch has to give way and follow the forearm */
  wristLimit: 30,
  /** aiming up lifts the whole arm (the shoulder does it); aiming down mostly the wrist, so the hand drops less than the beam */
  liftUp: 0.34, liftDown: 0.12,
  /** finger flexion, degrees, at the knuckle, the middle and the end joint, around a 4 to 5 cm barrel; the little finger closes a little more, the index a little less */
  curl: { index: [72, 98, 55], middle: [76, 102, 55], ring: [80, 102, 55], pinky: [82, 98, 50] } as Record<'index' | 'middle' | 'ring' | 'pinky', [number, number, number]>,
  /** the axis (bind frame) a right finger bends about toward the palm: measured on the survivor, Daren and the man in the suit (same rig) */
  fingerAxis: [0, 0, -1] as [number, number, number],
  /** thumb: its base joint turned (bind-frame degrees) so it lies along the top of the barrel, toward the lens (Ram's reference pictures: thumb on top, fingers under) */
  thumb: { base: [40, 0, -40] as [number, number, number], bendAxis: [0, 0, -1] as [number, number, number], bend: [20, 30] as [number, number] },
  /** from the wrist joint to the middle of the grip, as a share of wrist-to-knuckle, and how far below the palm the barrel's axis runs (m) */
  palm: 0.55, below: 0.034,
  /** the barrel's middle sits this far ahead of the grip (m): more of the torch shows in front of the fist than behind it */
  ahead: 0.03,
  /**
   * Seating the barrel against the real knuckles (seatBarrel) and wrapping each finger onto its surface (wrapFinger), as VR hand-grab systems conform the
   * fingers to the held object's collider (Meta Interaction SDK "Touch Hand Grab"): the barrel runs under the knuckle row, `under` (m) below the knuckle
   * joints' centres (the joint centre to the palm's skin), `back` (m) toward the wrist (the handle lies across the distal palm crease, Napier 1956);
   * `finger` (m) is half a finger's thickness, so the joints sit on a circle that far outside the barrel; `tip` = the end phalanx's length as a share of
   * the middle one's (about 0.8, Buryanov & Kotiuk 2010); `limits` = the most each joint bends (degrees: knuckle, middle, end; Hume et al. 1990).
   */
  seat: { under: 0.014, back: 0.008, finger: 0.0085, tip: 0.8, limits: [90, 110, 80] as [number, number, number] },
  /** the thumb along the top of the barrel toward the lens (Ram's references): angle round the barrel from the palm toward the top, and how far along it each joint sits (m) */
  thumbLay: { angle: [55, 80, 90] as [number, number, number], along: [0.01, 0.032, 0.054] as [number, number, number], lift: 0.0095 },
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

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** The wrist target for a `raise` of 0 (lowered) .. 0.5 (carry) .. 1 (raised), lifted with the beam's pitch the way wristTarget does. */
export function wristFor(raise: number, shoulder: V3, flat: V3, right: V3, up: V3, pitch: number, g = GRIP): V3 {
  const r = clamp(raise, 0, 1), P = g.poses, lo = r < 0.5 ? P.lowered : P.carry, hi = r < 0.5 ? P.carry : P.raised, k = r < 0.5 ? r * 2 : (r - 0.5) * 2;
  const reach = lerp(lo.reach, hi.reach, k), drop = lerp(lo.drop, hi.drop, k), out = lerp(lo.out, hi.out, k);
  const held = clamp(r * 2, 0, 1);                                                   // a hanging arm does not lift with the view
  const lift = (pitch > 0 ? Math.sin(pitch) * g.liftUp : Math.sin(pitch) * g.liftDown) * held;
  return add(add(add(shoulder, flat, reach + Math.max(0, lift) * 0.4), up, -drop + lift), right, out);
}

/** How far the beam drops toward the ground for a given raise (0 lowered: all the way to GRIP.loweredPitch; 0.5 and up: not at all). */
export function beamPitch(raise: number, pitch: number, g = GRIP): number { const w = clamp(1 - raise * 2, 0, 1); return lerp(pitch, Math.min(pitch, g.loweredPitch), w * w * (3 - 2 * w)); }

/**
 * Two-bone arm: shoulder `s`, wanted wrist `w`, upper and lower lengths. Returns the elbow, bent toward `pole` (unit), and the wrist actually reached
 * (pulled in along the line when the target is out of reach, so the arm never snaps straight).
 */
export function solveArm(s: V3, w: V3, upper: number, lower: number, pole: V3): { elbow: V3; wrist: V3 } {
  const d0 = { x: w.x - s.x, y: w.y - s.y, z: w.z - s.z }, len0 = Math.hypot(d0.x, d0.y, d0.z) || 1e-6, dir = scale(d0, 1 / len0);
  const d = clamp(len0, Math.abs(upper - lower) + 1e-3, (upper + lower) * 0.985), wrist = add(s, dir, d);
  const a = (upper * upper - lower * lower + d * d) / (2 * d), h = Math.sqrt(Math.max(0, upper * upper - a * a));
  let bend = add(pole, dir, -dot(pole, dir)); if (Math.hypot(bend.x, bend.y, bend.z) < 1e-4) bend = { x: 0, y: -1, z: 0 }; bend = norm(bend);
  return { elbow: add(add(s, dir, a), bend, h), wrist };
}

/**
 * The hand on a forearm that is already placed: the barrel along `aim`, turned about the barrel so the forearm comes into the wrist where a hammer grip with its
 * neutral bend wants it (least wrist strain). If that would need more than GRIP.wristLimit of extra bend, the torch gives way toward the forearm.
 * Returns the frame and the barrel direction actually used.
 */
export function handOnForearm(aim: V3, forearm: V3, g = GRIP): HandFrame & { barrel: V3 } {
  const o = g.oblique * D, u = g.ulnar * D, e = g.extension * D;
  // hand-local axes as plain coefficients on (fingers, back, thumb)
  const bl = { f: Math.cos(o), b: 0, t: Math.sin(o) };
  const fl0 = { f: Math.cos(u) * Math.cos(e), b: -Math.sin(e), t: Math.sin(u) }, fn = Math.hypot(fl0.f, fl0.b, fl0.t), fl = { f: fl0.f / fn, b: fl0.b / fn, t: fl0.t / fn };
  const want = Math.acos(clamp(bl.f * fl.f + bl.b * fl.b + bl.t * fl.t, -1, 1));       // angle between barrel and forearm in the neutral grip
  const fa = norm(forearm); let a = norm(aim);
  // the wrist takes up to wristLimit of difference; beyond that the barrel is swung toward (or away from) the forearm
  const have = Math.acos(clamp(dot(a, fa), -1, 1)), lim = g.wristLimit * D;
  if (Math.abs(have - want) > lim) {
    const tgt = have > want ? want + lim : want - lim, perp = add(a, fa, -dot(a, fa)), pn = Math.hypot(perp.x, perp.y, perp.z);
    if (pn > 1e-5) a = norm(add(scale(fa, Math.cos(tgt)), scale(perp, 1 / pn), Math.sin(tgt)));
  }
  // local: barrel, the forearm's part square to the barrel, and their cross; world: the same three
  const pl0 = { f: fl.f - bl.f * Math.cos(want), b: fl.b - bl.b * Math.cos(want), t: fl.t - bl.t * Math.cos(want) }, pln = Math.hypot(pl0.f, pl0.b, pl0.t);
  const pw0 = add(fa, a, -dot(fa, a)), pwn = Math.hypot(pw0.x, pw0.y, pw0.z);
  if (pln < 1e-5 || pwn < 1e-5) { const h = handFrame(a, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, g); return { ...h, barrel: a }; }
  const pl = { f: pl0.f / pln, b: pl0.b / pln, t: pl0.t / pln }, pw = scale(pw0, 1 / pwn);
  // coordinates on (fingers, back, thumb); that basis is left-handed for a right hand (thumb = back x fingers), so the true barrel x p is minus the formula's cross
  const L = (c: { f: number; b: number; t: number }): V3 => ({ x: c.f, y: c.b, z: c.t });
  const lb = L(bl), lp = L(pl), lq = scale(cross(lb, lp), -1), wq = cross(a, pw);
  // the rotation sends lb -> a, lp -> pw, lq -> wq; the world image of each local axis i is sum over the three of (its i-th coordinate) x (its image)
  const col = (i: 0 | 1 | 2): V3 => { const k = (v: V3): number => (i === 0 ? v.x : i === 1 ? v.y : v.z); return add(add(scale(a, k(lb)), pw, k(lp)), wq, k(lq)); };
  const fingers = norm(col(0)), back = norm(col(1)), thumb = norm(col(2));
  return { fingers, back, thumb, forearm: fa, barrel: a };
}

/** radius (m) of the torch at a point along it: the third-person torch tapers from 19 mm at the tail to 26 mm at the head over 17 cm */
export function barrelRadius(along: number, g = { mid: 0.0225, taper: 0.007 / 0.17 }): number { return g.mid + along * g.taper; }

/**
 * Where the barrel's axis runs so it lies in the palm under the knuckles: `knuckles` = the four knuckle joints (world), `f` = the hand frame, `axis` = the barrel
 * direction. Returns a point on the axis level with the knuckle row.
 */
export function seatBarrel(knuckles: V3[], f: HandFrame, r: number, g = GRIP): V3 {
  const k = knuckles.reduce((a, b) => add(a, b, 1 / knuckles.length), { x: 0, y: 0, z: 0 });
  return add(add(k, f.back, -(r + g.seat.under)), f.fingers, -g.seat.back);
}

/**
 * Wrap one finger round a barrel: the knuckle stays, and its middle joint, end joint and tip are put on a circle `r + finger` from the axis (the finger's middle
 * resting on the surface), going round the way the finger points, each joint bent no more than its limit. Works in the plane square to the barrel through the
 * knuckle (fingers close nearly square to a handle; the slant of a power grip is in the knuckle row). Returns [middle joint, end joint, tip].
 */
export function wrapFinger(knuckle: V3, axisAt: V3, axis: V3, along: V3, lens: [number, number, number], r: number, g = GRIP): [V3, V3, V3] {
  const a = norm(axis), rf = r + g.seat.finger;
  const C = add(axisAt, a, dot({ x: knuckle.x - axisAt.x, y: knuckle.y - axisAt.y, z: knuckle.z - axisAt.z }, a));
  const ru = { x: knuckle.x - C.x, y: knuckle.y - C.y, z: knuckle.z - C.z }; const d0 = Math.hypot(ru.x, ru.y, ru.z) || 1e-6; const u = scale(ru, 1 / d0);
  let v = add(add(along, a, -dot(along, a)), u, -dot(along, u)); if (Math.hypot(v.x, v.y, v.z) < 1e-6) v = cross(a, u); v = norm(v);
  const at = (t: number, R: number): V3 => add(C, add(scale(u, Math.cos(t) * R), v, Math.sin(t) * R));
  const [l0, l1, l2] = lens;
  // the middle joint: where a circle of the first phalanx's length round the knuckle meets the wrap circle (if the knuckle is too far out, straight at the axis)
  let p1: V3; const c = (d0 * d0 + rf * rf - l0 * l0) / (2 * d0 * rf);
  if (d0 <= rf) p1 = add(knuckle, v, l0); else if (c > 1) p1 = add(knuckle, u, -l0); else p1 = at(Math.acos(Math.max(-1, c)), rf);
  const t1 = Math.atan2(dot({ x: p1.x - C.x, y: p1.y - C.y, z: p1.z - C.z }, v), dot({ x: p1.x - C.x, y: p1.y - C.y, z: p1.z - C.z }, u));
  const t2 = t1 + 2 * Math.asin(Math.min(1, l1 / (2 * rf))), t3 = t2 + 2 * Math.asin(Math.min(1, l2 / (2 * rf)));
  const pts: V3[] = [knuckle, p1, at(t2, rf), at(t3, rf)];
  // joint limits: a joint that would bend too far stops there (the finger then stands off the surface a little rather than folding through it)
  const segs = [0, 1, 2].map((i) => norm({ x: pts[i + 1]!.x - pts[i]!.x, y: pts[i + 1]!.y - pts[i]!.y, z: pts[i + 1]!.z - pts[i]!.z }));
  const len = [l0, l1, l2];
  for (let i = 1; i < 3; i++) {
    const prev = segs[i - 1]!, cur = segs[i]!; const ang = Math.acos(Math.max(-1, Math.min(1, dot(prev, cur)))), lim = g.seat.limits[i]! * D;
    if (ang > lim) { const n = norm(cross(prev, cur)); const w = cross(n, prev); segs[i] = norm(add(scale(prev, Math.cos(lim)), w, Math.sin(lim))); }
    pts[i + 1] = add(pts[i]!, segs[i]!, len[i]!);
    if (i === 1) { const nx = norm({ x: pts[3]!.x - pts[2]!.x, y: pts[3]!.y - pts[2]!.y, z: pts[3]!.z - pts[2]!.z }); segs[2] = dot(nx, nx) > 0 ? nx : segs[2]!; }
  }
  return [pts[1]!, pts[2]!, pts[3]!];
}

/**
 * The thumb's middle joint, end joint and tip laid along the top of the barrel toward the lens: `fromPalm` = the direction from the axis to the palm, `top` = round
 * toward the top, `lens` = the thumb's three segment lengths. Each joint goes on the surface (lift above it) at its angle round the barrel, as far toward the lens as
 * its segment reaches from the joint before, so the thumb keeps its own length and never dips into the torch.
 */
export function layThumb(base: V3, axisAt: V3, axis: V3, fromPalm: V3, top: V3, r: number, lens: [number, number, number], g = GRIP): [V3, V3, V3] {
  const a = norm(axis); const u = norm(add(fromPalm, a, -dot(fromPalm, a))); const w = norm(add(add(top, a, -dot(top, a)), u, -dot(top, u)));
  const T = g.thumbLay, R = r + T.lift; const out: V3[] = []; let prev = base;
  const rel = (p: V3): V3 => ({ x: p.x - axisAt.x, y: p.y - axisAt.y, z: p.z - axisAt.z });
  for (let i = 0; i < 3; i++) {
    const t = T.angle[i]! * D, ring = add(scale(u, Math.cos(t) * R), w, Math.sin(t) * R);    // the point round the barrel, at axial 0
    const q = rel(prev), sp = dot(q, a), perp = add(q, a, -sp);                              // |ring + a s - q|^2 = l^2, solved for s
    const dx = { x: ring.x - perp.x, y: ring.y - perp.y, z: ring.z - perp.z }; const disc = lens[i]! * lens[i]! - dot(dx, dx);
    const sAx = disc >= 0 ? sp + Math.sqrt(disc) : sp + T.along[i]! - (i ? T.along[i - 1]! : 0);
    const p = add(add(axisAt, ring), a, sAx); out.push(p); prev = p;
  }
  return out as [V3, V3, V3];
}
