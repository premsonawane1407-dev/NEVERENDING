/**
 * Fixed-timestep accumulator (simulation at a constant rate, rendering interpolated by `alpha`). Clamps a long frame
 * (tab switch, breakpoint) to `maxSteps` so the simulation can never spiral. Deterministic: the same sequence of
 * frame times always yields the same number of steps.
 */
export class FixedLoop {
  private acc = 0;
  /** Fraction (0..1) of the next step already elapsed — use to interpolate the render. */
  alpha = 0;
  constructor(readonly dt = 1 / 120, readonly maxSteps = 10) {}
  advance(frameDt: number, step: (dt: number) => void): number {
    this.acc += Math.min(Math.max(frameDt, 0), this.dt * this.maxSteps);
    let n = 0;
    while (this.acc >= this.dt - 1e-12 && n < this.maxSteps) { step(this.dt); this.acc -= this.dt; n++; }
    if (this.acc < 0) this.acc = 0;
    this.alpha = this.acc / this.dt;
    return n;
  }
  reset(): void { this.acc = 0; this.alpha = 0; }
}
