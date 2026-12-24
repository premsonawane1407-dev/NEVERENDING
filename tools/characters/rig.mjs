/**
 * Rig a baked character: skeleton (tools/characters/joints.mjs) + automatic skin weights, written into the GLB (all LODs share one skin).
 *   node tools/characters/rig.mjs <baked.glb> <out.glb> [--fit file.json] [--report]
 * Weights: every vertex is first claimed by the bone with the lowest (distance to the bone / bone radius), under side rules (a left arm cannot claim the right side);
 * hair and skirt then get their own rules (hair rides spring chains, the skirt follows the pelvis and half-follows the thighs); then the weights are diffused over the
 * mesh surface, longer near the big joints (shoulder, hip, neck, waist) and barely at all across fingers, and cut to the best four bones per vertex.
 * Everything is computed once per welded vertex, so UV seams never open and the LODs (whose vertices are a subset of LOD0's) get identical weights.
 */
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { buildJoints, CALM_FIT, jiggleRegions } from './joints.mjs';
import { shoulderDx } from './anatomy.mjs';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const [inPath, outPath] = a; if (!inPath || !outPath) { console.error('usage: rig.mjs in.glb out.glb [--fit file.json]'); process.exit(1); }
const t0 = Date.now(); const lap = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s] ${s}`);
const fit = opt('--fit', null) ? { ...CALM_FIT, ...JSON.parse(readFileSync(opt('--fit'), 'utf8')) } : CALM_FIT;
const doc = await new NodeIO().read(inPath); const root = doc.getRoot();
if (opt('--shoulder', null) != null) fit.shoulderNarrow = +opt('--shoulder');
const lodNodes = root.listNodes().filter((n) => /^LOD\d$/.test(n.getName())).sort((p, q) => p.getName().localeCompare(q.getName()));
const prim = (n) => n.getMesh().listPrimitives()[0];
// the retopo centres on the whole bounding box (saw included): put the origin midway between her feet instead, so the character root sits under her
if (fit.recentreOnFeet) { const arr = prim(lodNodes[0]).getAttribute('POSITION').getArray(); const low = []; for (let i = 0; i < arr.length; i += 3) if (arr[i + 1] < 0.03) low.push(i); const xs = low.map((i) => arr[i]).sort((p, q) => p - q), gap = xs.reduce((b, x, k) => (k && x - xs[k - 1] > b[0] ? [x - xs[k - 1], (x + xs[k - 1]) / 2] : b), [0, 0])[1];
  const cen = (sel) => { let sx = 0, sz = 0, c = 0; for (const i of low) if (sel(arr[i])) { sx += arr[i]; sz += arr[i + 2]; c++; } return [sx / c, sz / c]; }; const [ax, az] = cen((x) => x < gap), [bx, bz] = cen((x) => x >= gap); const ox = (ax + bx) / 2, oz = (az + bz) / 2;
  for (const ln of lodNodes) { const A = prim(ln).getAttribute('POSITION'), a2 = A.getArray(); for (let i = 0; i < a2.length; i += 3) { a2[i] -= ox; a2[i + 2] -= oz; } A.setArray(a2); } console.log(`recentred on the feet: moved by (${(-ox).toFixed(3)}, ${(-oz).toFixed(3)})`); }
// anatomy: narrow the shoulder girdle in every LOD (identical function, so the LODs keep sharing exact vertex positions)
for (const ln of lodNodes) { const A = prim(ln).getAttribute('POSITION'), arr = A.getArray(); for (let i = 0; i < arr.length; i += 3) arr[i] += shoulderDx(arr[i], arr[i + 1], fit.shoulderNarrow ?? 0); A.setArray(arr); }
const lod0 = prim(lodNodes[0]);
const P = lod0.getAttribute('POSITION').getArray(), UV = lod0.getAttribute('TEXCOORD_0').getArray(), I = lod0.getIndices().getArray(); const nv = P.length / 3;

// ---- weld by position
const Q = 5000, key = (x, y, z) => `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;
const wid = new Int32Array(nv), wmap = new Map(), wpos = [], wsrc = []; for (let i = 0; i < nv; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let w = wmap.get(k); if (w === undefined) { w = wpos.length / 3; wmap.set(k, w); wpos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); wsrc.push(i); } wid[i] = w; }
const W = wpos.length / 3, X = Float32Array.from(wpos);
const nbr = Array.from({ length: W }, () => new Set()); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const p = wid[I[t + e]], q = wid[I[t + (e + 1) % 3]]; if (p !== q) { nbr[p].add(q); nbr[q].add(p); } }
const adj = nbr.map((s) => Int32Array.from(s)); lap(`${nv} vertices, ${W} welded, ${I.length / 3} triangles`);

