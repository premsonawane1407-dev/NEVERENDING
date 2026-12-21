/**
 * Barrel-distortion mapping shared (conceptually) with the GLSL lens pass, so the maths is unit-tested on the CPU.
 * Coordinates are normalised so the frame's corner is at radius 1. For an OUTPUT point p the lens pass samples the
 * rendered SOURCE at p*(1 + k*|p|²): the corner shows source content from radius 1+k, so the source frame must
 * be rendered (1 + k) times larger — that margin is the "overscan".
 */
export type Vec2 = readonly [number, number];

export function sourceFromOutput(p: Vec2, k: number): Vec2 {
  const f = 1 + k * (p[0] * p[0] + p[1] * p[1]);
  return [p[0] * f, p[1] * f];
}

/** Inverse mapping (output position of a source point) by Newton iteration on the radial function. */
export function outputFromSource(s: Vec2, k: number): Vec2 {
  const rs = Math.hypot(s[0], s[1]);
  if (rs === 0 || k === 0) return [s[0], s[1]];
  let ro = rs;
  for (let i = 0; i < 12; i++) {
    const f = ro * (1 + k * ro * ro) - rs;
    const df = 1 + 3 * k * ro * ro;
    ro -= f / df;
  }
  const scale = ro / rs;
  return [s[0] * scale, s[1] * scale];
}

/** Linear overscan factor the render target needs so the corner never samples outside the source (plus CA margin). */
export function overscanFor(k: number, margin = 0.004): number {
  return k <= 0 ? 1 : 1 + k + margin;
}

/** Exponent of the lens-mask super-ellipse (must match LensPass.ts). */
export const MASK_EXPONENT = 2.7;
/**
 * Largest corner-normalised radius that can still be visible through the lens mask (the rest is black), taken over common
 * display aspects so the answer is safe whatever the window shape. Lets the render target skip the corners the mask hides.
 */
export function visibleRadius(axes: Vec2, rim = 0.02, aspects: readonly number[] = [1.25, 16 / 9, 2.4]): number {
  const ax = axes[0] * (1 + rim), ay = axes[1] * (1 + rim); let best = 0; const N = 48;
  for (const a of aspects) {
    const norm = Math.hypot(a, 1);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = (i / N) * 2 - 1, y = (j / N) * 2 - 1;
      if (Math.pow(Math.abs(x) / ax, MASK_EXPONENT) + Math.pow(Math.abs(y) / ay, MASK_EXPONENT) > 1) continue;
      best = Math.max(best, Math.hypot(x * a, y) / norm);
    }
  }
  return Math.min(1, best);
}
/** Overscan when part of the frame is masked off: the corner sample only has to reach source radius 1 + k*rv². */
export function overscanMasked(k: number, rv: number, margin = 0.004): number {
  return k <= 0 ? 1 : 1 + k * rv * rv + margin;
}
