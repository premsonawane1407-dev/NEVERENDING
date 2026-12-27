/**
 * Build the Hollow's game file: public/assets/characters/hollow.glb (the brief: docs/PREPRODUCTION/HOLLOW_CONCEPT.md; how: docs/CHARACTER_REALISM/HOLLOW_MODEL.md).
 *   node tools/characters/hollow.mjs [--no-bake] [--lod0 42000]
 * The body comes from tools/characters/hollow-mesh.mjs (MakeHuman's CC0 base mesh, reshaped by code); this file adds the rest the game expects of a
 * character (as the Huntress's files): LOD0 / LOD1 / LOD2 meshes sharing one skin of the game's bone names (world-aligned joints, facing +z),
 * smooth normals welded across uv seams, and one material whose base colour, normal and roughness maps are baked by tools/characters/hollow-skin.mjs.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './humanoid.mjs';
import { buildHollowMesh, HOLLOW } from './hollow-mesh.mjs';
import { bakeSkin } from './hollow-skin.mjs';

const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const OUT = resolve(root, 'public/assets/characters/hollow.glb');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const t0 = Date.now(), lap = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s] ${s}`);

const m = await buildHollowMesh({ subdivide: +opt('--sub', 1) }); lap(`body: ${m.pos.length / 3} vertices, ${m.quads.length / 4} quads`);

// ---- triangles (each quad split along its shorter diagonal)
const P = m.pos, NV = P.length / 3, Q = m.quads, I = new Uint32Array(Q.length / 4 * 6);
const d2 = (i, j) => (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
for (let q = 0, o = 0; q < Q.length; q += 4) { const [x, y, z, w] = [Q[q], Q[q + 1], Q[q + 2], Q[q + 3]]; if (d2(x, z) <= d2(y, w)) I.set([x, y, z, x, z, w], o); else I.set([x, y, w, y, z, w], o); o += 6; }
// ---- smooth normals, welded by position so the uv seams do not show
const N = new Float32Array(NV * 3), wkey = new Map(), wid = new Int32Array(NV);
for (let i = 0; i < NV; i++) { const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`; let w = wkey.get(k); if (w === undefined) { w = wkey.size; wkey.set(k, w); } wid[i] = w; }
const WN = new Float64Array(wkey.size * 3);
for (let t = 0; t < I.length; t += 3) { const [i, j, k] = [I[t], I[t + 1], I[t + 2]]; const e1 = [P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2]], e2 = [P[k * 3] - P[i * 3], P[k * 3 + 1] - P[i * 3 + 1], P[k * 3 + 2] - P[i * 3 + 2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; for (const v of [i, j, k]) for (let c = 0; c < 3; c++) WN[wid[v] * 3 + c] += n[c]; }
for (let i = 0; i < NV; i++) { const w = wid[i]; const l = Math.hypot(WN[w * 3], WN[w * 3 + 1], WN[w * 3 + 2]) || 1; for (let c = 0; c < 3; c++) N[i * 3 + c] = WN[w * 3 + c] / l; }
lap(`${I.length / 3} triangles`);
// ---- curvature, per vertex at two scales (welded across the uv seams): what a texture artist's cavity and curvature maps give, so the bake can
//      darken what folds in (armpits, under the ribs, between the tendons) and catch light on what stands out (bone under skin)
const NW = wkey.size, nb = Array.from({ length: NW }, () => new Set()), WP = new Float64Array(NW * 3);
for (let i = 0; i < NV; i++) for (let c = 0; c < 3; c++) WP[wid[i] * 3 + c] = P[i * 3 + c];
for (let t = 0; t < I.length; t += 3) { const a = wid[I[t]], b = wid[I[t + 1]], c = wid[I[t + 2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
const WNn = new Float64Array(NW * 3); for (let w = 0; w < NW; w++) { const l = Math.hypot(WN[w * 3], WN[w * 3 + 1], WN[w * 3 + 2]) || 1; for (let c = 0; c < 3; c++) WNn[w * 3 + c] = WN[w * 3 + c] / l; }
let curv = new Float64Array(NW);
for (let w = 0; w < NW; w++) { let sx = 0, sy = 0, sz = 0, e = 0; for (const j of nb[w]) { sx += WP[j * 3]; sy += WP[j * 3 + 1]; sz += WP[j * 3 + 2]; e += Math.hypot(WP[j * 3] - WP[w * 3], WP[j * 3 + 1] - WP[w * 3 + 1], WP[j * 3 + 2] - WP[w * 3 + 2]); }
  const k = nb[w].size || 1; const lx = sx / k - WP[w * 3], ly = sy / k - WP[w * 3 + 1], lz = sz / k - WP[w * 3 + 2]; e /= k;
  curv[w] = e > 0 ? (lx * WNn[w * 3] + ly * WNn[w * 3 + 1] + lz * WNn[w * 3 + 2]) / (e * e) : 0; }   // > 0: folds in (1/m)
const blur = (src, n) => { let a = Float64Array.from(src); for (let it = 0; it < n; it++) { const b = new Float64Array(NW); for (let w = 0; w < NW; w++) { let s = a[w] * 2, k = 2; for (const j of nb[w]) { s += a[j]; k++; } b[w] = s / k; } a = b; } return a; };
const cFine = blur(curv, 2), cBroad = blur(curv, 24);
const curvature = { fine: new Float32Array(NV), broad: new Float32Array(NV) }; for (let i = 0; i < NV; i++) { curvature.fine[i] = cFine[wid[i]]; curvature.broad[i] = cBroad[wid[i]]; }
{ const q = (a) => { const s = Array.from(a).sort((x, y) => x - y); return [0.02, 0.1, 0.5, 0.9, 0.98].map((f) => s[Math.floor(f * (s.length - 1))].toFixed(1)).join(' '); }; lap(`curvature fine ${q(cFine)} | broad ${q(cBroad)}`); }

// ---- the skin textures (base colour, normal, roughness), baked from the full-resolution body
const tex = a.includes('--no-bake') ? null : await bakeSkin({ pos: P, nrm: N, uv: m.uv, index: I, masks: m.masks, at: m.at, bones: m.bones, size: +opt('--tex', 2048), cavityY: m.cavityY, curvature });
if (tex) lap('skin baked');

// ---- the document
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = new (await import('@gltf-transform/core')).Document(); const buf = doc.createBuffer();
doc.getRoot().getAsset().extras = { title: 'The Hollow', author: 'THE NEVERENDING (built by tools/characters/hollow.mjs from the MakeHuman base mesh)', license: 'CC0-1.0 (MakeHuman base mesh, targets and weights: CC0)', source: 'https://github.com/makehumancommunity/makehuman', changes: 'reshaped to the Hollow concept by code, face removed, chest cavity, re-skeletoned, textures baked procedurally', concept: HOLLOW };
const scene = doc.createScene('Scene'), top = doc.createNode('hollow'); scene.addChild(top);
const joints = m.bones.map(([name], i) => doc.createNode(name).setTranslation(m.at[i]));
m.bones.forEach(([, parent], i) => { if (!parent) { top.addChild(joints[i]); return; } const pi = m.bones.findIndex(([n]) => n === parent); joints[pi].addChild(joints[i]); });
m.bones.forEach(([, parent], i) => { if (!parent) return; const pi = m.bones.findIndex(([n]) => n === parent); const t = m.at[i], p = m.at[pi]; joints[i].setTranslation([t[0] - p[0], t[1] - p[1], t[2] - p[2]]); });
const ibm = new Float32Array(m.bones.length * 16); m.at.forEach((t, i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -t[0], -t[1], -t[2], 1], i * 16));
const skin = doc.createSkin('hollow').setSkeleton(joints[0]).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf)); for (const j of joints) skin.addJoint(j);

const mat = doc.createMaterial('hollow').setRoughnessFactor(1).setMetallicFactor(0).setBaseColorFactor(tex ? [1, 1, 1, 1] : [0.5, 0.49, 0.47, 1]);
if (tex) {
  const T = (name, img, mime) => doc.createTexture(name).setImage(img).setMimeType(mime);
  mat.setBaseColorTexture(T('base', tex.base, 'image/jpeg')).setNormalTexture(T('normal', tex.normal, 'image/png')).setMetallicRoughnessTexture(T('mr', tex.mr, 'image/jpeg'));
}
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
const prim = () => doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', I.slice())).setAttribute('POSITION', acc('VEC3', P.slice())).setAttribute('NORMAL', acc('VEC3', N.slice()))
  .setAttribute('TEXCOORD_0', acc('VEC2', m.uv.slice())).setAttribute('JOINTS_0', acc('VEC4', m.joints.slice())).setAttribute('WEIGHTS_0', acc('VEC4', m.weights.slice()));
const tris0 = +opt('--lod0', 44000), targets = [tris0, 7000, 1700];
for (let l = 0; l < 3; l++) {
  const p = prim(); const mesh = doc.createMesh(`LOD${l}`).addPrimitive(p); const node = doc.createNode(`LOD${l}`).setMesh(mesh).setSkin(skin); top.addChild(node);
  const ratio = targets[l] / (I.length / 3); if (ratio < 1) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error: l === 0 ? 0.0006 : l === 1 ? 0.004 : 0.02 });
  lap(`LOD${l}: ${p.getIndices().getCount() / 3} triangles`);
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
mkdirSync(resolve(root, 'public/assets/characters'), { recursive: true });
writeFileSync(OUT, await io.writeBinary(doc)); lap(`wrote ${OUT}`);
writeFileSync(resolve(root, 'captures/char/hollow.sources.json'), JSON.stringify(m.files, null, 1));