// ---- colour classes (dress / hair / skin) from the baked base colour, cleaned by a majority vote over the surface
const tex = root.listTextures().find((t) => t.getName() === 'base'); const { data: img, info } = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true });
const cls = new Float32Array(W * 3);   // dress, hair, skin
for (let w = 0; w < W; w++) { const i = wsrc[w], px = Math.min(info.width - 1, Math.floor(UV[i * 2] * info.width)), py = Math.min(info.height - 1, Math.floor(UV[i * 2 + 1] * info.height)), o = (py * info.width + px) * info.channels;
  const r = img[o] / 255, g = img[o + 1] / 255, b = img[o + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0; let h = 0; if (mx !== mn) { if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; } h *= 60;
  const hr = fit.hairRule ?? { hMin: 8, hMax: 48, vMax: 0.42, sMin: 0.2, dressMinV: 0 };   // how hair differs from the dress by colour, per model (the hunter's hair is almost black)
  const dress = (h >= 325 || h < 8 || hr.hMin < 0) && mx < 0.5 && s > 0.35 && mx >= hr.dressMinV, hair = !dress && (hr.hMin < 0 || (h >= hr.hMin && h <= hr.hMax)) && mx < hr.vMax && s > hr.sMin && X[w * 3 + 1] > 1.05; cls[w * 3 + (dress ? 0 : hair ? 1 : 2)] = 1; }
for (let it = 0; it < 8; it++) { const nxt = new Float32Array(cls.length); for (let w = 0; w < W; w++) { for (let c = 0; c < 3; c++) { let s = cls[w * 3 + c] * 2; for (const n of adj[w]) s += cls[n * 3 + c]; nxt[w * 3 + c] = s / (2 + adj[w].length); } } cls.set(nxt); }
const isDress = (w) => cls[w * 3] > cls[w * 3 + 1] && cls[w * 3] > cls[w * 3 + 2], isHair = (w) => cls[w * 3 + 1] > cls[w * 3] && cls[w * 3 + 1] > cls[w * 3 + 2] && X[w * 3 + 1] > 1.05;
let nDress = 0, nHair = 0; for (let w = 0; w < W; w++) { nDress += isDress(w); nHair += isHair(w); } lap(`classes: ${nDress} dress, ${nHair} hair, ${W - nDress - nHair} skin/other`);

// ---- joints (+ hair chains fitted to the hair vertices)
const joints = buildJoints(fit); const J = Object.fromEntries(joints.map((j) => [j.name, j.pos]));
const cx = J.Hips[0], hz = J.Hips[2], hd = J.Head;   // body centre line and head, the reference for every side / face / hair rule (the T-pose states have cx = 0)
function fitChain(name, parent, rootPos, sel, yTop, k) {
  let yBot = 9; for (let w = 0; w < W; w++) if (sel(w)) yBot = Math.min(yBot, X[w * 3 + 1]); if (yBot > 8) return null;
  const nodes = [rootPos]; for (let j = 1; j <= k; j++) { const y = yTop + (yBot - yTop) * (j / k); let sx = 0, sz = 0, c = 0; for (let w = 0; w < W; w++) if (sel(w) && Math.abs(X[w * 3 + 1] - y) < 0.05) { sx += X[w * 3]; sz += X[w * 3 + 2]; c++; } nodes.push(c ? [sx / c, y, sz / c] : [nodes[j - 1][0], y, nodes[j - 1][2]]); }
  let prev = parent; for (let j = 0; j < k; j++) { joints.push({ name: `${name}${j + 1}`, parent: prev, pos: nodes[j].map((v) => +v.toFixed(5)) }); prev = `${name}${j + 1}`; } joints.push({ name: `${name}End`, parent: prev, pos: nodes[k].map((v) => +v.toFixed(5)) });
  return nodes;
}
const ponyRoot = [hd[0], 1.60, hd[2] - 0.10];
const chains = {};   // name -> polyline of nodes (k+1 points)
if (!fit.noPony) chains.HairPony = fitChain('HairPony', 'Head', ponyRoot, (w) => isHair(w) && X[w * 3 + 2] < hd[2] - 0.075 && X[w * 3 + 1] < 1.62 && Math.abs(X[w * 3] - hd[0]) < 0.12, 1.60, 4);
for (const [S, s] of [['L', 1], ['R', -1]]) chains[`HairLock${S}`] = fitChain(`HairLock${S}`, 'Head', [hd[0] + s * 0.07, 1.47, hd[2] - 0.005], (w) => isHair(w) && X[w * 3 + 1] < 1.46 && X[w * 3 + 2] > hd[2] - 0.065 && (X[w * 3] - hd[0]) * s > 0.03 && (X[w * 3] - hd[0]) * s < 0.22, 1.46, 3);
for (const [n, c] of Object.entries(chains)) lap(`${n}: ${c ? c.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' > ') : 'no hair found'}`);
if (fit.prop) joints.push({ name: fit.prop.name, parent: fit.prop.parent, pos: fit.prop.pos });   // a held prop (the chainsaw) gets its own bone: it moves with the torso, and later with grip targets
const bi = new Map(joints.map((j, i) => [j.name, i])); const NB = joints.length;

// ---- bone segments used for the first assignment (name, head, tail, radius)
const seg = []; const S = (name, a, b, r, flag = '') => { if (bi.has(name)) seg.push({ name, a, b, r, i: bi.get(name), flag }); };
S('Hips', [cx, 0.96, hz - 0.02], [cx, 0.88, hz - 0.02], 0.125); S('Spine', J.Spine, J.Spine1, 0.14); S('Spine1', J.Spine1, J.Spine2, 0.14); S('Spine2', J.Spine2, J.Neck, 0.17); S('Neck', J.Neck, J.Head, 0.055); S('Head', J.Head, J.HeadTop, 0.11);
for (const side of ['Left', 'Right']) {
  const sg = side === 'Left' ? 1 : -1, hand = J[side + 'Hand'], mcp = [0, 0, 0]; let c = 0; for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) { const p = J[`${side}Hand${f}1`]; if (!p) continue; for (let k = 0; k < 3; k++) mcp[k] += p[k]; c++; } if (c) for (let k = 0; k < 3; k++) mcp[k] /= c; else mcp.splice(0, 3, ...fit.handTip[side]);   // no finger bones: the hand segment reaches to the fist
  S(side + 'Shoulder', J[side + 'Shoulder'], J[side + 'Arm'], 0.085, side); S(side + 'Arm', J[side + 'Arm'], J[side + 'ForeArm'], 0.075, side); S(side + 'ForeArm', J[side + 'ForeArm'], hand, 0.04, side); S(side + 'Hand', hand, mcp, c ? 0.04 : 0.06, side);
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let k = 1; k <= 3; k++) S(`${side}Hand${f}${k}`, J[`${side}Hand${f}${k}`], J[`${side}Hand${f}${k + 1}`], f === 'Thumb' ? 0.013 : 0.011, side);
  S(side + 'UpLeg', J[side + 'UpLeg'], J[side + 'Leg'], 0.085, 'leg' + side); S(side + 'Leg', J[side + 'Leg'], J[side + 'Foot'], 0.055, 'leg' + side); S(side + 'Foot', J[side + 'Foot'], J[side + 'ToeBase'], 0.05, 'leg' + side); S(side + 'ToeBase', J[side + 'ToeBase'], J[side + 'ToeEnd'], 0.03, 'leg' + side); void sg;
}
for (const [n, c] of Object.entries(chains)) if (c) for (let j = 0; j < c.length - 1; j++) S(`${n}${j + 1}`, c[j], c[j + 1], n === 'HairPony' ? 0.09 : 0.05, 'hair');
const segDist = (p, s) => { const ax = s.a[0], ay = s.a[1], az = s.a[2], bx = s.b[0] - ax, by = s.b[1] - ay, bz = s.b[2] - az, l2 = bx * bx + by * by + bz * bz || 1e-9; let t = ((p[0] - ax) * bx + (p[1] - ay) * by + (p[2] - az) * bz) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - ax - bx * t, p[1] - ay - by * t, p[2] - az - bz * t); };

