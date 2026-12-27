/**
 * The Hollow's body, built from the MakeHuman base mesh (CC0, see assets/manifest.json "makehuman/base") by code alone, no 3-D editor:
 * docs/PREPRODUCTION/HOLLOW_CONCEPT.md is the brief and the proportions table in it is the single source of truth (HOLLOW below copies it).
 *   1. the base mesh, thinned with MakeHuman's own CC0 shape targets (young male, least muscle, least fat)
 *   2. the face is smoothed away (no eyes, nose, mouth or ears: a skull-like shell), the MakeHuman skin weights are folded into the game's bones
 *   3. every bone is moved, turned, lengthened and thinned to the concept's skeleton (T-pose, 2.65 m, narrow shoulders, left arm 8 % longer,
 *      long fingers, long thin neck, long skull); each vertex follows its bones by their weights (so the joints blend)
 *   4. the skull sits 3 cm off the neck and turned 8 degrees; the chest cavity is pressed in below the collar bones
 *   5. one Catmull-Clark subdivision (the long limbs stay round)
 * Exports `buildHollowMesh()`; tools/characters/hollow.mjs turns the result into the game's GLB (skin, LODs, baked textures).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './humanoid.mjs';

// ------------------------------------------------------------------------------------------------ the MakeHuman source files (CC0)
const MH_URL = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/';
export const MH_FILES = {
  base: '3dobjs/base.obj',
  skel: 'rigs/default.mhskel',
  weights: 'rigs/default_weights.mhw',
  thin: 'targets/macrodetails/universal-male-young-minmuscle-minweight.target',
};
const CACHE = resolve(root, '.cache/makehuman');
/** Each file once into .cache/makehuman (git-ignored); returns { key: { path, sha256, bytes, url } }. */
export async function fetchMakeHuman() {
  mkdirSync(CACHE, { recursive: true }); const out = {};
  for (const [k, rel] of Object.entries(MH_FILES)) {
    const path = resolve(CACHE, rel.replace(/\//g, '_'));
    if (!existsSync(path)) { const r = await fetch(MH_URL + rel); if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`); writeFileSync(path, Buffer.from(await r.arrayBuffer())); }
    const buf = readFileSync(path); out[k] = { path, url: MH_URL + rel, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the concept's numbers (HOLLOW_CONCEPT.md section 3)
export const HOLLOW = {
  height: 2.65,
  shoulderHalf: 0.17,                 // shoulder width 0.34 m
  arm: { L: { upper: 0.72, fore: 0.71, hand: 0.32 }, R: { upper: 0.68, fore: 0.66, hand: 0.28 } },
  thigh: 0.68, shin: 0.69, ankle: 0.085,
  torso: 0.70,                        // shoulder line to pelvis
  neck: 0.20, skull: 0.38,
  skullOffset: -0.03, skullTurn: 8,   // the skull sits 3 cm to its right of where the neck enters, turned 8 degrees (concept trait 4)
  cavity: { tall: 0.26, wide: 0.14, deep: 0.075 },
};

// ------------------------------------------------------------------------------------------------ small vector helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mulS = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => mulS(a, 1 / (len(a) || 1));
/** 3x3 rotation (row major) taking unit vector a onto unit vector b by the shortest turn */
function minRot(a, b) {
  const v = cross(a, b), c = dot(a, b); if (c < -0.9999) return [-1, 0, 0, 0, -1, 0, 0, 0, 1];
  const k = 1 / (1 + c), [x, y, z] = v;
  return [x * x * k + c, x * y * k - z, x * z * k + y, y * x * k + z, y * y * k + c, y * z * k - x, z * x * k - y, z * y * k + x, z * z * k + c];
}
const mat = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const matMul = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const rotZ = (deg) => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------------ the game's skeleton (as the Huntress's: Mixamo names)
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
export function gameBones() {
  const list = [['Hips', null], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck'], ['HeadTop', 'Head']];
  for (const S of ['Left', 'Right']) {
    list.push([`${S}Shoulder`, 'Spine2'], [`${S}Arm`, `${S}Shoulder`], [`${S}ForeArm`, `${S}Arm`], [`${S}ForeArmTwist`, `${S}ForeArm`], [`${S}Hand`, `${S}ForeArm`]);
    for (const f of FINGERS) for (let i = 1; i <= 4; i++) list.push([`${S}Hand${f}${i}`, i === 1 ? `${S}Hand` : `${S}Hand${f}${i - 1}`]);
    list.push([`${S}UpLeg`, 'Hips'], [`${S}Leg`, `${S}UpLeg`], [`${S}Foot`, `${S}Leg`], [`${S}ToeBase`, `${S}Foot`], [`${S}ToeEnd`, `${S}ToeBase`]);
  }
  return list;
}
/** which game bone a MakeHuman bone's weights go to */
function boneOf(mh) {
  const side = mh.endsWith('.L') ? 'Left' : mh.endsWith('.R') ? 'Right' : null, b = mh.replace(/\.[LR]$/, '');
  if (/^(root|spine05|pelvis)$/.test(b)) return 'Hips';
  if (b === 'spine04') return 'Spine'; if (b === 'spine03' || b === 'spine02') return 'Spine1'; if (b === 'spine01' || b === 'breast') return 'Spine2';
  if (/^neck0/.test(b)) return 'Neck';
  if (!side || /^(eye|jaw|tongue|oris|levator|orbicularis|oculi|risorius|temporalis|special)/.test(b)) return side && /^(clavicle|shoulder)/.test(b) ? null : 'Head';
  if (b === 'clavicle' || b === 'shoulder01') return `${side}Shoulder`;
  if (/^upperarm/.test(b)) return `${side}Arm`; if (b === 'lowerarm01') return `${side}ForeArm`; if (b === 'lowerarm02') return `${side}ForeArmTwist`;
  if (b === 'wrist' || /^metacarpal/.test(b)) return `${side}Hand`;
  let m = /^finger(\d)-(\d)$/.exec(b); if (m) return `${side}Hand${FINGERS[+m[1] - 1]}${m[2]}`;
  if (/^upperleg/.test(b)) return `${side}UpLeg`; if (/^lowerleg/.test(b)) return `${side}Leg`; if (b === 'foot') return `${side}Foot`; if (/^toe/.test(b)) return `${side}ToeBase`;
  throw new Error(`no game bone for MakeHuman bone ${mh}`);
}

// ------------------------------------------------------------------------------------------------ 1. the base mesh, thinned
function loadObj(path) {
  const v = [], vt = [], faces = []; let g = '';
  for (const l of readFileSync(path, 'utf8').split('\n')) {
    if (l.startsWith('v ')) { const p = l.split(/\s+/); v.push(+p[1], +p[2], +p[3]); }
    else if (l.startsWith('vt ')) { const p = l.split(/\s+/); vt.push(+p[1], +p[2]); }
    else if (l.startsWith('g ')) g = l.slice(2).trim();
    else if (l.startsWith('f ') && g === 'body') faces.push(l.trim().split(/\s+/).slice(1).map((s) => s.split('/').map((x) => +x - 1)));
  }
  return { v: Float64Array.from(v), vt: Float64Array.from(vt), faces };
}
function applyTarget(v, path, w) { for (const l of readFileSync(path, 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const p = l.trim().split(/\s+/); if (p.length < 4) continue; const i = +p[0] * 3; v[i] += w * +p[1]; v[i + 1] += w * +p[2]; v[i + 2] += w * +p[3]; } }

/**
 * Build the Hollow. Returns { pos: Float32Array, uv: Float32Array (glTF orientation), quads: Uint32Array (4 corners each, into pos/uv: one vertex per
 * corner key), joints: Uint16Array (4 per vertex), weights: Float32Array, bones: [[name, parent]], at: [[x, y, z]] (bind positions, world-aligned),
 * masks: { cavity: Float32Array, face: Float32Array } per vertex } in metres, facing +z, feet on y = 0.
 */
export async function buildHollowMesh({ subdivide = 1 } = {}) {
  const files = await fetchMakeHuman();
  const base = loadObj(files.base.path); applyTarget(base.v, files.thin.path, 1);
  const sk = JSON.parse(readFileSync(files.skel.path, 'utf8')), mhw = JSON.parse(readFileSync(files.weights.path, 'utf8')).weights;
  // compact to the body's own vertices
  const used = [...new Set(base.faces.flat().map((c) => c[0]))].sort((a, b) => a - b), remap = new Map(used.map((g, i) => [g, i])), NV = used.length;
  const full = base.v;   // the MakeHuman joints are means of vertices of the whole file (helpers included): read them before compacting
  const jp = (name) => { const ids = sk.joints[name]; let s = [0, 0, 0]; for (const i of ids) s = add(s, [full[i * 3], full[i * 3 + 1], full[i * 3 + 2]]); return mulS(s, 0.1 / ids.length); };   // decimetres -> metres
  const P = Array.from({ length: NV }, (_, i) => [full[used[i] * 3] * 0.1, full[used[i] * 3 + 1] * 0.1, full[used[i] * 3 + 2] * 0.1]);
  const head = (b) => jp(sk.bones[b].head), tail = (b) => jp(sk.bones[b].tail);

  // ---- the source skeleton, in the game's bones
  const BONES = gameBones(), BI = new Map(BONES.map(([n], i) => [n, i]));
  const S = {};
  S.Hips = head('root'); S.Spine = head('spine04'); S.Spine1 = head('spine03'); S.Spine2 = head('spine01'); S.Neck = head('neck01'); S.Head = head('head'); S.HeadTop = tail('head');
  for (const [s, side] of [['L', 'Left'], ['R', 'Right']]) {
    S[`${side}Shoulder`] = head(`clavicle.${s}`); S[`${side}Arm`] = head(`upperarm01.${s}`); S[`${side}ForeArm`] = head(`lowerarm01.${s}`); S[`${side}ForeArmTwist`] = head(`lowerarm02.${s}`); S[`${side}Hand`] = head(`wrist.${s}`);
    FINGERS.forEach((f, fi) => { for (let k = 1; k <= 3; k++) S[`${side}Hand${f}${k}`] = head(`finger${fi + 1}-${k}.${s}`); S[`${side}Hand${f}4`] = tail(`finger${fi + 1}-3.${s}`); });
    S[`${side}UpLeg`] = head(`upperleg01.${s}`); S[`${side}Leg`] = head(`lowerleg01.${s}`); S[`${side}Foot`] = head(`foot.${s}`); S[`${side}ToeBase`] = head(`toe3-1.${s}`); S[`${side}ToeEnd`] = tail(`toe3-3.${s}`);
  }
  const floor = Math.min(...P.map((p) => p[1])); for (const k in S) S[k][1] -= floor; for (const p of P) p[1] -= floor;

  // ---- weights folded into the game's bones (max 4 per vertex later; here every bone)
  const W = Array.from({ length: NV }, () => new Map());
  for (const [mb, list] of Object.entries(mhw)) { const gb = boneOf(mb); if (!gb) continue; const bi = BI.get(gb); for (const [gi, w] of list) { const i = remap.get(gi); if (i === undefined) continue; W[i].set(bi, (W[i].get(bi) ?? 0) + w); } }
  for (const m of W) { let t = 0; for (const w of m.values()) t += w; if (t > 0) for (const [k, w] of m) m.set(k, w / t); }
  const wOf = (i, name) => W[i].get(BI.get(name)) ?? 0;
  const breast = new Float64Array(NV); for (const s of ['breast.L', 'breast.R']) for (const [gi, w] of mhw[s] ?? []) { const i = remap.get(gi); if (i !== undefined) breast[i] = Math.max(breast[i], Math.min(1, w * 3)); }

  // ---- topology: welded vertex neighbours (for smoothing)
  const nbr = Array.from({ length: NV }, () => new Set());
  for (const f of base.faces) for (let k = 0; k < f.length; k++) { const a = remap.get(f[k][0]), b = remap.get(f[(k + 1) % f.length][0]); nbr[a].add(b); nbr[b].add(a); }
  const adj = nbr.map((s) => [...s]);
  const taubin = (sel, iters, lam = 0.6, mu = -0.62) => { for (let it = 0; it < iters * 2; it++) { const f = it % 2 ? mu : lam; const nx = P.map((p, i) => { const s = sel[i]; if (!s) return p; let c = [0, 0, 0]; for (const j of adj[i]) c = add(c, P[j]); c = mulS(c, 1 / adj[i].length); return add(p, mulS(sub(c, p), f * s)); }); for (let i = 0; i < NV; i++) P[i] = nx[i]; } };

  // ---- 2. (the face is replaced after the reshaping, below: the whole head is drawn onto a skull shape)
  taubin(breast, 25);
  // and no sex: the groin is smoothed to a plain fold between the thighs
  { const crotch = S.Hips[1] - 0.09, g = new Float64Array(NV); for (let i = 0; i < NV; i++) { const p = P[i]; g[i] = (1 - smooth(0.03, 0.07, Math.abs(p[0]))) * (1 - smooth(0.05, 0.1, Math.abs(p[1] - crotch))) * smooth(-0.01, 0.03, p[2] - S.Hips[2]); } taubin(g, 40); }   // no nipples, no pectoral pads: the chest is skin over ribs

  // ---- 3. the concept's skeleton (T-pose, feet on the ground, facing +z, left = +x)
  const H = HOLLOW, T = {};
  const hipY = H.ankle + H.shin + H.thigh;
  for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
    T[`${side}Foot`] = [0.096 * sx, H.ankle, -0.03]; T[`${side}ToeBase`] = [0.104 * sx, 0.03, 0.14]; T[`${side}ToeEnd`] = [0.108 * sx, 0.016, 0.225];
    T[`${side}Leg`] = [0.092 * sx, H.ankle + H.shin, 0.012]; T[`${side}UpLeg`] = [0.086 * sx, hipY, 0.0];
  }
  T.Hips = [0, hipY + 0.035, -0.012];
  const shoulderY = hipY + H.torso - 0.02;                                   // the shoulder line
  T.Spine = [0, T.Hips[1] + 0.11, -0.016]; T.Spine1 = [0, T.Hips[1] + 0.29, -0.024]; T.Spine2 = [0, T.Hips[1] + 0.49, -0.03];
  T.Neck = [0, shoulderY + 0.05, -0.035];
  T.Head = [0, T.Neck[1] + H.neck * 0.95, -0.02]; T.HeadTop = [0, H.height - 0.004, -0.03];
  // the hand: palm and fingers keep MakeHuman's layout, palm a little longer, fingers more than twice as long (concept: fingers ~0.28-0.32 m with the palm)
  const armRot = {};
  for (const [s, side, sx] of [['L', 'Left', 1], ['R', 'Right', -1]]) {
    const A = H.arm[s];
    T[`${side}Shoulder`] = [0.028 * sx, shoulderY - 0.015, 0.035]; T[`${side}Arm`] = [H.shoulderHalf * sx, shoulderY + (s === 'L' ? 0.0 : -0.015), -0.012];   // shoulders ~1.5 cm uneven
    const dir = [sx, 0, 0];
    T[`${side}ForeArm`] = add(T[`${side}Arm`], mulS(dir, A.upper)); T[`${side}Hand`] = add(T[`${side}ForeArm`], mulS(dir, A.fore)); T[`${side}ForeArmTwist`] = add(T[`${side}ForeArm`], mulS(dir, A.fore * 0.5));
    // turn each source arm bone onto the line, parent first (the minimal turn keeps the palm's own roll)
    const sU = norm(sub(S[`${side}ForeArm`], S[`${side}Arm`])), Ru = minRot(sU, dir);
    const sF = mat(Ru, norm(sub(S[`${side}Hand`], S[`${side}ForeArm`]))), Rf = matMul(minRot(sF, dir), Ru);
    const midS = S[`${side}HandMiddle1`], sH = mat(Rf, norm(sub(midS, S[`${side}Hand`]))), Rh = matMul(minRot(sH, dir), Rf);
    armRot[side] = { Ru, Rf, Rh };
    const palmS = len(sub(midS, S[`${side}Hand`])), fingS = len(sub(S[`${side}HandMiddle4`], midS));
    const palmK = (A.hand * 0.38) / palmS, fingK = (A.hand * 0.62) / fingS;
    for (const f of FINGERS) {
      const k1 = f === 'Thumb' ? 1.25 : palmK, kf = f === 'Thumb' ? fingK * 0.72 : fingK;
      let prev = T[`${side}Hand`]; T[`${side}Hand${f}1`] = add(prev, mulS(mat(Rh, sub(S[`${side}Hand${f}1`], S[`${side}Hand`])), k1));
      for (let k = 2; k <= 4; k++) T[`${side}Hand${f}${k}`] = add(T[`${side}Hand${f}${k - 1}`], mulS(mat(Rh, sub(S[`${side}Hand${f}${k}`], S[`${side}Hand${f}${k - 1}`])), kf));
    }
  }

  // ---- per bone: source segment -> target segment (turn, stretch along, thin across)
  const child = {}; for (const [n, p] of BONES) if (p && !child[p]) child[p] = n;
  child.Hips = 'Spine'; child.Spine2 = 'Neck'; for (const side of ['Left', 'Right']) { child[`${side}Hand`] = `${side}HandMiddle1`; child[`${side}ForeArm`] = `${side}Hand`; child[`${side}ForeArmTwist`] = `${side}Hand`; }
  const ACROSS = {   // girth (x, z) against the thinned MakeHuman figure: narrow shoulders, a shallow chest, very thin limbs and neck
    Hips: [0.8, 0.74], Spine: [0.66, 0.6], Spine1: [0.7, 0.66], Spine2: [0.78, 0.74], Neck: [0.62, 0.62], Head: [0.98, 1.06],
    Shoulder: [0.82, 0.82], Arm: [0.8, 0.8], ForeArm: [0.76, 0.76], ForeArmTwist: [0.74, 0.74], Hand: [0.9, 0.86], finger: [0.78, 0.78], thumb: [0.8, 0.8],
    UpLeg: [0.56, 0.56, 0.6, 0.5], Leg: [0.68, 0.68], Foot: [0.86, 0.9], ToeBase: [0.86, 0.9],
  };
  const across = (n) => { const b = n.replace(/^(Left|Right)/, ''); return /Thumb/.test(b) ? ACROSS.thumb : /Hand(Index|Middle|Ring|Pinky)/.test(b) ? ACROSS.finger : ACROSS[b] ?? [1, 1]; };
  const XF = BONES.map(([n]) => {
    if (n === 'HeadTop' || /ToeEnd$|Hand\w+4$/.test(n)) return null;
    const c = child[n] ?? null; const hs = S[n], hT = T[n];
    let ds, dt, R;
    if (c) { ds = sub(S[c], hs); dt = sub(T[c], hT); }
    else { ds = [0, 1, 0]; dt = [0, 1, 0]; }
    const side = /^Left/.test(n) ? 'Left' : /^Right/.test(n) ? 'Right' : null, b = side ? n.slice(side.length) : n;
    if (n === 'Head') { ds = sub(S.HeadTop, hs); dt = sub(T.HeadTop, hT); }
    const Ls = len(ds), Lt = len(dt); const us = norm(ds), ut = norm(dt);
    if (side && /Arm|Hand/.test(b)) { const r = armRot[side]; R = b === 'Arm' ? r.Ru : /^Hand./.test(b) ? r.Rh : b === 'Hand' ? r.Rh : r.Rf; R = matMul(minRot(norm(mat(R, us)), ut), R); }
    else R = minRot(us, ut);
    const [kx, kz, k0, k1] = across(n);
    return { hs, hT, us, R, along: Lt / Ls, kx, kz, k0, k1, Ls, vertical: !side };
  });
  // the trunk (hips to neck) as one smooth field instead of bone by bone: heights remapped through the joints, width and depth eased between them,
  // so nothing folds where the ribs meet the belly (the bones' own turns differ by more than a trunk's radius can take)
  const TRUNK = [['Hips', 0.42, 0.56, 0.36], ['Spine', 0.33, 0.52, 0.26], ['Spine1', 0.58, 0.62, 0.5], ['Spine2', 0.74, 0.7, 0.7], ['Neck', 0.6, 0.6, 0.6], ['Head', 0.6, 0.6, 0.6]];   // [bone, width, depth behind, depth in front]: the belly falls in
  const ctl = TRUNK.map(([n, kx, kz, kf]) => ({ ys: S[n][1], yt: T[n][1], zs: S[n][2], zt: T[n][2], kx, kz, kf }));
  const curve = (y, f) => { // Catmull-Rom through the control points by source height, straight beyond the ends
    const c = ctl, n = c.length; if (y <= c[0].ys) { const s = (f(c[1]) - f(c[0])) / (c[1].ys - c[0].ys); return f(c[0]) + s * (y - c[0].ys); }
    if (y >= c[n - 1].ys) { const s = (f(c[n - 1]) - f(c[n - 2])) / (c[n - 1].ys - c[n - 2].ys); return f(c[n - 1]) + s * (y - c[n - 1].ys); }
    let k = 0; while (y > c[k + 1].ys) k++; const p0 = c[Math.max(0, k - 1)], p1 = c[k], p2 = c[k + 1], p3 = c[Math.min(n - 1, k + 2)], t = (y - p1.ys) / (p2.ys - p1.ys);
    const m1 = (f(p2) - f(p0)) / 2, m2 = (f(p3) - f(p1)) / 2, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * f(p1) + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * f(p2) + (t3 - t2) * m2;
  };
  const trunk = (p) => { const y = p[1], dz = p[2] - curve(y, (c) => c.zs); return [p[0] * curve(y, (c) => c.kx), curve(y, (c) => c.yt), curve(y, (c) => c.zt) + dz * curve(y, dz > 0 ? (c) => c.kf : (c) => c.kz)]; };
  for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck']) XF[BI.get(n)].field = true;
  const xfOf = (bi) => { let i = bi; while (!XF[i]) i = BI.get(BONES[i][1]); return XF[i]; };
  const apply = (x, p) => {
    if (x.field) return trunk(p);
    const u = sub(p, x.hs), a = dot(u, x.us), along = mulS(x.us, a), perp = sub(u, along);
    let q;
    if (x.vertical) q = add(mulS(along, x.along), [perp[0] * x.kx, perp[1] * x.kx, perp[2] * x.kz]);   // torso, neck, head: width and depth apart
    else q = add(mulS(along, x.along), mulS(perp, x.k0 === undefined ? x.kx : x.k0 + (x.k1 - x.k0) * smooth(0, 1, a / x.Ls)));
    return add(x.hT, mat(x.R, q));
  };
  for (let i = 0; i < NV; i++) { let o = [0, 0, 0]; for (const [bi, w] of W[i]) o = add(o, mulS(apply(xfOf(bi), P[i]), w)); P[i] = o; }
  // the front of the pelvis: what is left of the groin stood out in profile; pressed back to the line of the lower belly, eased at the edges
  { let zf = -1; for (const p of P) if (Math.abs(p[0]) < 0.05 && Math.abs(p[1] - (hipY + 0.12)) < 0.02) zf = Math.max(zf, p[2]);
    for (const p of P) { const k = (1 - smooth(0.06, 0.11, Math.abs(p[0]))) * smooth(hipY - 0.3, hipY - 0.2, p[1]) * (1 - smooth(hipY + 0.06, hipY + 0.12, p[1])); if (k > 0 && p[2] > zf - 0.01) p[2] -= k * 0.8 * (p[2] - (zf - 0.01)); }
    const g = new Float64Array(NV); for (let i = 0; i < NV; i++) { const p = P[i]; g[i] = (1 - smooth(0.06, 0.12, Math.abs(p[0]))) * smooth(hipY - 0.34, hipY - 0.26, p[1]) * (1 - smooth(hipY - 0.1, hipY - 0.04, p[1])); } taubin(g, 20); }   // and the fork of the legs smoothed after it

  // ---- 4. the head becomes a skull: every vertex the head carries is drawn onto an elongated, faceless skull shape (no eyes, nose, mouth or ears),
  //         relaxed over it so the eye sockets and ears that fold onto it spread out again, blended into the neck by the head's weight
  const faceMask = skullify(P, adj, (i) => wOf(i, 'Head'), T.Head, H, base.faces.map((f) => f.map(([pi]) => remap.get(pi))));
  // then the skull sits off its neck: turned about the top of the neck and moved sideways
  const pivot = add(T.Head, [0, -0.02, 0]), turn = rotZ(-H.skullTurn);
  for (let i = 0; i < NV; i++) { const w = wOf(i, 'Head'); if (w <= 0) continue; const p = P[i]; const q = add(add(pivot, mat(turn, sub(p, pivot))), [H.skullOffset, 0, 0]); P[i] = add(mulS(p, 1 - w), mulS(q, w)); }

  // ---- the quads, one vertex per (position, uv) pair (glTF needs one uv per vertex)
  let quads = base.faces.map((f) => f.map(([pi, ti]) => [remap.get(pi), ti]));
  let pos = P, uvs = Array.from({ length: base.vt.length / 2 }, (_, i) => [base.vt[i * 2], base.vt[i * 2 + 1]]), wts = W.map((m) => new Map(m)), fm = Array.from(faceMask);
  for (let s = 0; s < subdivide; s++) ({ quads, pos, uvs, wts, fm } = catmullClark(quads, pos, uvs, wts, fm));
  // subdividing pulls the skull in, more where its quads are big than where they are small (the old eye sockets): back onto the skull, so no band shows
  { const hb = BI.get('Head'), back = rotZ(H.skullTurn), c = [T.Head[0], T.Head[1] + 0.085, T.Head[2] + 0.012];
    for (let i = 0; i < pos.length; i++) { const w = smooth(0.25, 0.85, wts[i].get(hb) ?? 0); if (w <= 0) continue;
      const p0 = add(pivot, mat(back, sub(sub(pos[i], [H.skullOffset, 0, 0]), pivot))); const d = norm(sub(p0, c)); const q0 = add(c, mulS(d, skullRadius(d)));
      const q = add(add(pivot, mat(turn, sub(q0, pivot))), [H.skullOffset, 0, 0]); pos[i] = add(mulS(pos[i], 1 - w), mulS(q, w)); } }

  // cavity: front of the chest below the collar bones, pressed in along -z with a soft rim (ribs arch round it: the bake adds them)
  const C = process.env.NOCAV ? { ...H.cavity, deep: 0 } : H.cavity, cy = shoulderY - 0.05 - C.tall / 2, cav = new Float64Array(pos.length);
  const front = (p) => p[2];
  for (let i = 0; i < pos.length; i++) {
    const p = pos[i]; if (p[1] < cy - C.tall || p[1] > cy + C.tall || Math.abs(p[0]) > C.wide * 1.2) continue;
    const ex = (p[0] - 0.008) / (C.wide / 2), ey = (p[1] - cy) / (C.tall / 2), r = Math.hypot(ex, ey);
    if (front(p) < T.Spine2[2] + 0.02) continue;   // only the front of the chest
    const inside = 1 - smooth(0.45, 1.0, r), lip = Math.exp(-((r - 1.1) ** 2) / 0.01) * 0.004;
    const depth = C.deep * inside * (0.75 + 0.25 * (1 - ey * ey)) ** 1.2;
    pos[i] = [p[0] * (1 - 0.12 * inside), p[1], p[2] - depth + lip]; cav[i] = inside;
  }

  // ---- flatten into arrays (corner vertices), bones and weights (best 4)
  const key = new Map(), V = [], UVo = [], J = [], Wt = [], CAV = [], FACE = [];
  const out = new Uint32Array(quads.length * 4);
  quads.forEach((q, qi) => q.forEach(([pi, ti], k) => {
    const kk = pi * 1e7 + ti; let id = key.get(kk);
    if (id === undefined) { id = V.length / 3; key.set(kk, id); const p = pos[pi]; V.push(p[0], p[1], p[2]); UVo.push(uvs[ti][0], 1 - uvs[ti][1]);
      const best = [...wts[pi]].sort((a, b) => b[1] - a[1]).slice(0, 4); const t = best.reduce((s, [, w]) => s + w, 0) || 1; for (let j = 0; j < 4; j++) { J.push(best[j]?.[0] ?? 0); Wt.push((best[j]?.[1] ?? 0) / t); }
      CAV.push(cav[pi]); FACE.push(fm[pi]); }
    out[qi * 4 + k] = id;
  }));
  return { pos: Float32Array.from(V), uv: Float32Array.from(UVo), quads: out, joints: Uint16Array.from(J), weights: Float32Array.from(Wt), bones: BONES, at: BONES.map(([n]) => T[n]), masks: { cavity: Float32Array.from(CAV), face: Float32Array.from(FACE) }, files, shoulderY, cavityY: cy };
}

/** One Catmull-Clark step on an all-quad mesh with face-varying uvs (uvs subdivided linearly), per-vertex weights and a mask averaged. */
function catmullClark(quads, pos, uvs, wts, fm) {
  const NV = pos.length, eKey = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  const edges = new Map();   // key -> { a, b, faces: [] }
  const facePts = quads.map((q) => mulS(q.reduce((s, [pi]) => add(s, pos[pi]), [0, 0, 0]), 1 / 4));
  quads.forEach((q, fi) => q.forEach(([a], k) => { const b = q[(k + 1) % 4][0], kk = eKey(a, b); let e = edges.get(kk); if (!e) edges.set(kk, (e = { a, b, faces: [] })); e.faces.push(fi); }));
  const vFaces = Array.from({ length: NV }, () => []), vEdges = Array.from({ length: NV }, () => []);
  quads.forEach((q, fi) => q.forEach(([pi]) => vFaces[pi].push(fi))); for (const e of edges.values()) { vEdges[e.a].push(e); vEdges[e.b].push(e); }
  const newPos = [...pos.map(() => null)], newW = [], newF = [];
  for (let i = 0; i < NV; i++) {
    const n = vFaces[i].length; if (!n) { newPos[i] = pos[i]; continue; }
    const F = mulS(vFaces[i].reduce((s, f) => add(s, facePts[f]), [0, 0, 0]), 1 / n), Rm = mulS(vEdges[i].reduce((s, e) => add(s, mulS(add(pos[e.a], pos[e.b]), 0.5)), [0, 0, 0]), 1 / vEdges[i].length);
    newPos[i] = mulS(add(add(F, mulS(Rm, 2)), mulS(pos[i], n - 3)), 1 / n);
  }
  const P2 = newPos.slice(), W2 = wts.map((m) => new Map(m)), F2 = fm.slice();
  const mixW = (list) => { const m = new Map(); for (const w of list) for (const [k, v] of w) m.set(k, (m.get(k) ?? 0) + v / list.length); return m; };
  const edgeId = new Map(); for (const [kk, e] of edges) { edgeId.set(kk, P2.length); const fp = e.faces.length === 2 ? mulS(add(facePts[e.faces[0]], facePts[e.faces[1]]), 0.5) : mulS(add(pos[e.a], pos[e.b]), 0.5); P2.push(mulS(add(mulS(add(pos[e.a], pos[e.b]), 0.5), fp), 0.5)); W2.push(mixW([wts[e.a], wts[e.b]])); F2.push((fm[e.a] + fm[e.b]) / 2); }
  const faceId = quads.map((q, fi) => { P2.push(facePts[fi]); W2.push(mixW(q.map(([pi]) => wts[pi]))); F2.push(q.reduce((s, [pi]) => s + fm[pi], 0) / 4); return P2.length - 1; });
  // uvs: corners keep theirs; edge midpoints and face centres per face (so seams stay seams)
  const U2 = uvs.slice(), uvKey = new Map(); const uvId = (u) => { const k = `${u[0].toFixed(6)},${u[1].toFixed(6)}`; let id = uvKey.get(k); if (id === undefined) { id = U2.length; U2.push(u); uvKey.set(k, id); } return id; };
  const out = [];
  quads.forEach((q, fi) => {
    const c = uvId(mulS(q.reduce((s, [, ti]) => [s[0] + uvs[ti][0], s[1] + uvs[ti][1], 0], [0, 0, 0]), 0.25));
    const mid = (k) => { const [a, ta] = q[k], [b, tb] = q[(k + 1) % 4]; return [edgeId.get(eKey(a, b)), uvId([(uvs[ta][0] + uvs[tb][0]) / 2, (uvs[ta][1] + uvs[tb][1]) / 2])]; };
    for (let k = 0; k < 4; k++) out.push([q[k], mid(k), [faceId[fi], c], mid((k + 3) % 4)]);
  });
  return { quads: out, pos: P2, uvs: U2, wts: W2, fm: F2 };
}

/** The skull's surface: distance from its centre along unit direction d (head frame: x left, y up, z forward). A tall egg, wider at the crown and the back,
 * narrowing to a small rounded jaw, the front flattened and a little boxy (exponent > 2), shallow hollows at the temples. No features. */
function skullRadius(d) {
  const up = d[1], relu = (x) => (x + Math.sqrt(x * x + 0.06)) / 2 - 0.1225;   // a soft max(0, x): a hard one drew a crease across the face where up = 0
  const ax = 0.073 + 0.006 * up - 0.012 * Math.max(0, relu(-up)) ** 1.5;            // wider at the crown, narrow jaw
  const ay = 0.175 + 0.03 * smooth(-0.35, 0.35, up);                             // crown higher above the centre than the jaw below it (eased: a hard switch drew a crease across the face)
  const front = smooth(-0.3, 0.3, d[2]), az = (0.084 - 0.02 * relu(-up)) * front + (0.102 + 0.012 * relu(up)) * (1 - front);   // flat front, long back of the skull (eased round the sides)
  const n = 2.35;
  let r = 1 / (Math.abs(d[0] / ax) ** n + Math.abs(d[1] / ay) ** n + Math.abs(d[2] / az) ** n) ** (1 / n);
  const temple = Math.exp(-((Math.abs(d[0]) - 0.72) ** 2) / 0.02 - ((up - 0.18) ** 2) / 0.03) * smooth(-0.35, -0.05, d[2]);
  return r * (1 - 0.05 * temple);
}
function skullify(P, adj, headW, at, H, faces) {
  const NV = P.length, c = [at[0], at[1] + 0.085, at[2] + 0.012], sel = new Float64Array(NV), face = new Float64Array(NV);
  for (let i = 0; i < NV; i++) sel[i] = smooth(0.25, 0.85, headW(i));
  const onSkull = (p) => { const d = norm(sub(p, c)); return add(c, mulS(d, skullRadius(d))); };
  const orig = P.map((p) => p.slice());
  for (let i = 0; i < NV; i++) if (sel[i] > 0) P[i] = add(mulS(orig[i], 1 - sel[i]), mulS(onSkull(orig[i]), sel[i]));
  // relax: move each head vertex toward its neighbours' centre, then back onto the skull (untangles what folded: sockets, ears, nostrils)
  for (let it = 0; it < 140; it++) {
    const nx = P.map((p, i) => { if (sel[i] <= 0) return p; let s = [0, 0, 0]; for (const j of adj[i]) s = add(s, P[j]); s = mulS(s, 1 / adj[i].length); const q = add(p, mulS(sub(s, p), 0.5)); return sel[i] >= 0.999 ? onSkull(q) : add(mulS(q, 1 - sel[i]), mulS(onSkull(q), sel[i])); });
    for (let i = 0; i < NV; i++) P[i] = nx[i];
  }
  // what still faces into the skull (eyelids and lips turned inside out) is pulled out by its neighbours until nothing does
  for (let round = 0; round < 400; round++) {
    const bad = new Set();
    for (const f of faces) { if (!f.some((i) => sel[i] > 0.5)) continue; const n = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])); const m = mulS(f.reduce((s, i) => add(s, P[i]), [0, 0, 0]), 1 / f.length); if (dot(norm(n), norm(sub(m, c))) <= 0.55) for (const i of f) bad.add(i); }   // inside out, or folded steeply against the skull (the eye sockets): a dent
    if (!bad.size) break; const grow = new Set(bad); for (const i of bad) for (const j of adj[i]) grow.add(j);
    for (const i of grow) { if (sel[i] <= 0) continue; let s = [0, 0, 0]; for (const j of adj[i]) s = add(s, P[j]); s = mulS(s, 1 / adj[i].length); P[i] = onSkull(s); }
  }
  // the one feature: a faint recess on the lower face, a little off the middle (HOLLOW_CONCEPT section 4)
  for (let i = 0; i < NV; i++) { if (sel[i] <= 0) continue; const d = norm(sub(P[i], c)); if (d[2] < 0.5) continue; const e = Math.exp(-((d[0] - 0.04) ** 2) / 0.05 - ((d[1] + 0.6) ** 2) / 0.012);   // wide and shallow, where a mouth would be: a soft hollow, not a pit
    face[i] = e; }   // the recess is a darker tone only (the bake's face mask): pressed into the mesh it read as a dent
  return Array.from(face);
}
