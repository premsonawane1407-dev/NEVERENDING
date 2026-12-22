/**
 * Retopology + bake for the AI-generated characters (one 1.5 M-triangle mesh, one material, thousands of tiny UV islands, no rig).
 *   node tools/characters/retopo.mjs <in.glb> <outBase> [--tris 24000] [--lods 6000,1500] [--tex 2048] [--height 1.68] [--name calm]
 * Steps (the original file is never modified):
 *   1. read the high-poly mesh and sample its base colour / normal / metal-roughness textures at every vertex (normal map -> object-space normal)
 *   2. weld by position and decimate with meshoptimizer to the target triangle count
 *   3. new UVs for the low-poly mesh: normal-clustered charts, planar projection, shelf packing (every chart at the same texel density)
 *   4. bake: every texel of the new atlas takes the colour / roughness / metal / normal of the nearest high-poly surface point that faces the same way
 *   5. write <outBase>.glb with LOD0 (and optional LOD1, LOD2 sharing the same material), scaled to --height metres, feet on y = 0
 * Also writes <outBase>_masks.png (skin / dress / hair / other classification of the atlas) used by the character material.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const inFile = a[0], outBase = resolve(a[1]); const TRIS = +opt('--tris', 24000), LODS = opt('--lods', '6000,1500').split(',').filter(Boolean).map(Number), RES = +opt('--tex', 2048), HEIGHT = +opt('--height', 1.68);
if (!inFile || !a[1]) { console.error('usage: node tools/characters/retopo.mjs in.glb outBase [--tris N] [--lods a,b] [--tex px] [--height m]'); process.exit(2); }
const t0 = performance.now(); const lap = (m) => console.log(`[${((performance.now() - t0) / 1000).toFixed(1).padStart(5)} s] ${m}`);
await MeshoptSimplifier.ready;

// ------------------------------------------------------------------------------------------------ 1. high-poly + per-vertex samples
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS); const doc = await io.read(inFile); const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0], mat = prim.getMaterial();
const HP = Float32Array.from(prim.getAttribute('POSITION').getArray()), HN = Float32Array.from(prim.getAttribute('NORMAL').getArray()), HUV = Float32Array.from(prim.getAttribute('TEXCOORD_0').getArray()), HI = Uint32Array.from(prim.getIndices().getArray());
const nV = HP.length / 3, nT = HI.length / 3; lap(`high-poly: ${nV} vertices, ${nT} triangles`);
const decode = async (t) => { const { data, info } = await sharp(Buffer.from(t.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
const TX = { base: await decode(mat.getBaseColorTexture()), normal: await decode(mat.getNormalTexture()), mr: await decode(mat.getMetallicRoughnessTexture()) }; lap(`textures decoded (${TX.base.w}x${TX.base.h})`);
function bilinear(t, u, v, out) {
  u -= Math.floor(u); v -= Math.floor(v); const x = u * t.w - 0.5, y = v * t.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; const xa = (x0 + t.w) % t.w, xb = (x0 + 1 + t.w) % t.w, ya = (y0 + t.h) % t.h, yb = (y0 + 1 + t.h) % t.h;
  for (let c = 0; c < 3; c++) { const p00 = t.d[(ya * t.w + xa) * 3 + c], p10 = t.d[(ya * t.w + xb) * 3 + c], p01 = t.d[(yb * t.w + xa) * 3 + c], p11 = t.d[(yb * t.w + xb) * 3 + c]; out[c] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy; }
}
// tangent frame per vertex from the UVs (T = dP/du, B = dP/dv, the shader's convention); the normal map's +Y is image-up = -dP/dv (glTF flips v)
const TA = new Float32Array(nV * 3), BA = new Float32Array(nV * 3);
for (let t = 0; t < nT; t++) {
  const i0 = HI[t * 3], i1 = HI[t * 3 + 1], i2 = HI[t * 3 + 2]; const e1x = HP[i1 * 3] - HP[i0 * 3], e1y = HP[i1 * 3 + 1] - HP[i0 * 3 + 1], e1z = HP[i1 * 3 + 2] - HP[i0 * 3 + 2], e2x = HP[i2 * 3] - HP[i0 * 3], e2y = HP[i2 * 3 + 1] - HP[i0 * 3 + 1], e2z = HP[i2 * 3 + 2] - HP[i0 * 3 + 2];
  const du1 = HUV[i1 * 2] - HUV[i0 * 2], dv1 = HUV[i1 * 2 + 1] - HUV[i0 * 2 + 1], du2 = HUV[i2 * 2] - HUV[i0 * 2], dv2 = HUV[i2 * 2 + 1] - HUV[i0 * 2 + 1], r = du1 * dv2 - du2 * dv1; if (Math.abs(r) < 1e-14) continue;
  let tx = (e1x * dv2 - e2x * dv1) / r, ty = (e1y * dv2 - e2y * dv1) / r, tz = (e1z * dv2 - e2z * dv1) / r, bx = (e2x * du1 - e1x * du2) / r, by = (e2y * du1 - e1y * du2) / r, bz = (e2z * du1 - e1z * du2) / r;
  const tl = Math.hypot(tx, ty, tz) || 1, bl = Math.hypot(bx, by, bz) || 1; tx /= tl; ty /= tl; tz /= tl; bx /= bl; by /= bl; bz /= bl;
  for (const i of [i0, i1, i2]) { TA[i * 3] += tx; TA[i * 3 + 1] += ty; TA[i * 3 + 2] += tz; BA[i * 3] += bx; BA[i * 3 + 1] += by; BA[i * 3 + 2] += bz; }
}
const HCOL = new Uint8Array(nV * 3), HMR = new Uint8Array(nV * 2), HNO = new Float32Array(nV * 3), tmp = [0, 0, 0];
for (let i = 0; i < nV; i++) {
  const u = HUV[i * 2], v = HUV[i * 2 + 1]; bilinear(TX.base, u, v, tmp); HCOL[i * 3] = tmp[0]; HCOL[i * 3 + 1] = tmp[1]; HCOL[i * 3 + 2] = tmp[2]; bilinear(TX.mr, u, v, tmp); HMR[i * 2] = tmp[1]; HMR[i * 2 + 1] = tmp[2];
  bilinear(TX.normal, u, v, tmp); const mx = tmp[0] / 127.5 - 1, my = tmp[1] / 127.5 - 1, mz = tmp[2] / 127.5 - 1;
  let nx = HN[i * 3], ny = HN[i * 3 + 1], nz = HN[i * 3 + 2]; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  let tx = TA[i * 3], ty = TA[i * 3 + 1], tz = TA[i * 3 + 2]; let d = nx * tx + ny * ty + nz * tz; tx -= nx * d; ty -= ny * d; tz -= nz * d; let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
  let bx = -BA[i * 3], by = -BA[i * 3 + 1], bz = -BA[i * 3 + 2]; d = nx * bx + ny * by + nz * bz; bx -= nx * d; by -= ny * d; bz -= nz * d; d = tx * bx + ty * by + tz * bz; bx -= tx * d; by -= ty * d; bz -= tz * d; const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
  let ox = tx * mx + bx * my + nx * mz, oy = ty * mx + by * my + ny * mz, oz = tz * mx + bz * my + nz * mz; const ol = Math.hypot(ox, oy, oz) || 1; HNO[i * 3] = ox / ol; HNO[i * 3 + 1] = oy / ol; HNO[i * 3 + 2] = oz / ol;
}
lap('per-vertex colour, roughness / metal and object-space normal sampled');
// bounds -> scale to metres, feet on y = 0
let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < nV; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], HP[i * 3 + c]); hi[c] = Math.max(hi[c], HP[i * 3 + c]); }
const S = HEIGHT / (hi[1] - lo[1]), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2; console.log(`  source ${(hi[1] - lo[1]).toFixed(3)} tall, ${(hi[0] - lo[0]).toFixed(3)} wide, ${(hi[2] - lo[2]).toFixed(3)} deep -> scale x${S.toFixed(3)} to ${HEIGHT} m`);
for (let i = 0; i < nV; i++) { HP[i * 3] = (HP[i * 3] - cx) * S; HP[i * 3 + 1] = (HP[i * 3 + 1] - lo[1]) * S; HP[i * 3 + 2] = (HP[i * 3 + 2] - cz) * S; }

// ------------------------------------------------------------------------------------------------ 2. weld + decimate
const remap = MeshoptSimplifier.generatePositionRemap(HP, 3); const W = new Uint32Array(HI.length); for (let i = 0; i < HI.length; i++) W[i] = remap[HI[i]];
// smooth shading normals of the welded high-poly vertices (average over the split copies) for facing tests and for the simplifier
const WN = new Float32Array(nV * 3); for (let i = 0; i < nV; i++) { const r = remap[i]; WN[r * 3] += HN[i * 3]; WN[r * 3 + 1] += HN[i * 3 + 1]; WN[r * 3 + 2] += HN[i * 3 + 2]; }
// (without the Permissive flag this generated mesh stalls at 300 k triangles; with it 24 k triangles stay within ~1 mm of the sculpt)
function decimate(indices, positions, normals, targetTris) {
  void normals; const [out, err] = MeshoptSimplifier.simplify(indices, positions, 3, targetTris * 3, 0.2, ['Prune', 'Permissive']); return { out, err };   // position-only: weighting the normals made thin fingers collapse by ~1.5 cm
}
const dec = decimate(W, HP, WN, TRIS); lap(`decimated to ${dec.out.length / 3} triangles (error ${dec.err.toFixed(4)})`);
// compact into a fresh vertex array
function compact(indices, positions) { const map = new Map(); const P = []; const I = new Uint32Array(indices.length); for (let i = 0; i < indices.length; i++) { const o = indices[i]; let n = map.get(o); if (n === undefined) { n = P.length / 3; map.set(o, n); P.push(positions[o * 3], positions[o * 3 + 1], positions[o * 3 + 2]); } I[i] = n; } return { P: Float32Array.from(P), I }; }
function smoothNormals(P, I) { const N = new Float32Array(P.length); for (let t = 0; t < I.length; t += 3) { const [a0, b0, c0] = [I[t], I[t + 1], I[t + 2]]; const ux = P[b0 * 3] - P[a0 * 3], uy = P[b0 * 3 + 1] - P[a0 * 3 + 1], uz = P[b0 * 3 + 2] - P[a0 * 3 + 2], vx = P[c0 * 3] - P[a0 * 3], vy = P[c0 * 3 + 1] - P[a0 * 3 + 1], vz = P[c0 * 3 + 2] - P[a0 * 3 + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const i of [a0, b0, c0]) { N[i * 3] += nx; N[i * 3 + 1] += ny; N[i * 3 + 2] += nz; } } for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; }
const lowC = compact(dec.out, HP); const LP = lowC.P, LI = lowC.I; const LN = smoothNormals(LP, LI);

// ------------------------------------------------------------------------------------------------ 3. UV unwrap (normal-clustered planar charts, shelf packed)
function unwrap(P, I, N, res) {
  const nt = I.length / 3, fn = new Float32Array(nt * 3), fa = new Float32Array(nt);
  for (let t = 0; t < nt; t++) { const a0 = I[t * 3], b0 = I[t * 3 + 1], c0 = I[t * 3 + 2]; const ux = P[b0 * 3] - P[a0 * 3], uy = P[b0 * 3 + 1] - P[a0 * 3 + 1], uz = P[b0 * 3 + 2] - P[a0 * 3 + 2], vx = P[c0 * 3] - P[a0 * 3], vy = P[c0 * 3 + 1] - P[a0 * 3 + 1], vz = P[c0 * 3 + 2] - P[a0 * 3 + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; fa[t] = l / 2; fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l; }
  const edge = new Map(), nb = new Int32Array(nt * 3).fill(-1); const nvTotal = P.length / 3;
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const i0 = I[t * 3 + e], i1 = I[t * 3 + (e + 1) % 3]; const key = Math.min(i0, i1) * nvTotal + Math.max(i0, i1); const o = edge.get(key); if (o === undefined) edge.set(key, t * 3 + e); else { nb[t * 3 + e] = (o / 3) | 0; nb[o] = t; edge.set(key, -1); } }
  const chart = new Int32Array(nt).fill(-1), charts = []; const order = [...Array(nt).keys()].sort((x, y) => fa[y] - fa[x]); const COS = 0.74, MAXA = 0.045;
  for (const seed of order) {
    if (chart[seed] >= 0) continue; const id = charts.length, tris = [seed]; chart[seed] = id; let mx = fn[seed * 3] * fa[seed], my = fn[seed * 3 + 1] * fa[seed], mz = fn[seed * 3 + 2] * fa[seed], area = fa[seed];
    for (let q = 0; q < tris.length; q++) { const t = tris[q]; for (let e = 0; e < 3; e++) { const o = nb[t * 3 + e]; if (o < 0 || chart[o] >= 0 || area + fa[o] > MAXA) continue; const l = Math.hypot(mx, my, mz) || 1; if ((fn[o * 3] * mx + fn[o * 3 + 1] * my + fn[o * 3 + 2] * mz) / l < COS) continue; chart[o] = id; tris.push(o); mx += fn[o * 3] * fa[o]; my += fn[o * 3 + 1] * fa[o]; mz += fn[o * 3 + 2] * fa[o]; area += fa[o]; } }
    const l = Math.hypot(mx, my, mz) || 1; charts.push({ tris, n: [mx / l, my / l, mz / l] });
  }
  // project every chart, align it with its principal axis
  for (const c of charts) {
    const [nx, ny, nz] = c.n; let ux, uy, uz; if (Math.abs(ny) < 0.9) { ux = nz; uy = 0; uz = -nx; } else { ux = 0; uy = -nz; uz = ny; } let l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const verts = new Map(); for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = I[t * 3 + k]; if (!verts.has(i)) verts.set(i, [P[i * 3] * ux + P[i * 3 + 1] * uy + P[i * 3 + 2] * uz, P[i * 3] * vx + P[i * 3 + 1] * vy + P[i * 3 + 2] * vz]); }
    let sx = 0, sy = 0, n = 0; for (const [, p] of verts) { sx += p[0]; sy += p[1]; n++; } sx /= n; sy /= n; let cxx = 0, cxy = 0, cyy = 0; for (const [, p] of verts) { const dx = p[0] - sx, dy = p[1] - sy; cxx += dx * dx; cxy += dx * dy; cyy += dy * dy; }
    const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy), ca = Math.cos(ang), sa = Math.sin(ang); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [, p] of verts) { const x = (p[0] - sx) * ca + (p[1] - sy) * sa, y = -(p[0] - sx) * sa + (p[1] - sy) * ca; p[0] = x; p[1] = y; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (const [, p] of verts) { p[0] -= x0; p[1] -= y0; } c.verts = verts; c.w = x1 - x0; c.h = y1 - y0;
  }
  // shelf packing: the largest texel density at which everything fits
  const PAD = 6; const pack = (d) => { const items = charts.map((c, i) => ({ i, w: Math.ceil(c.w * d) + 2 * PAD, h: Math.ceil(c.h * d) + 2 * PAD })).sort((p, q) => q.h - p.h); let x = 0, y = 0, shelf = 0; const pos = new Array(charts.length); for (const it of items) { if (it.w > res) return null; if (x + it.w > res) { x = 0; y += shelf; shelf = 0; } if (y + it.h > res) return null; pos[it.i] = [x, y]; x += it.w; shelf = Math.max(shelf, it.h); } return pos; };
  let loD = 10, hiD = 20000, best = null; for (let k = 0; k < 28; k++) { const mid = (loD + hiD) / 2; const r = pack(mid); if (r) { loD = mid; best = r; } else hiD = mid; } if (!best) throw new Error('UV packing failed even at 10 texels per metre: too many charts (' + charts.length + ')'); const density = loD;
  // new vertex array (a vertex is duplicated per chart)
  const NP = [], NN = [], NU = [], NI = new Uint32Array(I.length); const remapV = new Map();
  charts.forEach((c, ci) => { const [px, py] = best[ci]; for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = I[t * 3 + k], key = ci * 1e6 + i; let n = remapV.get(key); if (n === undefined) { n = NP.length / 3; remapV.set(key, n); const p = c.verts.get(i); NP.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); NN.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); NU.push((px + PAD + p[0] * density) / res, (py + PAD + p[1] * density) / res); } NI[t * 3 + k] = n; } });
  return { P: Float32Array.from(NP), N: Float32Array.from(NN), UV: Float32Array.from(NU), I: NI, charts: charts.length, density };
}
const UVM = unwrap(LP, LI, LN, RES); lap(`unwrapped: ${UVM.charts} charts, ${UVM.density.toFixed(0)} texels per metre (${(1000 / UVM.density).toFixed(2)} mm per texel), ${UVM.P.length / 3} vertices`);

// ------------------------------------------------------------------------------------------------ 4. bake
// spatial grid over the high-poly vertices
const CELL = 0.003; let bx0 = 1e9, by0 = 1e9, bz0 = 1e9, bx1 = -1e9, by1 = -1e9, bz1 = -1e9; for (let i = 0; i < nV; i++) { bx0 = Math.min(bx0, HP[i * 3]); bx1 = Math.max(bx1, HP[i * 3]); by0 = Math.min(by0, HP[i * 3 + 1]); by1 = Math.max(by1, HP[i * 3 + 1]); bz0 = Math.min(bz0, HP[i * 3 + 2]); bz1 = Math.max(bz1, HP[i * 3 + 2]); }
const MARGIN = 0.05, OX = bx0 - MARGIN, OY = by0 - MARGIN, OZ = bz0 - MARGIN, gx = Math.ceil((bx1 - bx0 + 2 * MARGIN) / CELL) + 1, gy = Math.ceil((by1 - by0 + 2 * MARGIN) / CELL) + 1, gz = Math.ceil((bz1 - bz0 + 2 * MARGIN) / CELL) + 1;   // grid cells cover the whole (T-pose) character
const cellOf = (x, y, z) => ((Math.floor((z - OZ) / CELL) * gy + Math.floor((y - OY) / CELL)) * gx + Math.floor((x - OX) / CELL));
const counts = new Uint32Array(gx * gy * gz + 1); const cellIdx = new Int32Array(nV); for (let i = 0; i < nV; i++) { if (remap[i] !== i) { cellIdx[i] = -1; continue; } const c = cellOf(HP[i * 3], HP[i * 3 + 1], HP[i * 3 + 2]); cellIdx[i] = c; counts[c + 1]++; }
for (let c = 0; c < counts.length - 1; c++) counts[c + 1] += counts[c]; const fill = counts.slice(); const items = new Uint32Array(counts[counts.length - 1]); for (let i = 0; i < nV; i++) if (cellIdx[i] >= 0) items[fill[cellIdx[i]]++] = i;
lap(`spatial grid of ${items.length} welded high-poly vertices`);
const OUT = { col: new Uint8Array(RES * RES * 3), mr: new Uint8Array(RES * RES * 3), nrm: new Uint8Array(RES * RES * 3), mask: new Uint8Array(RES * RES), cov: new Uint8Array(RES * RES) };
function nearest(px, py, pz, nx, ny, nz) {
  const cxi = Math.floor((px - OX) / CELL), cyi = Math.floor((py - OY) / CELL), czi = Math.floor((pz - OZ) / CELL);
  for (const [R, needDot] of [[2, 0.3], [4, 0.0], [8, -1]]) { let best = -1, bd = 1e9;
    for (let dz = -R; dz <= R; dz++) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const x = cxi + dx, y = cyi + dy, z = czi + dz; if (x < 0 || y < 0 || z < 0 || x >= gx || y >= gy || z >= gz) continue; const c = (z * gy + y) * gx + x; for (let k = counts[c]; k < counts[c + 1]; k++) { const i = items[k]; if (WN[i * 3] * nx + WN[i * 3 + 1] * ny + WN[i * 3 + 2] * nz < needDot * Math.hypot(WN[i * 3], WN[i * 3 + 1], WN[i * 3 + 2])) continue; const ddx = HP[i * 3] - px, ddy = HP[i * 3 + 1] - py, ddz = HP[i * 3 + 2] - pz, d = ddx * ddx + ddy * ddy + ddz * ddz; if (d < bd) { bd = d; best = i; } } }
    if (best >= 0) return best; }
  return -1;
}
// the colour / MR / normal of a welded vertex come from its split copies: average them (the copies sit on UV seams; colours can differ)
const copies = new Map(); { for (let i = 0; i < nV; i++) if (remap[i] !== i) { let l = copies.get(remap[i]); if (!l) copies.set(remap[i], l = []); l.push(i); } }
function sampleVertex(r, out) { let rr = HCOL[r * 3], gg = HCOL[r * 3 + 1], bb = HCOL[r * 3 + 2], m1 = HMR[r * 2], m2 = HMR[r * 2 + 1], nx = HNO[r * 3], ny = HNO[r * 3 + 1], nz = HNO[r * 3 + 2], n = 1; const l = copies.get(r); if (l) for (const c of l) { rr += HCOL[c * 3]; gg += HCOL[c * 3 + 1]; bb += HCOL[c * 3 + 2]; m1 += HMR[c * 2]; m2 += HMR[c * 2 + 1]; nx += HNO[c * 3]; ny += HNO[c * 3 + 1]; nz += HNO[c * 3 + 2]; n++; } out[0] = rr / n; out[1] = gg / n; out[2] = bb / n; out[3] = m1 / n; out[4] = m2 / n; const nl = Math.hypot(nx, ny, nz) || 1; out[5] = nx / nl; out[6] = ny / nl; out[7] = nz / nl; }
const { P: BP, N: BN, UV: BUV, I: BI } = UVM; const smp = new Float32Array(8); let baked = 0, missed = 0; const dists = [];
for (let t = 0; t < BI.length / 3; t++) {
  const i0 = BI[t * 3], i1 = BI[t * 3 + 1], i2 = BI[t * 3 + 2]; const u0 = BUV[i0 * 2] * RES, v0 = BUV[i0 * 2 + 1] * RES, u1 = BUV[i1 * 2] * RES, v1 = BUV[i1 * 2 + 1] * RES, u2 = BUV[i2 * 2] * RES, v2 = BUV[i2 * 2 + 1] * RES;
  const minx = Math.max(0, Math.floor(Math.min(u0, u1, u2) - 1)), maxx = Math.min(RES - 1, Math.ceil(Math.max(u0, u1, u2) + 1)), miny = Math.max(0, Math.floor(Math.min(v0, v1, v2) - 1)), maxy = Math.min(RES - 1, Math.ceil(Math.max(v0, v1, v2) + 1)); const den = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2); if (Math.abs(den) < 1e-9) continue;
  // tangent frame of this low-poly triangle from the NEW uvs (same convention as the decode above)
  const e1x = BP[i1 * 3] - BP[i0 * 3], e1y = BP[i1 * 3 + 1] - BP[i0 * 3 + 1], e1z = BP[i1 * 3 + 2] - BP[i0 * 3 + 2], e2x = BP[i2 * 3] - BP[i0 * 3], e2y = BP[i2 * 3 + 1] - BP[i0 * 3 + 1], e2z = BP[i2 * 3 + 2] - BP[i0 * 3 + 2]; const du1 = u1 - u0, dv1 = v1 - v0, du2 = u2 - u0, dv2 = v2 - v0, r = du1 * dv2 - du2 * dv1; if (Math.abs(r) < 1e-9) continue;
  let Tx = (e1x * dv2 - e2x * dv1) / r, Ty = (e1y * dv2 - e2y * dv1) / r, Tz = (e1z * dv2 - e2z * dv1) / r, Bx = -(e2x * du1 - e1x * du2) / r, By = -(e2y * du1 - e1y * du2) / r, Bz = -(e2z * du1 - e1z * du2) / r;
  for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
    const x = px + 0.5, y = py + 0.5, l0 = ((v1 - v2) * (x - u2) + (u2 - u1) * (y - v2)) / den, l1 = ((v2 - v0) * (x - u2) + (u0 - u2) * (y - v2)) / den, l2 = 1 - l0 - l1; const eps = -0.02; if (l0 < eps || l1 < eps || l2 < eps) continue; const o = py * RES + px; if (OUT.cov[o] === 1) continue;
    const PX = BP[i0 * 3] * l0 + BP[i1 * 3] * l1 + BP[i2 * 3] * l2, PY = BP[i0 * 3 + 1] * l0 + BP[i1 * 3 + 1] * l1 + BP[i2 * 3 + 1] * l2, PZ = BP[i0 * 3 + 2] * l0 + BP[i1 * 3 + 2] * l1 + BP[i2 * 3 + 2] * l2;
    let nx = BN[i0 * 3] * l0 + BN[i1 * 3] * l1 + BN[i2 * 3] * l2, ny = BN[i0 * 3 + 1] * l0 + BN[i1 * 3 + 1] * l1 + BN[i2 * 3 + 1] * l2, nz = BN[i0 * 3 + 2] * l0 + BN[i1 * 3 + 2] * l1 + BN[i2 * 3 + 2] * l2; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const h = nearest(PX, PY, PZ, nx, ny, nz); if (h < 0) { missed++; continue; } sampleVertex(h, smp); if ((baked & 15) === 0) dists.push(Math.hypot(HP[h * 3] - PX, HP[h * 3 + 1] - PY, HP[h * 3 + 2] - PZ));
    OUT.col[o * 3] = smp[0]; OUT.col[o * 3 + 1] = smp[1]; OUT.col[o * 3 + 2] = smp[2]; OUT.mr[o * 3] = 255; OUT.mr[o * 3 + 1] = smp[3]; OUT.mr[o * 3 + 2] = smp[4]; OUT.cov[o] = 1; baked++;
    // object-space normal -> tangent space of this triangle (orthonormalised against the interpolated normal)
    let tx = Tx - nx * (nx * Tx + ny * Ty + nz * Tz), ty = Ty - ny * (nx * Tx + ny * Ty + nz * Tz), tz = Tz - nz * (nx * Tx + ny * Ty + nz * Tz); const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let bx = Bx - nx * (nx * Bx + ny * By + nz * Bz), by = By - ny * (nx * Bx + ny * By + nz * Bz), bz = Bz - nz * (nx * Bx + ny * By + nz * Bz); const dd = tx * bx + ty * by + tz * bz; bx -= tx * dd; by -= ty * dd; bz -= tz * dd; const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
    const ox = smp[5], oy = smp[6], oz = smp[7]; let a1 = ox * tx + oy * ty + oz * tz, a2 = ox * bx + oy * by + oz * bz, a3 = ox * nx + oy * ny + oz * nz; const m = Math.hypot(a1, a2, a3) || 1; a1 /= m; a2 /= m; a3 /= m; OUT.nrm[o * 3] = Math.round((a1 * 0.5 + 0.5) * 255); OUT.nrm[o * 3 + 1] = Math.round((a2 * 0.5 + 0.5) * 255); OUT.nrm[o * 3 + 2] = Math.round((a3 * 0.5 + 0.5) * 255);
  }
}
dists.sort((x, y) => x - y); lap(`baked ${baked} texels (${missed} found no high-poly surface nearby); distance to the sculpt: median ${(dists[dists.length >> 1] * 1000).toFixed(1)} mm, 99th percentile ${(dists[Math.floor(dists.length * 0.99)] * 1000).toFixed(1)} mm, max ${(dists[dists.length - 1] * 1000).toFixed(1)} mm`);
// pad the charts: copy the nearest baked texel outward (the texture filter and mip levels read across the borders)
function dilate(passes) { for (let p = 0; p < passes; p++) { const cov2 = OUT.cov.slice(); for (let y = 0; y < RES; y++) for (let x = 0; x < RES; x++) { const o = y * RES + x; if (OUT.cov[o]) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= RES || yy >= RES) continue; const s = yy * RES + xx; if (!OUT.cov[s]) continue; for (const k of ['col', 'mr', 'nrm']) { OUT[k][o * 3] = OUT[k][s * 3]; OUT[k][o * 3 + 1] = OUT[k][s * 3 + 1]; OUT[k][o * 3 + 2] = OUT[k][s * 3 + 2]; } cov2[o] = 1; break; } } OUT.cov.set(cov2); } }
const covBefore = OUT.cov.slice(); dilate(8); for (let o = 0; o < RES * RES; o++) if (!OUT.cov[o]) { OUT.nrm[o * 3] = 128; OUT.nrm[o * 3 + 1] = 128; OUT.nrm[o * 3 + 2] = 255; OUT.mr[o * 3] = 255; OUT.mr[o * 3 + 1] = 200; OUT.col[o * 3] = 60; OUT.col[o * 3 + 1] = 50; OUT.col[o * 3 + 2] = 50; }
void covBefore; lap('padded');

// ------------------------------------------------------------------------------------------------ 5. write
mkdirSync(dirname(outBase), { recursive: true });
const jpg = (raw, q) => sharp(Buffer.from(raw), { raw: { width: RES, height: RES, channels: 3 } }).jpeg({ quality: q, chromaSubsampling: '4:4:4' }).toBuffer(), png = (raw) => sharp(Buffer.from(raw), { raw: { width: RES, height: RES, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
const texBase = await jpg(OUT.col, 92), texNormal = await png(OUT.nrm), texMR = await jpg(OUT.mr, 92);
const out = new Document(); const buf = out.createBuffer(); const material = out.createMaterial('huntress').setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(false);
material.setBaseColorTexture(out.createTexture('base').setImage(texBase).setMimeType('image/jpeg')).setNormalTexture(out.createTexture('normal').setImage(texNormal).setMimeType('image/png')).setMetallicRoughnessTexture(out.createTexture('mr').setImage(texMR).setMimeType('image/jpeg'));
const scene = out.createScene('character'); const root = out.createNode(opt('--name', 'huntress')); scene.addChild(root);
const addLod = (name, P, N, UV, I) => { const mk = (arr, type, tgt) => out.createAccessor().setType(type).setArray(arr).setBuffer(buf); const pa = mk(P, 'VEC3'), na = mk(N, 'VEC3'), ua = mk(UV, 'VEC2'); const ia = out.createAccessor().setType('SCALAR').setArray(I.length && Math.max(...I.slice(0, 1)) >= 0 && P.length / 3 < 65535 ? Uint16Array.from(I) : I).setBuffer(buf); const pr = out.createPrimitive().setAttribute('POSITION', pa).setAttribute('NORMAL', na).setAttribute('TEXCOORD_0', ua).setIndices(ia).setMaterial(material); const mesh = out.createMesh(name).addPrimitive(pr); root.addChild(out.createNode(name).setMesh(mesh)); };
addLod('LOD0', UVM.P, UVM.N, UVM.UV, UVM.I); console.log(`  LOD0: ${UVM.I.length / 3} triangles, ${UVM.P.length / 3} vertices`);
// LODs: simplify the unwrapped mesh keeping the UVs and normals (attribute-aware), then compact
for (let k = 0; k < LODS.length; k++) {
  const attrs = new Float32Array((UVM.P.length / 3) * 5); for (let i = 0; i < UVM.P.length / 3; i++) { attrs[i * 5] = UVM.UV[i * 2]; attrs[i * 5 + 1] = UVM.UV[i * 2 + 1]; attrs[i * 5 + 2] = UVM.N[i * 3] * 0.5; attrs[i * 5 + 3] = UVM.N[i * 3 + 1] * 0.5; attrs[i * 5 + 4] = UVM.N[i * 3 + 2] * 0.5; }
  const [li, err] = MeshoptSimplifier.simplifyWithAttributes(UVM.I, UVM.P, 3, attrs, 5, [8, 8, 0.5, 0.5, 0.5], null, LODS[k] * 3, 0.25, ['Prune', 'Permissive']); const map = new Map(); const P2 = [], N2 = [], U2 = []; const I2 = new Uint32Array(li.length);
  for (let i = 0; i < li.length; i++) { const o = li[i]; let n = map.get(o); if (n === undefined) { n = P2.length / 3; map.set(o, n); P2.push(UVM.P[o * 3], UVM.P[o * 3 + 1], UVM.P[o * 3 + 2]); N2.push(UVM.N[o * 3], UVM.N[o * 3 + 1], UVM.N[o * 3 + 2]); U2.push(UVM.UV[o * 2], UVM.UV[o * 2 + 1]); } I2[i] = n; }
  addLod(`LOD${k + 1}`, Float32Array.from(P2), Float32Array.from(N2), Float32Array.from(U2), I2); console.log(`  LOD${k + 1}: ${li.length / 3} triangles (error ${err.toFixed(4)})`);
}
await new NodeIO().write(`${outBase}.glb`, out); lap(`wrote ${outBase}.glb`);
// classification mask (skin / dress / hair / other) for the character material, from the baked colour
{ const m = Buffer.alloc(RES * RES * 4); for (let o = 0; o < RES * RES; o++) { const r = OUT.col[o * 3] / 255, g = OUT.col[o * 3 + 1] / 255, b = OUT.col[o * 3 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx, s = mx ? (mx - mn) / mx : 0; let h = 0; if (mx !== mn) { if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; } h *= 60;
    const skin = (h < 40 || h > 340) && s > 0.12 && s < 0.6 && v > 0.45 ? 1 : 0, dress = (h > 330 || h < 15) && s >= 0.45 && v < 0.55 ? 1 : 0, hair = v < 0.30 && s < 0.55 && !dress ? 1 : 0; m[o * 4] = skin * 255; m[o * 4 + 1] = dress * 255; m[o * 4 + 2] = hair * 255; m[o * 4 + 3] = OUT.cov[o] ? 255 : 0; }
  await sharp(m, { raw: { width: RES, height: RES, channels: 4 } }).png().toFile(`${outBase}_masks.png`); }
await sharp(Buffer.from(OUT.col), { raw: { width: RES, height: RES, channels: 3 } }).resize(1024, 1024).png().toFile(`${outBase}_preview_colour.png`);
lap('done');