// ---- a held prop is not part of the body: vertices far from every body bone, or (if not dress or hair coloured) clear of the limbs, are bound rigidly to the prop bone
const prop = new Uint8Array(W); let nProp = 0;
if (fit.prop) {
  const body = seg.filter((s) => s.flag !== 'hair'), { near = 1.5, far = 3.2 } = fit.prop; let lab = new Float32Array(W);
  const limbs = body.filter((s) => /^(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase)$/.test(s.name)), fp = fit.prop.frontPlane;   // frontPlane: the skirt hangs behind this plane, the saw body (dress-coloured rust included) in front of it
  for (let w = 0; w < W; w++) { const p = [X[w * 3], X[w * 3 + 1], X[w * 3 + 2]]; let m = 1e9, ml = 1e9; for (const s of body) m = Math.min(m, segDist(p, s) / s.r); for (const s of limbs) ml = Math.min(ml, segDist(p, s) / (s.r * (/Leg|Foot|Toe/.test(s.name) ? 1 : 1.7)));   // arm and hand radii are tight (4 cm): give skin on them more room than a thigh
    const front = fp && p[2] > fp.z && p[1] > fp.y0 && p[1] < fp.y1 && (isDress(w) || ml > 1.3);
    // boxes [x0,y0,z0,x1,y1,z1]: space where only the prop can be, for its parts that lie against the body (a rear handle and housing by the hip)
    const boxed = (fit.prop.boxes ?? []).some((b) => p.every((c, i) => c >= b[i] && c <= b[i + 3]));
    lab[w] = !isHair(w) && ((!isDress(w) && m > near) || m > far || front || boxed) ? 1 : 0; }
  for (let it = 0; it < 6; it++) { const nx = new Float32Array(W); for (let w = 0; w < W; w++) { let s = lab[w] * 2; for (const n of adj[w]) s += lab[n]; nx[w] = s / (2 + adj[w].length) > 0.5 ? 1 : 0; } lab = nx; }
  for (let w = 0; w < W; w++) { prop[w] = lab[w] > 0.5 && !(X[w * 3 + 2] < (fit.prop.backPlane ?? -Infinity)) ? 1 : 0; nProp += prop[w]; }   // behind the back plane there is only her lap(`prop (${fit.prop.name}): ${nProp} vertices`);
}

