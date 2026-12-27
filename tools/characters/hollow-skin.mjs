/**
 * The Hollow's skin, baked from code (no photo textures): base colour, tangent-space normal and roughness maps over the MakeHuman uv layout.
 * Every texel is a point on the body (its bind-pose position), so the patterns run across uv seams without a break. What is drawn:
 *   - the bones under the skin (HOLLOW_CONCEPT section 4, "skin-over-bone"): ribs that slope down to the front and arch round the chest cavity,
 *     collar bones, the spine's knuckles, the hip crests, knees, elbows, knuckles of the hands, the skull's brow and temples
 *   - dry, matte, ash-grey skin: fine creases along the limbs, pores, a craquelure of dry skin, uneven tone, dust; lighter on the bone, darker in the hollows
 *   - the cavity: matte near-black inside, no glow
 * Height is turned into the normal by finite differences along each texel's tangent frame (the uv gradients, as three.js's derivative tangents use).
 */
import sharp from 'sharp';

// ------------------------------------------------------------------------------------------------ 3-D simplex noise (Gustavson), deterministic
const perm = new Uint8Array(512); { let s = 1337; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const G3 = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1];
function noise(x, y, z) {
  const F = 1 / 3, G = 1 / 6, s = (x + y + z) * F, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s), t = (i + j + k) * G;
  const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t; let i1, j1, k1, i2, j2, k2;
  if (x0 >= y0) { if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; } else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; } else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; } }
  else { if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; } else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; } else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; } }
  const c = [[x0, y0, z0, 0, 0, 0], [x0 - i1 + G, y0 - j1 + G, z0 - k1 + G, i1, j1, k1], [x0 - i2 + 2 * G, y0 - j2 + 2 * G, z0 - k2 + 2 * G, i2, j2, k2], [x0 - 1 + 3 * G, y0 - 1 + 3 * G, z0 - 1 + 3 * G, 1, 1, 1]];
  let n = 0; const ii = i & 255, jj = j & 255, kk = k & 255;
  for (const [a, b, d, oi, oj, ok] of c) { let tt = 0.6 - a * a - b * b - d * d; if (tt < 0) continue; const g = (perm[ii + oi + perm[jj + oj + perm[kk + ok]]] % 12) * 3; tt *= tt; n += tt * tt * (G3[g] * a + G3[g + 1] * b + G3[g + 2] * d); }
  return 32 * n;
}
const fbm = (x, y, z, oct, lac = 2.03, gain = 0.5) => { let s = 0, a = 1, f = 1, t = 0; for (let o = 0; o < oct; o++) { s += a * noise(x * f, y * f, z * f); t += a; a *= gain; f *= lac; } return s / t; };
/** cell edges (dry skin's craquelure): 0 on an edge, 1 inside a cell */
function cells(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let d1 = 9, d2 = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const h = perm[(perm[(perm[(ix + a) & 255] + iy + b) & 255] + iz + c) & 255];
    const px = ix + a + (h & 15) / 15, py = iy + b + ((h >> 4) & 15) / 15, pz = iz + c + perm[(h + 7) & 255] / 255; const d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return Math.sqrt(d2) - Math.sqrt(d1);
}
const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const gauss = (d2, r) => Math.exp(-d2 / (r * r));

