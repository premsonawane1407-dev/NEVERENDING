/**
 * Selective landforms for the city (Stage 2). Pure function of (seed, x, z): no state that depends on what was generated first,
 * so every chunk, junction and road that asks for a height at the same world point gets the same answer (no seams by construction).
 *
 * Most of the world is level. Each 520 m cell has a ~32 % chance of owning ONE landform (a hill, an elongated shallow valley or an
 * asymmetric hillside with a steep and a gentle flank); the rest of the cell is flat apart from a tiny base undulation (+-0.3 m) that keeps
 * lawns from looking like a billiard table. Radii scale with amplitude so that the steepest part of any landform stays at ~4.5 % grade
 * (a 6 m hill is at least ~220 m across): roads over a hill are gentle, never a ramp. See docs/PREPRODUCTION/CITY_NETWORK_DESIGN.md.
 */
import { hash32 } from '../core/Rng';
import { noise2 } from '../world/Terrain';

export const LAND_CELL = 520;
const U32 = 4294967296;
/** Largest distance (m) from a landform's centre at which it still changes the height. Forms from cells up to 2 cells away can reach a point. */
const MAX_REACH = 760;

export type FormKind = 'hill' | 'valley' | 'hillside';
export interface Form {
  kind: FormKind; cx: number; cz: number;
  /** orientation of the long axis (radians) */ psi: number;
  /** half-extents along (u = long axis, v = across); `rUp`/`rDown` are the two flanks along u (hillside: unequal). */
  rUp: number; rDown: number; rV: number; amp: number;
}

const bump = (r: number): number => { if (r >= 1) return 0; const c = Math.cos(Math.PI * 0.5 * r); return c * c; };

export class Land {
  private readonly cache = new Map<string, Form[]>();
  constructor(readonly seed = 7001, readonly amplitude = 1) {}

  private u(i: number, j: number, layer: number): number { return hash32(this.seed, Math.imul(i, 73856093) ^ Math.imul(j, 19349663), 200 + layer) / U32; }

  /** The landform owned by cell (i, j), if any. */
  form(i: number, j: number): Form | null {
    if (this.u(i, j, 0) >= 0.32) return null;
    const r = this.u(i, j, 1), kind: FormKind = r < 0.42 ? 'hill' : r < 0.72 ? 'valley' : 'hillside';
    const A = kind === 'hill' ? 3 + 3 * this.u(i, j, 2) : kind === 'valley' ? 2 + 2.2 * this.u(i, j, 2) : 3 + 2.5 * this.u(i, j, 2);
    const base = A * (36 + 18 * this.u(i, j, 3));                         // flank radius so max slope ~ 1.57 A / R <= 4.4 %
    const aspect = kind === 'valley' ? 1.5 + 0.9 * this.u(i, j, 4) : 1 + 0.5 * this.u(i, j, 4);
    const psi = this.u(i, j, 5) * Math.PI;
    const down = kind === 'hillside' ? base : base * aspect, up = kind === 'hillside' ? base * (1.9 + 0.7 * this.u(i, j, 6)) : base * aspect;
    return { kind, cx: (i + 0.15 + 0.7 * this.u(i, j, 7)) * LAND_CELL, cz: (j + 0.15 + 0.7 * this.u(i, j, 8)) * LAND_CELL, psi, rUp: Math.min(up, MAX_REACH), rDown: Math.min(down, MAX_REACH), rV: Math.min(base, MAX_REACH), amp: kind === 'valley' ? -A : A };
  }

  /** The landforms that can reach cell (ci, cj) (cached). */
  private formsNear(ci: number, cj: number): Form[] {
    const k = `${ci},${cj}`; let f = this.cache.get(k); if (f) return f; f = [];
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) { const o = this.form(i, j); if (o) f.push(o); }
    this.cache.set(k, f); return f;
  }

  private static evalForm(f: Form, x: number, z: number): number {
    const dx = x - f.cx, dz = z - f.cz; if (dx * dx + dz * dz > MAX_REACH * MAX_REACH) return 0;
    const c = Math.cos(f.psi), s = Math.sin(f.psi), u = dx * c + dz * s, v = -dx * s + dz * c;
    const ru = u >= 0 ? f.rUp : f.rDown; return f.amp * bump(Math.hypot(u / ru, v / f.rV));
  }

  /** Landforms only (no base undulation). */
  form_height(x: number, z: number): number {
    const fs = this.formsNear(Math.floor(x / LAND_CELL), Math.floor(z / LAND_CELL)); let h = 0;
    for (const f of fs) h += Land.evalForm(f, x, z); return h * this.amplitude;
  }
  /** Total natural ground height (m). */
  height(x: number, z: number): number {
    if (this.amplitude === 0) return 0;
    const n = 0.22 * noise2(x / 71 + 3.3, z / 71 + 9.7, this.seed + 21) + 0.07 * noise2(x / 23 + 1.9, z / 23 - 4.1, this.seed + 22);
    return this.form_height(x, z) + n * this.amplitude;
  }
  /** Slope magnitude of the landforms alone (rise / run): "is this hillside country". */
  formSlope(x: number, z: number, h = 6): number {
    const gx = (this.form_height(x + h, z) - this.form_height(x - h, z)) / (2 * h), gz = (this.form_height(x, z + h) - this.form_height(x, z - h)) / (2 * h);
    return Math.hypot(gx, gz);
  }
  /** Slope magnitude of the total surface (central difference, +-h m). */
  slope(x: number, z: number, h = 3): number {
    const gx = (this.height(x + h, z) - this.height(x - h, z)) / (2 * h), gz = (this.height(x, z + h) - this.height(x, z - h)) / (2 * h);
    return Math.hypot(gx, gz);
  }
}