const Wt = new Float32Array(W * NB);   // dense weights per welded vertex
const allowed = (s, w) => { const x = X[w * 3], y = X[w * 3 + 1];
  if (s.flag === 'hair') return isHair(w);
  if (s.flag === 'Left') return x > cx - 0.02; if (s.flag === 'Right') return x < cx + 0.02;
  if (s.flag === 'legLeft') return x > cx - 0.015 && y < 0.95; if (s.flag === 'legRight') return x < cx + 0.015 && y < 0.95; return true; };
// face and skull are rigid with the head: the jaw and chin hang below the head pivot, so distance alone would hand them to the neck and stretch the mouth when she turns
const pin = new Uint8Array(W); for (let w = 0; w < W; w++) { const y = X[w * 3 + 1], z = X[w * 3 + 2]; const fp = fit.facePlane;   // a head tilted far forward (the chainsaw state) needs the jaw line spelled out: pinned = above the line through the chin and the jaw crease
  if (!isHair(w) && (fp ? y > fp.y0 + fp.slope * (z - fp.z0) : ((y >= hd[1] - 0.02 && z > hd[2] + 0.015) || y >= hd[1] + 0.035))) pin[w] = 1; }
// hands held against the face (the crying state): the face rule would hand them to the head. `handCapsules` = per side { a, b, r, zScale } (an ellipsoidal capsule, z thickened by zScale): skin inside it belongs to the hand bone
const handOf = new Int16Array(W).fill(-1); if (fit.handCapsules) for (const [side, c] of Object.entries(fit.handCapsules)) { const hb = bi.get(side + 'Hand'); if (hb === undefined) continue; for (let w = 0; w < W; w++) { if (isHair(w) || isDress(w) || prop[w]) continue; const p = [X[w * 3], X[w * 3 + 1], X[w * 3 + 2] * (c.zScale ?? 1)], s = { a: [c.a[0], c.a[1], c.a[2] * (c.zScale ?? 1)], b: [c.b[0], c.b[1], c.b[2] * (c.zScale ?? 1)] }; if (segDist(p, s) < c.r) { handOf[w] = hb; pin[w] = 0; } } }
let nHand = 0; for (let w = 0; w < W; w++) if (handOf[w] >= 0) nHand++; if (fit.handCapsules) lap(`hands on the face: ${nHand} vertices bound to the hand bones`);
for (let w = 0; w < W; w++) { if (prop[w]) { Wt[w * NB + bi.get(fit.prop.name)] = 1; pin[w] = 1; continue; } if (handOf[w] >= 0) { Wt[w * NB + handOf[w]] = 1; continue; } if (pin[w]) { Wt[w * NB + bi.get('Head')] = 1; continue; } const p = [X[w * 3], X[w * 3 + 1], X[w * 3 + 2]]; let best = null, bs = 1e9; for (const s of seg) { if (!allowed(s, w)) continue; const sc = segDist(p, s) / s.r; if (sc < bs) { bs = sc; best = s; } } Wt[w * NB + (best ? best.i : 0)] = 1; }
lap('first assignment done');

