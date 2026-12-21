/**
 * Damped-spring maths for the physical-camera layers. Uses the EXACT analytic solution of
 *   x'' = -2·ζ·ω·x' - ω²·(x - target)
 * so it is unconditionally stable for any time step (including huge ones after a tab switch) and never gains energy.
 * No allocation: the state object is mutated in place.
 */
export interface SpringState { x: number; v: number }
export const makeSpring = (x = 0, v = 0): SpringState => ({ x, v });

/** Advance `s` by dt seconds towards `target`. omega = angular frequency (rad/s), zeta = damping ratio (1 = critical). */
export function springStep(s: SpringState, target: number, omega: number, zeta: number, dt: number): void {
  if (dt <= 0) return;
  if (omega <= 1e-6) { s.x += s.v * dt; return; }
  const d0 = s.x - target, v0 = s.v;
  let d: number, v: number;
  if (Math.abs(zeta - 1) < 1e-4) {                 // critically damped
    const e = Math.exp(-omega * dt), c = v0 + omega * d0;
    d = (d0 + c * dt) * e; v = (v0 - omega * c * dt) * e;
  } else if (zeta < 1) {                           // under-damped (rings)
    const wd = omega * Math.sqrt(1 - zeta * zeta), e = Math.exp(-zeta * omega * dt), cs = Math.cos(wd * dt), sn = Math.sin(wd * dt);
    const B = (v0 + zeta * omega * d0) / wd;
    d = e * (d0 * cs + B * sn); v = e * (v0 * cs - ((zeta * omega * v0 + omega * omega * d0) / wd) * sn);
  } else {                                         // over-damped (creeps)
    const q = Math.sqrt(zeta * zeta - 1), r1 = -omega * (zeta - q), r2 = -omega * (zeta + q);
    const c2 = (v0 - r1 * d0) / (r2 - r1), c1 = d0 - c2, e1 = Math.exp(r1 * dt), e2 = Math.exp(r2 * dt);
    d = c1 * e1 + c2 * e2; v = c1 * r1 * e1 + c2 * r2 * e2;
  }
  s.x = target + d; s.v = v;
}

/** Add an instantaneous velocity kick (impacts, landings). */
export function springKick(s: SpringState, dv: number): void { s.v += dv; }
