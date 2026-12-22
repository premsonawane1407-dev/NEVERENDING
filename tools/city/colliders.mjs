/**
 * Collision footprint of an enterable model: slices the triangles that stand in the body-height band, rasterises them on a grid in the building frame
 * (origin = centre of the scaled model's bounding box, y = 0 at the floor) and merges the cells into oriented-box-ready rectangles.
 *   node tools/city/colliders.mjs <model> [--scale 1] [--band 0.3,2.0] [--cell 0.1] [--grow 1] [--origin x,z] [--hole x0,x1,y0,y1,z0,z1 ...] [--png out.png]
 * Prints a TypeScript array literal ([cx, cz, hx, hz] per box). Holes (doorways) are the same boxes the runtime cuts out of the visual mesh.
 */
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const name = a[0], S = +opt('--scale', 1), [b0, b1] = opt('--band', '0.3,2.0').split(',').map(Number), cell = +opt('--cell', 0.1), grow = +opt('--grow', 1);
const holes = a.flatMap((x, i) => (x === '--hole' ? [a[i + 1].split(',').map(Number)] : []));
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(resolve(root, 'public/assets/models', name + '.glb'));
const tris = []; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
const mul = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION'), idx = prim.getIndices(); const n = idx ? idx.getCount() : pos.getCount(); const get = (i) => { const v = mul(M, pos.getElement(idx ? idx.getScalar(i) : i, []).map((x) => x)); return v.map((x) => x * S); };
    for (let i = 0; i < n; i += 3) { const t = [get(i), get(i + 1), get(i + 2)]; tris.push(t); for (const p of t) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  }
}
const [o0, o1] = opt('--origin', '0,0').split(',').map(Number);   // building-frame origin, relative to the bounding-box centre (the shell centre)
const cx = (lo[0] + hi[0]) / 2 + o0, cz = (lo[2] + hi[2]) / 2 + o1, fy = lo[1];
const W = Math.ceil((hi[0] - lo[0]) / cell) + 6, H = Math.ceil((hi[2] - lo[2]) / cell) + 6; const ox = lo[0] - cx - 3 * cell, oz = lo[2] - cz - 3 * cell; const grid = new Uint8Array(W * H);
const inHole = (p) => holes.some((h) => p[0] >= h[0] && p[0] <= h[1] && p[1] >= h[2] && p[1] <= h[3] && p[2] >= h[4] && p[2] <= h[5]);
let used = 0;
for (const t of tris) {
  const P = t.map((p) => [p[0] - cx, p[1] - fy, p[2] - cz]); const c = [(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3];
  if (inHole(c)) continue; const ymin = Math.min(P[0][1], P[1][1], P[2][1]), ymax = Math.max(P[0][1], P[1][1], P[2][1]); if (ymax < b0 || ymin > b1) continue;
  const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]]; const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; const nl = Math.hypot(nx, ny, nz) || 1; if (Math.abs(ny) / nl > 0.5) continue;
  used++; for (let e = 0; e < 3; e++) { const p = P[e], q = P[(e + 1) % 3]; const L = Math.hypot(q[0] - p[0], q[2] - p[2]); const steps = Math.max(1, Math.ceil(L / (cell * 0.5))); for (let s = 0; s <= steps; s++) { const f = s / steps, x = p[0] + (q[0] - p[0]) * f, z = p[2] + (q[2] - p[2]) * f; const gx = Math.floor((x - ox) / cell), gz = Math.floor((z - oz) / cell); if (gx >= 0 && gz >= 0 && gx < W && gz < H) grid[gz * W + gx] = 1; } }
}
const g2 = new Uint8Array(W * H); for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (grid[z * W + x]) for (let dz = -grow; dz <= grow; dz++) for (let dx = -grow; dx <= grow; dx++) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < W && Z < H) g2[Z * W + X] = 1; }
// greedy rectangle cover: horizontal runs, then extend downwards while the same run is solid
const done = new Uint8Array(W * H), boxes = [];
for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
  if (!g2[z * W + x] || done[z * W + x]) continue; let x1 = x; while (x1 + 1 < W && g2[z * W + x1 + 1] && !done[z * W + x1 + 1]) x1++;
  let z1 = z; outer: while (z1 + 1 < H) { for (let X = x; X <= x1; X++) if (!g2[(z1 + 1) * W + X] || done[(z1 + 1) * W + X]) break outer; z1++; }
  for (let Z = z; Z <= z1; Z++) for (let X = x; X <= x1; X++) done[Z * W + X] = 1;
  boxes.push([+(ox + ((x + x1 + 1) / 2) * cell).toFixed(2), +(oz + ((z + z1 + 1) / 2) * cell).toFixed(2), +(((x1 - x + 1) * cell) / 2).toFixed(2), +(((z1 - z + 1) * cell) / 2).toFixed(2)]);
}
console.error(`${name}: ${tris.length} tris, ${used} wall tris in band, size ${(hi[0] - lo[0]).toFixed(2)} x ${(hi[1] - lo[1]).toFixed(2)} x ${(hi[2] - lo[2]).toFixed(2)}, bbox centre ${cx.toFixed(2)},${cz.toFixed(2)}, floor y ${fy.toFixed(2)} -> ${boxes.length} boxes`);
console.log(JSON.stringify(boxes));
const png = opt('--png', null); if (png) { const px = 6, img = Buffer.alloc(W * H * px * px * 3, 30); for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) { const v = g2[z * W + x] ? 235 : grid[z * W + x] ? 150 : 30; for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) { const o = ((z * px + j) * W * px + x * px + i) * 3; img[o] = img[o + 1] = img[o + 2] = v; } } await sharp(img, { raw: { width: W * px, height: H * px, channels: 3 } }).png().toFile(resolve(root, png)); }