// ---- skirt: dress vertices between the hem and the waist follow the pelvis and half-follow the thighs
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
let nSkirt = 0;
for (let w = 0; w < W; w++) { const y = X[w * 3 + 1], x = X[w * 3]; if (!isDress(w) || prop[w] || y > 0.99 || y < 0.60) continue; nSkirt++;
  const al = 0.7 * smooth(0.99, 0.78, y), sl = smooth(-0.05, 0.08, x - cx), o = w * NB; Wt.fill(0, o, o + NB); Wt[o + bi.get('Hips')] = 1 - al; Wt[o + bi.get('LeftUpLeg')] = al * sl; Wt[o + bi.get('RightUpLeg')] = al * (1 - sl); }
lap(`skirt: ${nSkirt} vertices`);

// ---- hinges: at a knee or elbow the skin has to change hands symmetrically around the joint, in the plane that bisects the two bones. The nearest-bone assignment puts the
// boundary wherever the two capsule radii happen to meet, which leaves the kneecap on the thigh and stretches a flat sheet between it and the shin when she crouches.
let nHinge = 0;
for (const side of ['Left', 'Right']) for (const [up, lo, tail, zone] of [['UpLeg', 'Leg', 'Foot', 0.07], ['Arm', 'ForeArm', 'Hand', 0.05]]) {
  const iu = bi.get(side + up), il = bi.get(side + lo), jp = J[side + up], jj = J[side + lo], jt = J[side + tail]; if (iu === undefined || il === undefined || !jp || !jj || !jt) continue;
  const n = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }, d1 = n([jj[0] - jp[0], jj[1] - jp[1], jj[2] - jp[2]]), d2 = n([jt[0] - jj[0], jt[1] - jj[1], jt[2] - jj[2]]), ax = n([d1[0] + d2[0], d1[1] + d2[1], d1[2] + d2[2]]);
  for (let w = 0; w < W; w++) { const o = w * NB; if (prop[w] || pin[w] || Wt[o + iu] + Wt[o + il] < 0.999) continue; const q = [X[w * 3] - jj[0], X[w * 3 + 1] - jj[1], X[w * 3 + 2] - jj[2]], d = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
    const along1 = q[0] * d1[0] + q[1] * d1[1] + q[2] * d1[2]; if (Math.abs(d) > zone || Math.hypot(q[0], q[1], q[2]) > 0.16 || along1 < -0.2) continue;
    const l = smooth(-zone, zone, d); Wt[o + iu] = 1 - l; Wt[o + il] = l; nHinge++; } }
