/** Deterministic smooth noise for organic motion: sums of sines at incommensurate frequencies, bounded to [-1, 1], continuous and cheap. */
export function hash01(n: number): number { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

export class Noise {
  private readonly f: number[]; private readonly p: number[];
  constructor(seed: number, baseHz = 0.3) { this.f = [1, 2.236, 3.617].map((m, i) => baseHz * m * (0.85 + 0.3 * hash01(seed + i))); this.p = [0, 1, 2].map((i) => hash01(seed * 7.3 + i * 13.1) * Math.PI * 2); }
  at(t: number): number { const [f0, f1, f2] = this.f as [number, number, number], [p0, p1, p2] = this.p as [number, number, number]; return (Math.sin(t * f0 * 6.2832 + p0) + 0.6 * Math.sin(t * f1 * 6.2832 + p1) + 0.35 * Math.sin(t * f2 * 6.2832 + p2)) / 1.95; }
}

export const smoothstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));

/** Critically damped spring toward a target: moves smoothly, never overshoots, reaches it in about 4/omega seconds. */
export function damp(current: number, velocity: { v: number }, target: number, omega: number, dt: number): number {
  const x = omega * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = current - target, tmp = (velocity.v + omega * d) * dt;
  velocity.v = (velocity.v - omega * tmp) * e; return target + (d + tmp) * e;
}
