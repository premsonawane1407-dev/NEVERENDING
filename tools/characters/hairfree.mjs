/**
 * Free the hair that rests on her body from the body's skin, in a rigged Huntress GLB (a post-pass on the output of rig.mjs; build.mjs runs it).
 *   node tools/characters/hairfree.mjs <in.glb> <out.glb> [--fit tools/characters/rigs/<state>.fit.json] [--report]
 *
 * Why: the generated model is one closed surface, so the locks that hang over her chest are fused to the chest and the dress. rig.mjs gives the hair to the head and the
 * hair chains, then diffuses every weight over the surface; the hair-chain and head weights leak across the seam into the chest and the dress, so when she turns her head the
 * skin under the locks is dragged along and stretches.
 *
 * What real hair does (and how game rigs copy it): the root is fixed to the scalp, the length lies on the chest and is held there by friction, so a head turn swings the upper
 * part and the strands bend and slide over the chest; the skin under them never moves. Game rigs do the same with weights: hair that rests on the body is weighted to the
 * body bone it rests on (spine / clavicle), free hair to the head and its dynamic chain, and the body skin never carries a hair or head weight below the neck.
 *
 * Rules (per welded vertex, so UV seams never open and the LODs keep identical weights):
 *  1. body skin and cloth: no hair-chain weight anywhere, and the head's weight tapers out from the throat to the collarbones (10 cm below the neck joint); what is left is renormalised (a vertex left with nothing takes its neighbours');
 *  2. hair that touches her trunk (spine, neck, collarbones; not an arm, a hand or the saw) below the jaw is pinned to it (it takes the cleaned weights of the body vertex under it, and that vertex's soft-tissue region);
 *     hair at the jaw and above stays as rigged (head + spring chains); between the two a harmonic blend over the hair surface, so the strands bend smoothly.
 * The hair and the skin under it therefore move as one at the seam, and nothing stretches when the head turns.
 */
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const [inPath, outPath] = a; if (!inPath || !outPath || inPath.startsWith('--')) { console.error('usage: hairfree.mjs in.glb out.glb [--fit file.json] [--report]'); process.exit(1); }
const fit = opt('--fit', null) ? JSON.parse(readFileSync(opt('--fit'), 'utf8')) : {};
const doc = await new NodeIO().read(inPath); const R = doc.getRoot(); const skin = R.listSkins()[0];
const joints = skin.listJoints(), names = joints.map((j) => j.getName()), NB = names.length, bi = new Map(names.map((n, i) => [n, i]));
const ibm = skin.getInverseBindMatrices().getArray(); const bindPos = names.map((_, i) => [-ibm[i * 16 + 12], -ibm[i * 16 + 13], -ibm[i * 16 + 14]]);
const P0 = (n) => bindPos[bi.get(n)]; const neckY = P0('Neck')[1], headP = P0('Head');
const isChain = names.map((n) => /^Hair(Lock|Pony)/.test(n)), iHead = bi.get('Head');
const lodNodes = R.listNodes().filter((n) => /^LOD\d$/.test(n.getName())).sort((p, q) => p.getName().localeCompare(q.getName()));
const prim = (n) => n.getMesh().listPrimitives()[0]; const lod0 = prim(lodNodes[0]);
const P = lod0.getAttribute('POSITION').getArray(), UV = lod0.getAttribute('TEXCOORD_0').getArray(), I = lod0.getIndices().getArray(), nv = P.length / 3;
const J0 = lod0.getAttribute('JOINTS_0').getArray(), W0 = lod0.getAttribute('WEIGHTS_0').getArray(), G0 = lod0.getAttribute('_JIGGLE').getArray();