lap(`hinges: ${nHinge} vertices`);

// ---- hair: vertices inside a chain's capsule ride the chain (hats between the bones), pinned to the head near the root
for (const [n, nodes] of Object.entries(chains)) { if (!nodes) continue; const k = nodes.length - 1, r = n === 'HairPony' ? 0.11 : 0.06; let cnt = 0;
  for (let w = 0; w < W; w++) { if (!isHair(w) || prop[w]) continue; const p = [X[w * 3], X[w * 3 + 1], X[w * 3 + 2]]; let bd = 1e9, bu = 0;
    for (let j = 0; j < k; j++) { const s = { a: nodes[j], b: nodes[j + 1] }; const d = segDist(p, s); if (d < bd) { bd = d; const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], l2 = bx * bx + by * by + bz * bz || 1e-9; bu = j + Math.max(0, Math.min(1, ((p[0] - s.a[0]) * bx + (p[1] - s.a[1]) * by + (p[2] - s.a[2]) * bz) / l2)); } }
    if (bd > r) continue; cnt++; const o = w * NB; Wt.fill(0, o, o + NB); const head = Math.max(0, 1 - bu / 1.2); Wt[o + bi.get('Head')] = head;
    const j0 = Math.min(k - 1, Math.floor(bu)), f = bu - j0; const wa = (1 - head) * (j0 === k - 1 ? 1 : 1 - f), wb = (1 - head) * (j0 === k - 1 ? 0 : f); Wt[o + bi.get(`${n}${j0 + 1}`)] += wa; if (wb > 0) Wt[o + bi.get(`${n}${j0 + 2}`)] += wb; }
  lap(`${n}: ${cnt} vertices ride the chain`); }

// ---- forearm twist: hats along the forearm so rolling the wrist twists the whole forearm instead of pinching it
for (const side of ['Left', 'Right']) { const fa = J[side + 'ForeArm'], ha = J[side + 'Hand'], d = ha.map((v, k) => v - fa[k]), l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; const iF = bi.get(side + 'ForeArm'), iT = bi.get(side + 'ForeArmTwist'), iH = bi.get(side + 'Hand');
  for (let w = 0; w < W; w++) { const o = w * NB, m = Wt[o + iF] + Wt[o + iH]; if (m < 0.5) continue; const s = ((X[w * 3] - fa[0]) * d[0] + (X[w * 3 + 1] - fa[1]) * d[1] + (X[w * 3 + 2] - fa[2]) * d[2]) / l2; if (s < 0.03 || s > 1.0 || Wt[o + iF] + Wt[o + iH] < 0.5) continue;
    const hF = Math.max(0, 1 - s / 0.5), hH = Math.max(0, (s - 0.5) / 0.5), hT = 1 - hF - hH; const keep = Wt[o + iF] + Wt[o + iH]; Wt[o + iF] = keep * hF; Wt[o + iT] = keep * hT; Wt[o + iH] = keep * hH; } }

