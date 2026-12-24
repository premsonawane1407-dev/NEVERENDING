/**
 * Lawn: one height-field per 48 m world-aligned chunk, sampled from the single CityWorld.lawnMeshY() so neighbouring chunks (and every street's yards)
 * agree exactly. Chunks near streets use a 1 m grid (lot terraces, stoops and walls are ~30 cm features); open land far from any street uses 4 m.
 * Where a fine chunk meets a coarse one, the fine border vertices are pulled onto the coarse edge, so there are no cracks. Normals come from the
 * height function (central differences on a grid that extends one cell past the chunk), so lighting is seamless across chunk borders.
 */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Uint32BufferAttribute, type Material } from 'three';
import type { CityWorld } from './CityWorld';
import { disposeGroup, type Unit } from './RoadMesh';
import type { Cand } from './EdgeIndex';

export const LAWN_CHUNK = 48;
const tmp: Cand[] = [];

export function lawnLevel(w: CityWorld, ci: number, cj: number): 1 | 4 {
  const cx = (ci + 0.5) * LAWN_CHUNK, cz = (cj + 0.5) * LAWN_CHUNK;
  return w.index.query(cx, cz, LAWN_CHUNK * 0.71 + 46, tmp).length > 0 ? 1 : 4;
}

/** A generator (see buildEdgeLots): the height samples dominate, so it yields every few rows of them. */
export function* buildLawnChunk(w: CityWorld, ci: number, cj: number, mat: Material): Generator<void, Unit, void> {
  const lvl = lawnLevel(w, ci, cj), step = lvl, N = LAWN_CHUNK / step, x0 = ci * LAWN_CHUNK, z0 = cj * LAWN_CHUNK, M = N + 3;
  for (const e of w.edgesNear(x0 + LAWN_CHUNK / 2, z0 + LAWN_CHUNK / 2, LAWN_CHUNK * 0.75)) { w.ctx(e); yield; }   // a street's grade is computed on first use: do it here, one street per slice, not inside the height samples
  const H = new Float32Array(M * M);                                          // indices -1 .. N+1
  for (let j = 0; j < M; j++) { for (let i = 0; i < M; i++) H[j * M + i] = w.lawnMeshY(x0 + (i - 1) * step, z0 + (j - 1) * step); if ((j & 7) === 7) yield; }
  const h = (i: number, j: number): number => H[(j + 1) * M + (i + 1)]!;
  // crack-free seams against coarser neighbours
  const nb = [lawnLevel(w, ci - 1, cj), lawnLevel(w, ci + 1, cj), lawnLevel(w, ci, cj - 1), lawnLevel(w, ci, cj + 1)];
  const snap = (border: 'x0' | 'x1' | 'z0' | 'z1', ratio: number): void => {
    for (let t = 1; t < N; t++) {
      if (t % ratio === 0) continue; const a = Math.floor(t / ratio) * ratio, b = a + ratio, f = (t - a) / ratio;
      const get = (u: number): number => (border === 'x0' ? h(0, u) : border === 'x1' ? h(N, u) : border === 'z0' ? h(u, 0) : h(u, N));
      const v = get(a) + (get(b) - get(a)) * f;
      const idx = border === 'x0' ? (t + 1) * M + 1 : border === 'x1' ? (t + 1) * M + N + 1 : border === 'z0' ? M + t + 1 : (N + 1) * M + t + 1; H[idx] = v;
    }
  };
  if (lvl === 1) { if (nb[0] === 4) snap('x0', 4); if (nb[1] === 4) snap('x1', 4); if (nb[2] === 4) snap('z0', 4); if (nb[3] === 4) snap('z1', 4); }
  const nx = N + 1, pos = new Float32Array(nx * nx * 3), nor = new Float32Array(nx * nx * 3), uv = new Float32Array(nx * nx * 2);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const k = j * nx + i, x = i * step, z = j * step;
    pos[k * 3] = x; pos[k * 3 + 1] = h(i, j); pos[k * 3 + 2] = z;
    let gx = (h(i + 1, j) - h(i - 1, j)) / (2 * step), gz = (h(i, j + 1) - h(i, j - 1)) / (2 * step); const l = Math.hypot(gx, 1, gz); gx /= l; gz /= l;
    nor[k * 3] = -gx; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -gz; uv[k * 2] = (x0 + x) / 2.8; uv[k * 2 + 1] = (z0 + z) / 2.8;
  }
  const idx = new Uint32Array(N * N * 6); let q = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * nx + i, b = (j + 1) * nx + i, c = (j + 1) * nx + i + 1, d = j * nx + i + 1; if (((i + j) & 1) === 0) { idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; } else { idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = b; idx[q++] = c; idx[q++] = d; } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(new Uint32BufferAttribute(idx, 1)); g.computeBoundingSphere();
  const group = new Group(); const mesh = new Mesh(g, mat); mesh.receiveShadow = true; group.add(mesh); group.position.set(x0, 0, z0);
  return { group, colliders: [], triangles: N * N * 2, dispose: () => disposeGroup(group) };
}