/** The body's height field (metres above the mesh) and its tone hints at a bind-pose point. `ctx` holds the skeleton. Returns [h, bone, hollow]. */
function surface(px, py, pz, ctx, cav) {
  const J = ctx.J; let h = 0, bone = 0;
  // fine skin: pores, creases along the limbs (stretched noise), dry-skin craquelure, a slow uneven lumpiness of skin on bone
  const pore = noise(px * 900, py * 900, pz * 900); h += 0.00005 * pore;
  const along = ctx.limbAxis(px, py, pz);   // unit axis of the limb here (or null on the trunk)
  if (along) { const [ax, ay, az] = along; const t = px * ax + py * ay + pz * az; h += 0.00022 * noise(px * 60 - ax * t * 60 * 0.8, py * 60 - ay * t * 60 * 0.8, pz * 60 - az * t * 60 * 0.8) * (0.5 + 0.5 * noise(px * 9, py * 9, pz * 9)); }
  const crack = cells(px * 160, py * 160, pz * 160); h -= 0.00007 * (1 - sstep(0.0, 0.12, crack));
  h += 0.0009 * fbm(px * 11, py * 11, pz * 11, 3);
  // ribs: ten of them, sloping down toward the front; they show most on the sides and front, least on the back; none on the breastbone strip or in the cavity
  const T = ctx.trunk; if (py > T.ribLow - 0.1 && py < T.ribTop + 0.05 && Math.abs(px) < 0.2) {
    const dx = px, dz = pz - T.z, th = Math.atan2(dx, dz), front = Math.cos(th);   // th = 0: front
    const yb = py + 0.11 * (1 + front) / 2;                                          // the rib's height at the back
    const ph = (T.ribTop - yb) / T.ribGap, k = Math.floor(ph), f = ph - k;
    {
      const ridge = Math.exp(-((f - 0.5) ** 2) / 0.045) - 0.35;
      const fade = sstep(-0.6, 0.4, ph) * (1 - sstep(9.4, 10.2, ph)) * sstep(T.ribLow - 0.04, T.ribLow + 0.03, py - 0.02 * front) * (1 - sstep(T.ribTop - 0.02, T.ribTop + 0.02, py)) * (0.35 + 0.65 * sstep(-0.7, -0.1, front)) * sstep(0.012, 0.03, Math.abs(dx) + (front < 0.6 ? 1 : 0)) * (1 - 0.9 * cav);
      const rimBoost = 1 + 1.2 * cav * (1 - cav) * 4;
      h += 0.0034 * ridge * fade * rimBoost * (1 - 0.15 * Math.min(9, Math.max(0, k)) / 9); bone += Math.max(0, ridge) * fade;
    }
  }
  // the belly falls in under the ribs (a starved body: the costal margin stands over a hollow)
  if (pz > T.z && py > T.hips + 0.08 && py < T.ribLow + 0.02) { const u = (py - T.hips - 0.08) / (T.ribLow + 0.02 - T.hips - 0.08); h -= 0.004 * Math.sin(Math.PI * u) * gauss(px * px, 0.07); }
  // collar bones: from the breastbone's top to each shoulder
  for (const s of [1, -1]) { const a = J[s > 0 ? 'LeftShoulder' : 'RightShoulder'], b = J[s > 0 ? 'LeftArm' : 'RightArm']; const d = segDist2(px, py, pz, a[0], a[1] + 0.01, a[2] + 0.035, b[0] * 0.92, b[1] + 0.025, b[2] + 0.02); const g = gauss(d, 0.011); h += 0.004 * g; bone += g; }
  // the spine's knuckles down the middle of the back
  if (pz < T.z - 0.02 && Math.abs(px) < 0.03 && py > T.hips && py < T.neck) { const g = gauss(px * px, 0.011); const v = 0.5 + 0.5 * Math.cos((py - T.hips) / 0.034 * Math.PI * 2); h += 0.0028 * g * v; bone += g * v; }
  // the neck's two cords (sternocleidomastoid) from behind the skull to the top of the breastbone, standing out of a neck with no fat on it
  for (const s of [1, -1]) { const d = segDist2(px, py, pz, J.Head[0] + 0.03 * s, J.Head[1] - 0.01, J.Head[2] - 0.005, J.Neck[0] + 0.01 * s, J.Neck[1] - 0.03, J.Neck[2] + 0.03); const g = gauss(d, 0.006); h += 0.0022 * g; bone += 0.5 * g; }
  // the groin's V: a groove from each hip bone's front down toward the fork of the legs (inguinal line), under a lower belly that has fallen in
  for (const s of [1, -1]) { const d = segDist2(px, py, pz, 0.095 * s, T.hips + 0.04, T.z + 0.05, 0.03 * s, T.hips - 0.12, T.z + 0.045); h -= 0.0024 * gauss(d, 0.006); }
  if (pz > T.z && py > T.hips - 0.06 && py < T.hips + 0.12) h -= 0.0015 * gauss(px * px, 0.05) * gauss((py - T.hips - 0.03) ** 2, 0.06);
  // a starved belly (scaphoid): the costal margin's edge where the ribs stop, a groove down the middle (linea alba), all of it fallen in under the ribs
  for (const s of [1, -1]) { const d = segDist2(px, py, pz, 0.008 * s, T.ribLow + 0.07, T.z + 0.06, 0.1 * s, T.ribLow - 0.03, T.z + 0.03); const g = gauss(d, 0.008); h += 0.003 * g; bone += 0.6 * g; }
  if (pz > T.z && py > T.hips + 0.02 && py < T.ribLow + 0.06) h -= 0.0016 * gauss(px * px, 0.007) * sstep(T.hips + 0.02, T.hips + 0.1, py) * (1 - sstep(T.ribLow, T.ribLow + 0.06, py));
  // hip crests
  for (const s of [1, -1]) { const d = segDist2(px, py, pz, 0.075 * s, T.hips + 0.13, T.z + 0.03, 0.11 * s, T.hips + 0.06, T.z + 0.055); const g = gauss(d, 0.014); h += 0.0055 * g; bone += g; }
  // knees, elbows, knuckles, wrists, ankles: bone close under the skin
  for (const [name, off, r, amp] of ctx.knobs) { const p = J[name]; const d = (px - p[0] - off[0]) ** 2 + (py - p[1] - off[1]) ** 2 + (pz - p[2] - off[2]) ** 2; const g = gauss(d, r); h += amp * g; bone += g; }
  // the skull: a faint brow and the temples' hollows, bone lumpiness
  if (py > J.Head[1] - 0.1) { h += 0.0012 * fbm(px * 25, py * 25, pz * 25, 2); bone += 0.6 * sstep(J.Head[1] - 0.05, J.Head[1] + 0.02, py); }
  return [h, Math.min(1, bone)];
}
function segDist2(px, py, pz, ax, ay, az, bx, by, bz) { const vx = bx - ax, vy = by - ay, vz = bz - az, wx = px - ax, wy = py - ay, wz = pz - az; const t = Math.max(0, Math.min(1, (wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz))); return (wx - t * vx) ** 2 + (wy - t * vy) ** 2 + (wz - t * vz) ** 2; }