// ---- diffusion over the surface, longer near the big joints
const kv = new Uint8Array(W).fill(5); const deform = [['Arm', 0.12, 26], ['ForeArm', 0.09, 26], ['Hand', 0.05, 14], ['UpLeg', 0.14, 32], ['Leg', 0.11, 36], ['Foot', 0.06, 14], ['Spine', 0.11, 28], ['Spine1', 0.11, 28], ['Spine2', 0.11, 28], ['Neck', 0.08, 26], ['Head', 0.07, 20], ['Shoulder', 0.08, 30], ['ToeBase', 0.04, 8]];
for (const [nm, R, K] of deform) for (const side of /^(Arm|ForeArm|Hand|UpLeg|Leg|Foot|Shoulder|ToeBase)$/.test(nm) ? ['Left', 'Right'] : ['']) { const jn = side + nm; if (!J[jn]) continue; const c = J[jn]; for (let w = 0; w < W; w++) if (Math.hypot(X[w * 3] - c[0], X[w * 3 + 1] - c[1], X[w * 3 + 2] - c[2]) < R) kv[w] = Math.max(kv[w], K); }
for (const j of joints) if (/Hand(Index|Middle|Ring|Pinky|Thumb)/.test(j.name)) { for (let w = 0; w < W; w++) if (Math.hypot(X[w * 3] - j.pos[0], X[w * 3 + 1] - j.pos[1], X[w * 3 + 2] - j.pos[2]) < 0.012) kv[w] = Math.max(kv[w], 4); }
// The iteration counts above are for a nominal 9 mm edge; the decimated mesh has 20 mm triangles on smooth skin, where one step reaches further, so scale by (9 mm / local edge)^2
for (let w = 0; w < W; w++) { let h = 0; for (const n of adj[w]) h += Math.hypot(X[w * 3] - X[n * 3], X[w * 3 + 1] - X[n * 3 + 1], X[w * 3 + 2] - X[n * 3 + 2]); h = adj[w].length ? h / adj[w].length : 0.009; kv[w] = Math.max(2, Math.min(60, Math.round(kv[w] * (0.009 / Math.max(0.004, h)) ** 2))); }
let Wn = new Float32Array(Wt.length); const Kmax = Math.max(...kv); const adjD = adj.map((q, w) => prop[w] ? q : q.filter((n) => !prop[n]));   // the prop is a wall: its weights never leak into the body or back
for (let it = 0; it < Kmax; it++) { Wn.set(Wt); for (let w = 0; w < W; w++) { if (it >= kv[w] || !adjD[w].length || pin[w]) continue; const o = w * NB; for (let b = 0; b < NB; b++) { let s = 0; for (const n of adjD[w]) s += Wt[n * NB + b]; Wn[o + b] = 0.4 * Wt[o + b] + 0.6 * s / adjD[w].length; } } Wt.set(Wn); }
lap(`diffused (${Kmax} iterations at most)`);

// ---- best four, normalised
const JI = new Uint8Array(W * 4), WT = new Float32Array(W * 4); const used = new Int32Array(NB);
for (let w = 0; w < W; w++) { const o = w * NB; const idx = Array.from({ length: NB }, (_, b) => b).sort((p, q) => Wt[o + q] - Wt[o + p]).slice(0, 4); let s = 0; for (const b of idx) s += Wt[o + b]; for (let k = 0; k < 4; k++) { const wv = s > 0 ? Wt[o + idx[k]] / s : (k === 0 ? 1 : 0); JI[w * 4 + k] = wv > 0.012 ? idx[k] : 0; WT[w * 4 + k] = wv > 0.012 ? wv : 0; }
  let s2 = 0; for (let k = 0; k < 4; k++) s2 += WT[w * 4 + k]; if (s2 <= 0) { WT[w * 4] = 1; JI[w * 4] = 0; s2 = 1; } for (let k = 0; k < 4; k++) WT[w * 4 + k] /= s2; used[JI[w * 4]]++; }

// ---- soft-tissue regions: per welded vertex (region id, strength) from a Gaussian around the region centre, limited to vertices that mostly follow the region's bones
const regions = jiggleRegions(fit, J), JG = new Float32Array(W * 2);
for (let w = 0; w < W; w++) { let bestId = 0, bestS = 0; const o = w * NB;
  for (const r of regions) { const d = Math.hypot(X[w * 3] - r.centre[0], X[w * 3 + 1] - r.centre[1], X[w * 3 + 2] - r.centre[2]); if (d > r.r * 2) continue; let own = 0; for (const [b, k] of Object.entries(r.claim)) { const i = bi.get(b); if (i !== undefined) own += Wt[o + i] * k; }
    const s = Math.exp(-((d / r.r) ** 2) * 1.2) * Math.min(1, own); if (s > bestS) { bestS = s; bestId = r.id; } }
  if (prop[w] || isHair(w)) bestS = 0; JG[w * 2] = bestId; JG[w * 2 + 1] = bestS; }