// ---- weld by position (as rig.mjs)
const Q = 5000, key = (x, y, z) => `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;
const wid = new Int32Array(nv), wmap = new Map(), wpos = [], wsrc = []; for (let i = 0; i < nv; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let w = wmap.get(k); if (w === undefined) { w = wpos.length / 3; wmap.set(k, w); wpos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); wsrc.push(i); } wid[i] = w; }
const W = wpos.length / 3, X = Float32Array.from(wpos);
const nbr = Array.from({ length: W }, () => new Set()); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const p = wid[I[t + e]], q = wid[I[t + (e + 1) % 3]]; if (p !== q) { nbr[p].add(q); nbr[q].add(p); } }
const adj = nbr.map((s) => Int32Array.from(s));
// dense weights per welded vertex, from the rigged file
const Wt = new Float32Array(W * NB); for (let w = 0; w < W; w++) { const i = wsrc[w]; for (let k = 0; k < 4; k++) Wt[w * NB + J0[i * 4 + k]] += W0[i * 4 + k]; }
const JG = new Float32Array(W * 2); for (let w = 0; w < W; w++) { JG[w * 2] = G0[wsrc[w] * 2]; JG[w * 2 + 1] = G0[wsrc[w] * 2 + 1]; }

// ---- hair class: the same colour rule rig.mjs used (from the baked base colour, per model `hairRule`), cleaned by the same majority vote
const tex = R.listTextures().find((t) => t.getName() === 'base'); const { data: img, info } = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true });
const hr = fit.hairRule ?? { hMin: 8, hMax: 48, vMax: 0.42, sMin: 0.2, dressMinV: 0 };
const cls = new Float32Array(W * 3);
for (let w = 0; w < W; w++) { const i = wsrc[w], px = Math.min(info.width - 1, Math.floor(UV[i * 2] * info.width)), py = Math.min(info.height - 1, Math.floor(UV[i * 2 + 1] * info.height)), o = (py * info.width + px) * info.channels;
  const r = img[o] / 255, g = img[o + 1] / 255, b = img[o + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0; let h = 0; if (mx !== mn) { if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; } h *= 60;
  const dress = (h >= 325 || h < 8 || hr.hMin < 0) && mx < 0.5 && s > 0.35 && mx >= hr.dressMinV, hair = !dress && (hr.hMin < 0 || (h >= hr.hMin && h <= hr.hMax)) && mx < hr.vMax && s > hr.sMin && X[w * 3 + 1] > 1.05; cls[w * 3 + (dress ? 0 : hair ? 1 : 2)] = 1; }
for (let it = 0; it < 8; it++) { const nxt = new Float32Array(cls.length); for (let w = 0; w < W; w++) for (let c = 0; c < 3; c++) { let s = cls[w * 3 + c] * 2; for (const n of adj[w]) s += cls[n * 3 + c]; nxt[w * 3 + c] = s / (2 + adj[w].length); } cls.set(nxt); }
// hair = the colour says hair AND the rig treated it as hair (it carries head or chain weight); the second test keeps dark dress folds and blood out
const hairW = (w) => { let s = Wt[w * NB + iHead]; for (let b = 0; b < NB; b++) if (isChain[b]) s += Wt[w * NB + b]; return s; };
const hairW0 = Float32Array.from({ length: W }, (_, w) => hairW(w));
const hair = new Uint8Array(W); let nHair = 0; for (let w = 0; w < W; w++) if (cls[w * 3 + 1] > cls[w * 3] && cls[w * 3 + 1] > cls[w * 3 + 2] && X[w * 3 + 1] > 1.05 && hairW(w) > 0.5) { hair[w] = 1; nHair++; }

// ---- 1. body skin and cloth: no hair-chain weight, no head weight below the neck
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
let nClean = 0; const empty = [];
for (let w = 0; w < W; w++) { if (hair[w]) continue; const o = w * NB; let removed = 0;
  for (let b = 0; b < NB; b++) if (Wt[o + b] > 0 && isChain[b]) { removed += Wt[o + b]; Wt[o + b] = 0; }
  const keepHead = smooth(neckY - 0.1, neckY - 0.04, X[w * 3 + 1]); if (keepHead < 1 && Wt[o + iHead] > 0) { removed += Wt[o + iHead] * (1 - keepHead); Wt[o + iHead] *= keepHead; }   // a taper, not a cut: the chin and the throat keep theirs
  if (removed > 0.001) nClean++; let s = 0; for (let b = 0; b < NB; b++) s += Wt[o + b]; if (s < 1e-4) empty.push(w); else for (let b = 0; b < NB; b++) Wt[o + b] /= s; }
for (let pass = 0; empty.length && pass < 50; pass++) { for (let k = empty.length - 1; k >= 0; k--) { const w = empty[k], o = w * NB; let c = 0; for (const n of adj[w]) { if (hair[n]) continue; let s = 0; for (let b = 0; b < NB; b++) s += Wt[n * NB + b]; if (s < 0.5) continue; for (let b = 0; b < NB; b++) Wt[o + b] += Wt[n * NB + b]; c++; } if (c) { for (let b = 0; b < NB; b++) Wt[o + b] /= c; empty.splice(k, 1); } } }

// ---- 2. hair resting on the body: find the body vertex under each hair vertex (grid of body vertices below the neck)
const cell = 0.02, grid = new Map(), gk = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
// only the trunk can hold hair: skin that mostly follows the spine, neck, head or collarbones (hair lying on an arm, a hand or the saw must not be pulled when they move)
const trunk = names.map((n) => /^(Spine\d?|Neck|Head|Hips|(Left|Right)Shoulder)$/.test(n)); const onTrunk = (w) => { let s = 0; for (let b = 0; b < NB; b++) if (trunk[b]) s += Wt[w * NB + b]; return s > 0.9; };
for (let w = 0; w < W; w++) if (!hair[w] && X[w * 3 + 1] < neckY + 0.1 && onTrunk(w)) { const k = gk(X[w * 3], X[w * 3 + 1], X[w * 3 + 2]); (grid.get(k) ?? grid.set(k, []).get(k)).push(w); }
const nearestBody = (w, rmax) => { const x = X[w * 3], y = X[w * 3 + 1], z = X[w * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell), rr = Math.ceil(rmax / cell); let best = -1, bd = rmax * rmax;
  for (let i = -rr; i <= rr; i++) for (let j = -rr; j <= rr; j++) for (let k = -rr; k <= rr; k++) for (const q of grid.get(`${cx + i},${cy + j},${cz + k}`) ?? []) { const d = (X[q * 3] - x) ** 2 + (X[q * 3 + 1] - y) ** 2 + (X[q * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = q; } } return best; };
const HEAD_PIN = +opt('--head-pin', 0.03);   // hair above neck + HEAD_PIN (the jaw) rides the head as rigged; below it, hair that touches the body is pinned to the skin it touches
const under = new Int32Array(W).fill(-1), fixed = new Int8Array(W).fill(-1), h = new Float32Array(W).fill(1);   // fixed: 0 pinned to the body, 1 pinned to the head
let nContact = 0;
for (let w = 0; w < W; w++) { if (!hair[w]) continue; const y = X[w * 3 + 1]; under[w] = nearestBody(w, 0.12);
  if (y > neckY + HEAD_PIN) { fixed[w] = 1; continue; }
  const touch = adj[w].find((n) => !hair[n] && onTrunk(n)) ?? nearestBody(w, 0.012); if (touch !== undefined && touch >= 0) { under[w] = touch; fixed[w] = 0; h[w] = 0; nContact++; } }
// harmonic blend over the hair surface between the two pinned sets (only hair that is connected to a contact changes)
const reach = new Uint8Array(W); { const st = []; for (let w = 0; w < W; w++) if (fixed[w] === 0) { reach[w] = 1; st.push(w); } while (st.length) { const w = st.pop(); for (const n of adj[w]) if (hair[n] && !reach[n] && fixed[n] !== 1) { reach[n] = 1; st.push(n); } } }
for (let w = 0; w < W; w++) if (reach[w] && fixed[w] < 0) h[w] = 0.5;
for (let it = 0; it < 3000; it++) { let delta = 0; for (let w = 0; w < W; w++) { if (!reach[w] || fixed[w] >= 0) continue; let s = 0, c = 0; for (const n of adj[w]) if (hair[n]) { s += h[n]; c++; } if (!c) continue; const v = s / c; delta = Math.max(delta, Math.abs(v - h[w])); h[w] = v; } if (delta < 1e-5) break; }
let nBlend = 0;
for (let w = 0; w < W; w++) { if (!hair[w] || h[w] > 0.999) continue; const u = under[w]; if (u < 0) { h[w] = 1; continue; } nBlend++; const o = w * NB, ou = u * NB, k = h[w];
  for (let b = 0; b < NB; b++) Wt[o + b] = k * Wt[o + b] + (1 - k) * Wt[ou + b];
  if (JG[u * 2 + 1] > 0) { JG[w * 2] = JG[u * 2]; JG[w * 2 + 1] = (1 - k) * JG[u * 2 + 1]; } }

// ---- best four, normalised (as rig.mjs)
const JI = new Uint8Array(W * 4), WT = new Float32Array(W * 4);
for (let w = 0; w < W; w++) { const o = w * NB; const idx = Array.from({ length: NB }, (_, b) => b).sort((p, q) => Wt[o + q] - Wt[o + p]).slice(0, 4); let s = 0; for (const b of idx) s += Wt[o + b];
  for (let k = 0; k < 4; k++) { const wv = s > 0 ? Wt[o + idx[k]] / s : (k === 0 ? 1 : 0); JI[w * 4 + k] = wv > 0.012 ? idx[k] : 0; WT[w * 4 + k] = wv > 0.012 ? wv : 0; }
  let s2 = 0; for (let k = 0; k < 4; k++) s2 += WT[w * 4 + k]; if (s2 <= 0) { WT[w * 4] = 1; JI[w * 4] = 0; s2 = 1; } for (let k = 0; k < 4; k++) WT[w * 4 + k] /= s2; }

// ---- measure: turn the head (yaw 33 deg on Head, 22 on Neck, as a hard look over the shoulder) and compare edge lengths, before and after
function stretch(JIa, WTa) {
  const local = names.map((n, i) => { const j = joints[i]; return { t: new Vector3(...j.getTranslation()), parent: -1 }; });
  joints.forEach((j, i) => { for (const c of j.listChildren()) if (bi.has(c.getName())) local[bi.get(c.getName())].parent = i; });
  const world = names.map(() => new Matrix4()), done = new Uint8Array(NB); const rot = { Head: 33, Neck: 22 };
  const solve = (i) => { if (done[i]) return world[i]; const L = new Matrix4().compose(local[i].t, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ((rot[names[i]] ?? 0) * Math.PI) / 180), new Vector3(1, 1, 1)); world[i] = local[i].parent >= 0 ? solve(local[i].parent).clone().multiply(L) : L; done[i] = 1; return world[i]; };
  const M = names.map((_, i) => solve(i).clone().multiply(new Matrix4().fromArray(ibm, i * 16)));
  const S = new Float32Array(W * 3), v = new Vector3(), acc = new Vector3();
  for (let w = 0; w < W; w++) { acc.set(0, 0, 0); for (let k = 0; k < 4; k++) { const wt = WTa[w * 4 + k]; if (!wt) continue; v.set(X[w * 3], X[w * 3 + 1], X[w * 3 + 2]).applyMatrix4(M[JIa[w * 4 + k]]); acc.addScaledVector(v, wt); } S[w * 3] = acc.x; S[w * 3 + 1] = acc.y; S[w * 3 + 2] = acc.z; }
  const body = [], throat = [], hairE = [], seam = []; for (let w = 0; w < W; w++) for (const n of adj[w]) { if (n < w) continue; const l0 = Math.hypot(X[w * 3] - X[n * 3], X[w * 3 + 1] - X[n * 3 + 1], X[w * 3 + 2] - X[n * 3 + 2]); if (l0 < 1e-5) continue;
    const l1 = Math.hypot(S[w * 3] - S[n * 3], S[w * 3 + 1] - S[n * 3 + 1], S[w * 3 + 2] - S[n * 3 + 2]), r = Math.abs(l1 / l0 - 1), y = Math.min(X[w * 3 + 1], X[n * 3 + 1]);
    if (!hair[w] && !hair[n] && y < neckY - 0.1) { body.push(r); if (a.includes('--where') && r > 0.1 && JIa === JI) console.log('   stretched', r.toFixed(2), [w, n].map((q) => X.slice(q * 3, q * 3 + 3).map((t) => t.toFixed(3)).join(',') + ' c' + Array.from(cls.slice(q * 3, q * 3 + 3)).map((t) => t.toFixed(1)).join('/') + ' hw' + hairW0[q].toFixed(2) + ' nb' + adj[q].filter((m) => hair[m]).length).join(' | ')); } else if (!hair[w] && !hair[n] && y < neckY) throat.push(r); else if (hair[w] && hair[n]) hairE.push(r); else if (hair[w] !== hair[n] && y < neckY) seam.push(r); }
  const q = (arr, p) => { const s = [...arr].sort((x, y2) => x - y2); return s.length ? s[Math.floor((s.length - 1) * p)] : 0; };
  return { seam99: q(seam, 0.99), throat99: q(throat, 0.99), throatMax: q(throat, 1), bodyMax: q(body, 1), body999: q(body, 0.999), bodyOver10: body.filter((r) => r > 0.1).length, hair99: q(hairE, 0.99), hairMax: q(hairE, 1) };
}
const JIo = new Uint8Array(W * 4), WTo = new Float32Array(W * 4); for (let w = 0; w < W; w++) for (let k = 0; k < 4; k++) { JIo[w * 4 + k] = J0[wsrc[w] * 4 + k]; WTo[w * 4 + k] = W0[wsrc[w] * 4 + k]; }
const before = stretch(JIo, WTo), after = stretch(JI, WT); const pct = (x) => `${(x * 100).toFixed(1)} %`;
console.log(`${inPath}: ${W} welded vertices, ${nHair} hair; body vertices cleaned of hair/head weight: ${nClean}; hair touching the body: ${nContact}; hair blended toward the body: ${nBlend}`);
console.log(`  head turned 55 deg: chest/dress edges stretched >10 %: ${before.bodyOver10} -> ${after.bodyOver10}; worst body edge ${pct(before.bodyMax)} -> ${pct(after.bodyMax)} (99.9th pct ${pct(before.body999)} -> ${pct(after.body999)}); hair edges 99th pct ${pct(before.hair99)} -> ${pct(after.hair99)}; hair-to-body seam below the neck 99th pct ${pct(before.seam99)} -> ${pct(after.seam99)}; throat (neck joint to 10 cm below) 99th pct ${pct(before.throat99)} -> ${pct(after.throat99)}, worst ${pct(before.throatMax)} -> ${pct(after.throatMax)}`);
if (a.includes('--dry')) process.exit(0);

// ---- write per-LOD JOINTS_0 / WEIGHTS_0 / _JIGGLE (LOD1/2 vertices are a subset of LOD0's positions)
const buf = R.listBuffers()[0];
for (const ln of lodNodes) { const pr = prim(ln), PP = pr.getAttribute('POSITION').getArray(), n = PP.length / 3, ji = new Uint8Array(n * 4), wt = new Float32Array(n * 4), jg = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { let w = wmap.get(key(PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2])); if (w === undefined) { let bd = 1e9; w = 0; for (let q = 0; q < W; q++) { const d = (X[q * 3] - PP[i * 3]) ** 2 + (X[q * 3 + 1] - PP[i * 3 + 1]) ** 2 + (X[q * 3 + 2] - PP[i * 3 + 2]) ** 2; if (d < bd) { bd = d; w = q; } } }
    for (let k = 0; k < 4; k++) { ji[i * 4 + k] = JI[w * 4 + k]; wt[i * 4 + k] = WT[w * 4 + k]; } jg[i * 2] = JG[w * 2]; jg[i * 2 + 1] = JG[w * 2 + 1]; }
  const old = [pr.getAttribute('JOINTS_0'), pr.getAttribute('WEIGHTS_0'), pr.getAttribute('_JIGGLE')];
  pr.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(ji).setBuffer(buf)); pr.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(wt).setBuffer(buf)); pr.setAttribute('_JIGGLE', doc.createAccessor().setType('VEC2').setArray(jg).setBuffer(buf));
  for (const acc of old) if (acc && acc.listParents().length <= 1) acc.dispose(); }
await new NodeIO().write(outPath, doc); console.log(`  wrote ${outPath}`);
