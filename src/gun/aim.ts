/**
 * How a frightened person's aim moves while they hold the revolver up (docs/EXPANSION/GUN_PLAN.md, "Aiming"). Pure: numbers in, angles out.
 *
 * The parts, each from the body (references in GUN_PLAN.md and docs/CHARACTER_REALISM/TORCH_GRIP.md):
 *  - tremor: the fine 8 - 12 Hz shake every hand has (enhanced physiological tremor), larger with fear, as the torch hand already shakes (player/fpTorch.ts);
 *  - drift: the slow wander of the whole body and arms holding a weight out (postural sway, larger in untrained shooters than in top-level ones:
 *    Era et al. 1996, "Postural stability and skilled performance", rifle shooters); the 0.4 - 0.8 Hz tones here are this game's;
 *  - breath: each breath lifts and drops the muzzle; at rest about 14 a minute, after a sprint 40 or more (the breath model, audio/body/Breathing.ts);
 *    deeper when out of breath;
 *  - pulse: a small kick at each heartbeat when the heart pounds;
 *  - settle: just raised, the arms overshoot and wobble, and settle in about a second;
 *  - the trigger: a double-action pull of 11 to 12 lb through a long stroke drags the muzzle, for a right-handed shooter low and to the left (the
 *    classic sign of a jerked heavy trigger; Shooting Illustrated, "Mastering the double-action revolver").
 * Amplitudes are this game's (degrees, peak), tuned so a frightened untrained person hits a big figure at a few metres and rarely past fifteen (the
 * RAND study of NYPD shootings: 18 percent of shots hit in gunfights, 37 percent at seven yards or closer).
 */
export interface AimFeel {
  /** seconds (any running clock) */ time: number;
  /** 0..1 how frightened */ fear: number;
  /** breaths a minute */ breathRate: number;
  /** 0..1 out of breath (oxygen debt) */ debt: number;
  /** 0..1 the push of the last heartbeat (decays) */ pulse: number;
  /** 0..1 how loud the heart is (pounding) */ heart: number;
  /** seconds since the gun came fully up */ held: number;
  /** 0..1 how far through the trigger's pull */ pull: number;
  /** single action (hammer cocked): a short light pull, little drag */ cocked: boolean;
  /** 0..1 crouched (steadier: elbows can rest, the body is lower and stiller) */ crouch: number;
  /** m/s the player is moving (walking with the gun up shakes it) */ speed: number;
}

export const AIM = {
  tremor: { base: 0.08, fear: 0.35 },
  drift: { base: 0.22, fear: 0.4, hz: [0.37, 0.61, 0.83] as const },
  breath: { rest: 0.18, debt: 0.9 },
  pulse: 0.12,
  /** just raised: overshoot and wobble this big, gone with this time constant (s) */ settle: { amp: 1.6, tau: 0.32, hz: 2.3 },
  /** a full double-action pull drags this far (degrees, down and left); single action much less */ jerk: { down: 0.9, left: 0.5, cocked: 0.15 },
  /** crouched: this much of the drift and breath is left */ crouchSteady: 0.65,
  /** walking with it up: degrees per m/s of extra bob */ walk: 0.9,
};

export interface AimSway { /** degrees, + to the right */ yaw: number; /** degrees, + up */ pitch: number }

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The breath's phase is integrated by the caller (its rate changes), so a sudden change of rate does not jump the muzzle: pass `breathPhase`
 * in cycles. Use `advanceBreath` each frame.
 */
export function advanceBreath(phase: number, breathRate: number, dt: number): number { return (phase + (dt * breathRate) / 60) % 1; }

export function aimSway(f: AimFeel, breathPhase: number, out: AimSway = { yaw: 0, pitch: 0 }): AimSway {
  const A = AIM, fear = clamp01(f.fear), t = f.time, TAU = Math.PI * 2;
  const steady = 1 - (1 - A.crouchSteady) * clamp01(f.crouch);
  // tremor: two incommensurate tones in the 8 - 12 Hz band
  const tr = A.tremor.base + A.tremor.fear * fear;
  let yaw = tr * (0.6 * Math.sin(TAU * 8.9 * t) + 0.4 * Math.sin(TAU * 11.1 * t + 1.7));
  let pitch = tr * (0.6 * Math.sin(TAU * 9.6 * t + 0.6) + 0.4 * Math.sin(TAU * 10.4 * t + 2.3));
  // drift: three slow tones per axis, never repeating visibly
  const dr = (A.drift.base + A.drift.fear * fear) * steady, [h1, h2, h3] = A.drift.hz;
  yaw += dr * (0.5 * Math.sin(TAU * h1 * t) + 0.3 * Math.sin(TAU * h2 * t + 2.1) + 0.2 * Math.sin(TAU * h3 * t + 4.0));
  pitch += dr * (0.5 * Math.sin(TAU * h2 * t + 0.9) + 0.3 * Math.sin(TAU * h3 * t + 3.3) + 0.2 * Math.sin(TAU * h1 * t + 5.2));
  // breath: the chest rises and the muzzle with it (mostly up and down)
  const br = (A.breath.rest + A.breath.debt * clamp01(f.debt)) * steady, bp = Math.sin(TAU * breathPhase);
  pitch += br * bp; yaw += br * 0.25 * Math.sin(TAU * breathPhase + 1.2);
  // the heartbeat
  pitch += A.pulse * clamp01(f.heart) * clamp01(f.pulse);
  // just raised: an overshoot that rings down
  const s = A.settle.amp * Math.exp(-Math.max(0, f.held) / A.settle.tau);
  pitch += s * Math.cos(TAU * A.settle.hz * f.held); yaw += 0.5 * s * Math.sin(TAU * A.settle.hz * 0.8 * f.held);
  // walking with it raised
  const w = A.walk * Math.min(2, Math.max(0, f.speed));
  pitch += w * 0.6 * Math.sin(TAU * 1.9 * t); yaw += w * 0.4 * Math.sin(TAU * 0.95 * t);
  // the trigger: the heavy pull drags low-left as it goes (most near the end of the stroke, where the shooter squeezes hardest)
  const j = clamp01(f.pull) ** 2 * (f.cocked ? A.jerk.cocked : 1);
  pitch -= A.jerk.down * j; yaw -= A.jerk.left * j;
  out.yaw = yaw; out.pitch = pitch; return out;
}

/**
 * Where a shot goes against where the sights point (radians), from the gun itself: a snub-nosed .38 groups a few centimetres at 7 m from a rest
 * (about 1.5 mrad, 0.1 degree, as the plan says); everything else is the person. Uniform in a disc, from two numbers in 0..1.
 */
export function mechanicalSpread(u: number, v: number): { yaw: number; pitch: number } {
  const MRAD = 0.0015, r = MRAD * Math.sqrt(u), a = Math.PI * 2 * v;
  return { yaw: r * Math.cos(a), pitch: r * Math.sin(a) };
}