/**
 * Bake. pos/nrm/uv: per vertex (uv in glTF orientation), index: triangles, masks.cavity/face per vertex, at/bones: the skeleton. Returns { base, normal, mr } as image buffers.
 */
export async function bakeSkin({ pos, nrm, uv, index, masks, at, bones, size = 2048, curvature = null }) {
  const J = Object.fromEntries(bones.map(([n], i) => [n, at[i]]));
  const trunk = { z: J.Spine2[2] + 0.01, hips: J.Hips[1], neck: J.Neck[1], ribTop: J.Spine2[1] + 0.1, ribLow: J.Spine1[1] - 0.02, ribGap: 0.031 };
  const limbs = []; for (const s of ['Left', 'Right']) limbs.push([`${s}Arm`, `${s}ForeArm`], [`${s}ForeArm`, `${s}Hand`], [`${s}UpLeg`, `${s}Leg`], [`${s}Leg`, `${s}Foot`]); limbs.push(['Neck', 'Head']);
  const limbAxis = (px, py, pz) => { let best = 0.0049, ax = null; for (const [a, b] of limbs) { const A = J[a], B = J[b]; const d = segDist2(px, py, pz, A[0], A[1], A[2], B[0], B[1], B[2]); if (d < best) { best = d; const l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); ax = [(B[0] - A[0]) / l, (B[1] - A[1]) / l, (B[2] - A[2]) / l]; } } return ax; };
  const knobs = [];
  for (const s of ['Left', 'Right']) {
    const sx = s === 'Left' ? 1 : -1;
    knobs.push([`${s}Leg`, [0, 0.01, 0.045], 0.026, 0.005], [`${s}Leg`, [0, -0.05, 0.03], 0.018, 0.0022], [`${s}ForeArm`, [0, 0, -0.03], 0.02, 0.004], [`${s}Hand`, [0, 0.015, 0], 0.012, 0.0018], [`${s}Foot`, [0.03 * sx, 0, 0], 0.014, 0.0025], [`${s}Foot`, [-0.03 * sx, 0, 0], 0.014, 0.0022]);
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) knobs.push([`${s}Hand${f}${k}`, [0, 0.008, 0], 0.008, 0.0016]);
  }
  const ctx = { J, trunk, limbAxis, knobs };
  const W = size, H = size, N = W * H;
  const base = new Uint8Array(N * 3), nmap = new Uint8Array(N * 3), mr = new Uint8Array(N * 3), cover = new Uint8Array(N);
  const toSRGB = (l) => Math.round(255 * Math.min(1, Math.max(0, l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)));
  const lin = (s) => ((s / 255) <= 0.04045 ? s / 255 / 12.92 : ((s / 255 + 0.055) / 1.055) ** 2.4);
  const ASH = [lin(128), lin(124), lin(119)], VOID = [lin(17), lin(15), lin(14)];
  const eps = 0.0005;
  for (let t = 0; t < index.length; t += 3) {
    const ia = index[t], ib = index[t + 1], ic = index[t + 2];
    const ua = uv[ia * 2] * W, va = uv[ia * 2 + 1] * H, ub = uv[ib * 2] * W, vb = uv[ib * 2 + 1] * H, uc = uv[ic * 2] * W, vc = uv[ic * 2 + 1] * H;
    const det = (ub - ua) * (vc - va) - (uc - ua) * (vb - va); if (Math.abs(det) < 1e-9) continue;
    // tangent frame from the uv gradients (dP/du, dP/dv), as the shader derives it
    const e1 = [pos[ib * 3] - pos[ia * 3], pos[ib * 3 + 1] - pos[ia * 3 + 1], pos[ib * 3 + 2] - pos[ia * 3 + 2]], e2 = [pos[ic * 3] - pos[ia * 3], pos[ic * 3 + 1] - pos[ia * 3 + 1], pos[ic * 3 + 2] - pos[ia * 3 + 2]];
    const du1 = (ub - ua) / W, dv1 = (vb - va) / H, du2 = (uc - ua) / W, dv2 = (vc - va) / H, r = 1 / (du1 * dv2 - du2 * dv1);
    const Tu = [(e1[0] * dv2 - e2[0] * dv1) * r, (e1[1] * dv2 - e2[1] * dv1) * r, (e1[2] * dv2 - e2[2] * dv1) * r], Bv = [(e2[0] * du1 - e1[0] * du2) * r, (e2[1] * du1 - e1[1] * du2) * r, (e2[2] * du1 - e1[2] * du2) * r];
    const x0 = Math.max(0, Math.floor(Math.min(ua, ub, uc))), x1 = Math.min(W - 1, Math.ceil(Math.max(ua, ub, uc))), y0 = Math.max(0, Math.floor(Math.min(va, vb, vc))), y1 = Math.min(H - 1, Math.ceil(Math.max(va, vb, vc)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px2 = x + 0.5, py2 = y + 0.5;
      let w1 = ((ub - px2) * (vc - py2) - (uc - px2) * (vb - py2)) / det, w2 = ((uc - px2) * (va - py2) - (ua - px2) * (vc - py2)) / det, w3 = 1 - w1 - w2;
      if (w1 < -0.02 || w2 < -0.02 || w3 < -0.02) continue; const o = y * W + x; if (cover[o] === 2) continue;
      if (w1 < 0 || w2 < 0 || w3 < 0) { if (cover[o]) continue; } // a texel just outside: only if nothing better covers it
      const P = [0, 1, 2].map((c) => pos[ia * 3 + c] * w1 + pos[ib * 3 + c] * w2 + pos[ic * 3 + c] * w3);
      let n = [0, 1, 2].map((c) => nrm[ia * 3 + c] * w1 + nrm[ib * 3 + c] * w2 + nrm[ic * 3 + c] * w3); const nl = Math.hypot(...n); n = n.map((v) => v / nl);
      const cav = masks.cavity[ia] * w1 + masks.cavity[ib] * w2 + masks.cavity[ic] * w3, face = masks.face[ia] * w1 + masks.face[ib] * w2 + masks.face[ic] * w3;
      const cf = curvature ? curvature.fine[ia] * w1 + curvature.fine[ib] * w2 + curvature.fine[ic] * w3 : 0, cb = curvature ? curvature.broad[ia] * w1 + curvature.broad[ib] * w2 + curvature.broad[ic] * w3 : 0;
      // frame: T and B projected onto the tangent plane, normalised
      const proj = (v) => { const d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; const q = [v[0] - d * n[0], v[1] - d * n[1], v[2] - d * n[2]]; const l = Math.hypot(...q) || 1; return q.map((c) => c / l); };
      const Tt = proj(Tu), Bt = proj(Bv);
      const [h0, bone] = surface(P[0], P[1], P[2], ctx, cav);
      const [hx] = surface(P[0] + Tt[0] * eps, P[1] + Tt[1] * eps, P[2] + Tt[2] * eps, ctx, cav), [hy] = surface(P[0] + Bt[0] * eps, P[1] + Bt[1] * eps, P[2] + Bt[2] * eps, ctx, cav);
      const gx = (hx - h0) / eps, gy = (hy - h0) / eps; const nz = 1 / Math.hypot(gx, gy, 1);
      nmap[o * 3] = Math.round((-gx * nz * 0.5 + 0.5) * 255); nmap[o * 3 + 1] = Math.round((gy * nz * 0.5 + 0.5) * 255);   // glTF: green is +Y "up the image", against dP/dv (GLTFLoader flips normalScale.y for derivative tangents) nmap[o * 3 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      // tone: ash grey, lighter on bone and on what stands up, darker in grooves; mottled; dust in the creases; darker grime toward hands and feet; the cavity's void
      const mott = fbm(P[0] * 7, P[1] * 7, P[2] * 7, 3), fine = noise(P[0] * 260, P[1] * 260, P[2] * 260);
      let k = 1 + 0.07 * mott + 0.05 * bone + 60 * h0 - 0.02 * Math.abs(fine);
      // cavity and curvature (as a texture artist's generators give them): the big folds (armpits, the fork of the legs, under the ribs) and the small
      // ones (between tendons, round the knuckles) darker, dust settled in them; what stands out caught by light, rubbed a little paler
      const fold = sstep(0, 9, cb) * 0.32 + sstep(2, 16, cf - cb) * 0.22, edge = sstep(6, 30, cb - cf) * 0.07;
      k *= (1 - fold) * (1 + edge);
      // veins: a few faint, cold, branching lines under the thin skin of the limbs and the neck (ridged noise along the limb), none on the skull
      const vein = ctx.limbAxis(P[0], P[1], P[2]) ? Math.pow(Math.max(0, 1 - Math.abs(noise(P[0] * 22 + 3.1, P[1] * 5, P[2] * 22 - 1.7)) * 9), 3) * sstep(0.2, 0.7, fbm(P[0] * 4, P[1] * 4, P[2] * 4, 2) + 0.5) : 0;
      const grime = (1 - sstep(0.06, 0.45, P[1])) * 0.28 + sstep(1.35, 1.8, Math.abs(P[0])) * 0.18;     // feet, and the hands at the ends of the T-pose arms
      k *= 1 - grime * (0.6 + 0.4 * fbm(P[0] * 18, P[1] * 18, P[2] * 18, 2));
      const hue = 0.012 * fbm(P[0] * 3 + 7, P[1] * 3, P[2] * 3, 2);    // a little warm or cold, here and there
      const cv = sstep(0.25, 1.0, cav) ** 1.4, fc = sstep(0.2, 0.9, face) * 0.45;
      const col = [0, 1, 2].map((c) => { const ash = ASH[c] * k * (1 + (c === 0 ? hue : c === 2 ? -hue : 0)) * (1 - vein * (c === 2 ? 0.08 : 0.16)); const v = ash * (1 - cv) + VOID[c] * cv * (0.85 + 0.3 * fine * 0.5); return v * (1 - fc * 0.7); });
      base[o * 3] = toSRGB(col[0]); base[o * 3 + 1] = toSRGB(col[1]); base[o * 3 + 2] = toSRGB(col[2]);
      const rough = Math.min(0.95, Math.max(0.5, 0.76 + 0.05 * noise(P[0] * 40, P[1] * 40, P[2] * 40) - 0.06 * bone - 0.05 * edge / 0.07 + 0.08 * fold + 0.1 * cv));   // dull in the dusty folds, a dull sheen where skin is stretched over bone
      mr[o * 3] = 255; mr[o * 3 + 1] = Math.round(rough * 255); mr[o * 3 + 2] = 0;     // glTF: G = roughness, B = metalness
      cover[o] = w1 >= 0 && w2 >= 0 && w3 >= 0 ? 2 : 1;
    }
  }
  // pad the islands (so mip-maps do not bleed the background into the seams)
  for (let pass = 0; pass < 10; pass++) { const nx = cover.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (cover[o]) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const q = yy * W + xx; if (!cover[q]) continue; for (let c = 0; c < 3; c++) { base[o * 3 + c] = base[q * 3 + c]; nmap[o * 3 + c] = nmap[q * 3 + c]; mr[o * 3 + c] = mr[q * 3 + c]; } nx[o] = 1; break; } } cover.set(nx); }
  for (let o = 0; o < N; o++) if (!cover[o]) { base.set([90, 88, 85], o * 3); nmap.set([128, 128, 255], o * 3); mr.set([255, 194, 0], o * 3); }
  const img = (buf) => sharp(Buffer.from(buf), { raw: { width: W, height: H, channels: 3 } });
  return { base: await img(base).jpeg({ quality: 90 }).toBuffer(), normal: await img(nmap).png({ compressionLevel: 9 }).toBuffer(), mr: await img(mr).jpeg({ quality: 92 }).toBuffer() };
}