// the skirt (region 6): every dress vertex from the waist to the hem; the strength is 0 at the waist and grows smoothly to 1 at the hem, so the hem moves most (see SoftBody.ts)
const skirtRegion = regions.find((r) => r.name === 'skirt');
if (skirtRegion) { const ys = []; for (let w = 0; w < W; w++) if (isDress(w) && !prop[w] && !isHair(w) && X[w * 3 + 1] >= 0.60 && X[w * 3 + 1] <= 0.99) ys.push(X[w * 3 + 1]); ys.sort((p, q) => p - q);
  const hem = ys.length ? ys[Math.floor(ys.length * 0.03)] : 0.62, waist = 0.99; let nSk = 0;
  for (let w = 0; w < W; w++) { if (!isDress(w) || prop[w] || isHair(w)) continue; const y = X[w * 3 + 1]; if (y > waist || y < hem - 0.03) continue; const t = Math.max(0, Math.min(1, (waist - y) / (waist - hem))); JG[w * 2] = skirtRegion.id; JG[w * 2 + 1] = t * t * (3 - 2 * t); nSk++; }
  lap(`skirt region: ${nSk} vertices, hem at y = ${hem.toFixed(3)} m`); }
lap(`jiggle regions: ${regions.map((r) => r.name).join(', ')}; ${JG.reduce((c, v, i) => c + (i % 2 && v > 0.05 ? 1 : 0), 0)} vertices carry a weight`);

// ---- write: skeleton nodes, skin, per-LOD JOINTS_0 / WEIGHTS_0
const buf = root.listBuffers()[0]; const sceneRoot = root.listScenes()[0].listChildren()[0]; const nodes = new Map();
for (const j of joints) { const n = doc.createNode(j.name); const pp = j.parent ? joints[bi.get(j.parent)].pos : [0, 0, 0]; n.setTranslation([j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2]]); nodes.set(j.name, n); if (j.parent) nodes.get(j.parent).addChild(n); }
const skel = nodes.get('Hips'); sceneRoot.addChild(skel); skel.setExtras({ jiggle: regions.map((r) => ({ id: r.id, name: r.name, bone: r.bone, centre: r.centre.map((v) => +v.toFixed(4)) })) }); const skin = doc.createSkin('huntress_skin').setSkeleton(skel); const ibm = new Float32Array(NB * 16);
joints.forEach((j, i) => { skin.addJoint(nodes.get(j.name)); const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.pos[0], -j.pos[1], -j.pos[2], 1]; ibm.set(m, i * 16); });
skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));
const pkey = (x, y, z) => key(x, y, z); let miss = 0;
for (const ln of lodNodes) { const pr = prim(ln), PP = pr.getAttribute('POSITION').getArray(), n = PP.length / 3, ji = new Uint8Array(n * 4), wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { let w = wmap.get(pkey(PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2])); if (w === undefined) { miss++; let bd = 1e9; w = 0; for (let q = 0; q < W; q++) { const d = (X[q * 3] - PP[i * 3]) ** 2 + (X[q * 3 + 1] - PP[i * 3 + 1]) ** 2 + (X[q * 3 + 2] - PP[i * 3 + 2]) ** 2; if (d < bd) { bd = d; w = q; } } } for (let k = 0; k < 4; k++) { ji[i * 4 + k] = JI[w * 4 + k]; wt[i * 4 + k] = WT[w * 4 + k]; } }
  const jg = new Float32Array(n * 2); for (let i = 0; i < n; i++) { let w = wmap.get(pkey(PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2])); if (w === undefined) w = 0; jg[i * 2] = JG[w * 2]; jg[i * 2 + 1] = JG[w * 2 + 1]; } pr.setAttribute('_JIGGLE', doc.createAccessor().setType('VEC2').setArray(jg).setBuffer(buf));
  pr.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(ji).setBuffer(buf)); pr.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(wt).setBuffer(buf)); ln.setSkin(skin); }
await new NodeIO().write(outPath, doc); lap(`wrote ${outPath} (${NB} bones, ${miss} vertices needed a nearest-vertex lookup)`);
if (a.includes('--report')) { const un = joints.filter((j, i) => !used[i] && !/End$|HeadTop|ToeEnd|Thumb4|Index4|Middle4|Ring4|Pinky4/.test(j.name)).map((j) => j.name); console.log('bones that are nobody\'s main influence:', un.join(', ') || 'none'); }
