/**
 * One city edge seen as a straight reference road: frame x = lateral offset (+ = right of travel), frame z = -arc length.
 * This lets the whole StreetGrade machinery (road cross-section, curbs, sidewalks, lot levels, walls, stairs, driveways, aprons)
 * grade a curved street unchanged. See src/world/Grading.ts (GradeField).
 */
import { smoothstep } from '../world/Terrain';
import type { GradeField } from '../world/Grading';
import type { Land } from './Land';
import { pointAt, type NetEdge } from './Net';
import type { EdgeGeom } from './Roads';

const tmpA = { x: 0, z: 0, tx: 0, tz: 0 }, tmpB = { x: 0, z: 0, tx: 0, tz: 0 };

/** Frame (s, lat) -> world, continued as straight lines beyond the two ends of the edge. */
export function frameToWorld(e: NetEdge, s: number, lat: number, out: { x: number; z: number; tx: number; tz: number }): void {
  if (s >= 0 && s <= e.len) { pointAt(e, s, lat, out); return; }
  const at = s < 0 ? 0 : e.len; pointAt(e, at, lat, out); const d = s - at; out.x += out.tx * d; out.z += out.tz * d;
}
/** Yaw (rotation about Y) that maps the frame (x = lat, z = -s) onto the world at arc position s: frame +x -> right normal, frame -z -> travel direction. */
export function frameYaw(e: NetEdge, s: number): number { pointAt(e, Math.min(e.len, Math.max(0, s)), 0, tmpA); return Math.atan2(-tmpA.tx, -tmpA.tz); }

export class EdgeField implements GradeField {
  constructor(readonly eg: EdgeGeom, readonly land: Land) {}
  /** Lateral distance at which the road's own level has been forgotten by the natural ground. */
  static readonly DEC0 = 10; static readonly DEC1 = 46;
  street(x: number, z: number): number {
    const s = -z, e = this.eg.e, c = this.eg.y(s);
    if (x === 0) return c;
    frameToWorld(e, s, 0, tmpA); frameToWorld(e, s, x, tmpB);
    const lp = this.land.height(tmpA.x, tmpA.z), lq = this.land.height(tmpB.x, tmpB.z), corr = c - lp;
    const dec = 1 - smoothstep(EdgeField.DEC0, EdgeField.DEC1, Math.abs(x));
    const X = lq - lp - corr * (1 - dec);
    const a = this.eg.sideHill(s), aeff = a + (1 - a) * smoothstep(18, 46, Math.abs(x));
    return c + X * (aeff / a);
  }
  detail(): number { return 0; }
  gradeZ(_x: number, z: number): number { return -this.eg.dy(-z); }
  sideHill(z: number): number { return this.eg.sideHill(-z); }
  fade(z: number): number { return this.eg.fade(-z); }
}
