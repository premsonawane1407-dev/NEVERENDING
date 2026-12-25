/**
 * The first-person torch hand's reactions on top of its walk, run and lag (ViewModel): where you look, being frightened, crouching and looking closely.
 * Pure: numbers in, offsets out (metres in view-camera space, +x right, +y up, +z toward the eye; degrees of the beam end's pitch, yaw toward the middle, roll).
 * The reasons are in docs/CHARACTER_REALISM/TORCH_GRIP.md ("First person, the full system").
 */
export interface FpFeel {
  /** camera pitch, radians (+ up) */ pitch: number;
  /** 0..1 how frightened (player/acting.ts) */ fear: number;
  /** 0..1 the brief jolt of a fright (a spring kicked when the fear jumps) */ startle: number;
  /** 0..1 crouched */ crouch: number;
  /** 0..1 looking closely at something within reach */ inspect: number;
  /** 0..1 sprinting */ sprint: number;
  /** seconds, for the tremor */ time: number;
}
export interface FpOffsets { dx: number; dy: number; dz: number; pitch: number; yaw: number; roll: number; /** 0..1 how much of the ordinary bob and breathing is left (a stiffened or steadied hand moves less) */ loose: number; /** degrees the forearm alone turns about the wrist (+ tips it up in the picture): the head tips further than the arm follows, and the wrist takes the difference */ wristPitch: number }

export const FP = {
  /** looking up, the arm cannot lift as far as the head tips: the hand sinks in the picture and the wrist bends back; looking down it comes up and forward a little */
  lookUpDrop: 0.035, lookDownLift: 0.02, lookDownReach: 0.02, lookWrist: 9,
  /** physiological tremor (always there, barely visible) and the part fear adds: an 8 - 12 Hz shake (enhanced physiological tremor), degrees */
  restTremor: 0.12, fearTremor: 1.1, panicTremor: 0.8,
  /** a fright: the hand pulls in toward the body and up, the beam kicks up (metres / degrees at startle = 1) */
  jolt: { back: 0.03, up: 0.012, pitch: 5 },
  /** frightened for a while, the arm is held closer and a little higher (elbow tucked, ready) */
  guard: { back: 0.016, up: 0.01 },
  /** crouched: lower in the picture, the beam on the ground near you */
  crouch: { down: 0.035, pitch: -8 },
  /** looking closely: the torch goes out toward the thing, a little down, and the hand steadies */
  inspect: { reach: 0.06, pitch: -4, steady: 0.7 },
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Writes the offsets into `out` (so a frame allocates nothing) and returns it. */
export function fpOffsets(f: FpFeel, out: FpOffsets = { dx: 0, dy: 0, dz: 0, pitch: 0, yaw: 0, roll: 0, loose: 1, wristPitch: 0 }): FpOffsets {
  const up = Math.max(0, Math.sin(f.pitch)), down = Math.max(0, -Math.sin(f.pitch)), fear = clamp01(f.fear), st = clamp01(f.startle), cr = clamp01(f.crouch), ins = clamp01(f.inspect);
  const steady = 1 - FP.inspect.steady * ins;
  // 8.7 and 11.3 Hz (inside the 8 - 12 Hz band) and a slow drift so it never repeats visibly
  const t = f.time * Math.PI * 2, shake = (FP.restTremor + FP.fearTremor * fear + FP.panicTremor * fear * clamp01(f.sprint)) * steady;
  const ty = (0.6 * Math.sin(t * 8.7) + 0.4 * Math.sin(t * 11.3 + 1.3)) * shake, tp = (0.6 * Math.sin(t * 9.4 + 2.1) + 0.4 * Math.sin(t * 10.6 + 0.4)) * shake;
  out.dx = 0;
  out.dy = -FP.lookUpDrop * up + FP.lookDownLift * down + FP.jolt.up * st + FP.guard.up * fear - FP.crouch.down * cr;
  out.dz = -FP.lookDownReach * down + FP.jolt.back * st + FP.guard.back * fear - FP.inspect.reach * ins;
  out.wristPitch = -FP.lookWrist * up + FP.lookWrist * 0.6 * down;
  out.pitch = tp + FP.jolt.pitch * st + FP.crouch.pitch * cr + FP.inspect.pitch * ins;
  out.yaw = ty; out.roll = ty * 0.5;
  out.loose = clamp01((1 - 0.5 * st) * (1 - 0.5 * cr) * steady);
  return out;
}
