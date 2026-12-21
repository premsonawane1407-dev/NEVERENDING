import { BufferGeometry, CylinderGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/Rng';

/**
 * Procedural bare deciduous tree (late-autumn silhouette, W2/W4 reference). Fills asset gap G1 (no licensed low-poly
 * realistic tree exists in our CC0 shortlist). ~1k triangles, deterministic per seed.
 */
export function bareTreeGeometry(seed: number, height = 10): BufferGeometry {
  const rnd = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  const seg = (a: Vector3, b: Vector3, r0: number, r1: number): void => {
    const len = a.distanceTo(b); const g = new CylinderGeometry(r1, r0, len, 5, 1, true);
    const q = new Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    g.applyMatrix4(new Matrix4().compose(mid, q, new Vector3(1, 1, 1))); parts.push(g.toNonIndexed());
  };
  const branch = (o: Vector3, dir: Vector3, len: number, r: number, depth: number): void => {
    const end = o.clone().add(dir.clone().multiplyScalar(len));
    seg(o, end, r, r * 0.66);
    if (depth <= 0 || len < 0.45) return;
    const n = depth >= 3 ? 3 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const az = rnd() * Math.PI * 2; const tilt = (0.38 + rnd() * 0.45);
      const ref = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
      const side = new Vector3().crossVectors(dir, ref).normalize(); const side2 = new Vector3().crossVectors(dir, side).normalize();
      const nd = dir.clone().multiplyScalar(Math.cos(tilt)).add(side.multiplyScalar(Math.sin(tilt) * Math.cos(az))).add(side2.multiplyScalar(Math.sin(tilt) * Math.sin(az))).normalize();
      nd.y += 0.12; nd.normalize();
      const t = 0.7 + rnd() * 0.3;
      branch(o.clone().add(dir.clone().multiplyScalar(len * t)).lerp(end, 0.0), nd, len * (0.66 + rnd() * 0.12), r * 0.6, depth - 1);
    }
  };
  const trunkH = height * 0.36;
  branch(new Vector3(0, 0, 0), new Vector3((rnd() - 0.5) * 0.08, 1, (rnd() - 0.5) * 0.08).normalize(), trunkH, 0.20 + rnd() * 0.06, 4);
  return mergeGeometries(parts) as BufferGeometry;
}
