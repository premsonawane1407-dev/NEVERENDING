/**
 * Tiny, pure helpers for time-driven sequences (the opening and the NEW GAME hand-over): clamped ramps, easings and a deterministic hash.
 * No DOM, no three.js: everything that uses them is unit-testable and can be scrubbed to any time.
 */
export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Linear 0..1 across [a, b] (0 before a, 1 after b). */
export const ramp = (t: number, a: number, b: number): number => (b <= a ? (t >= b ? 1 : 0) : clamp01((t - a) / (b - a)));
/** Hermite smoothstep across [a, b]. */
export const smooth = (t: number, a: number, b: number): number => { const k = ramp(t, a, b); return k * k * (3 - 2 * k); };
/** Perlin's smootherstep: zero first AND second derivative at both ends (no visible start or stop). */
export const smoother = (t: number, a: number, b: number): number => { const k = ramp(t, a, b); return k * k * k * (k * (k * 6 - 15) + 10); };
export const easeOutCubic = (k: number): number => 1 - Math.pow(1 - clamp01(k), 3);
export const easeInOutSine = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(k));
/** 1 inside [a, b], with `fade` seconds of smooth edge on each side (0 outside). */
export const window01 = (t: number, a: number, b: number, fade: number): number => smooth(t, a, a + fade) * (1 - smooth(t, b - fade, b));
/** Deterministic pseudo-random in [0, 1) from an integer seed (same value every run, every machine). */
export function hash01(n: number): number { let h = (n | 0) + 0x6d2b79f5; h = Math.imul(h ^ (h >>> 15), h | 1); h ^= h + Math.imul(h ^ (h >>> 7), h | 61); return ((h ^ (h >>> 14)) >>> 0) / 4294967296; }
/** Shortest signed angle difference a - b, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; return d; }

/** A distance-versus-time curve for a camera move: `dist(u)` is the fraction of the journey covered after the fraction `u` of its time, `speed(u)` its slope (d dist / d u). */
export interface TravelProfile { dist(u: number): number; speed(u: number): number }

/**
 * A move with a soft start (smoothstep over the first `accel` of the time), a steady cruise, and a long, very soft stop (the last `brake` of the time).
 * Closed form, so the speed is continuous (no stair-steps): dist(0) = 0, dist(1) = 1 exactly, zero speed at both ends, monotonic.
 */
export function makeTravelProfile(accel = 0.22, brake = 0.45): TravelProfile {
  const a = Math.min(Math.max(accel, 1e-3), 0.98), b = Math.min(Math.max(brake, 1e-3), 1 - a), c = 1 - b, total = 1 - (a + b) / 2;
  const s01 = (k: number): number => k * k * (3 - 2 * k);
  const raw = (u: number): number => {
    if (u <= a) { const k = u / a; return a * (k * k * k - (k * k * k * k) / 2); }
    if (u <= c) return a / 2 + (u - a);
    const k = (u - c) / b; return a / 2 + (c - a) + b * (k - k * k * k + (k * k * k * k) / 2);
  };
  const rawV = (u: number): number => (u <= a ? s01(u / a) : u <= c ? 1 : 1 - s01((u - c) / b));
  return { dist: (u) => (u <= 0 ? 0 : u >= 1 ? 1 : raw(u) / total), speed: (u) => (u <= 0 || u >= 1 ? 0 : rawV(u) / total) };
}
