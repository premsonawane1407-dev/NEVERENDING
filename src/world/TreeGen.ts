import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, MeshStandardMaterial, NoColorSpace,
  Quaternion, RGBADepthPacking, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShaderChunk, UnsignedByteType, Vector3, type Texture,
} from 'three';
import { mulberry32 } from '../core/Rng';
import { patchMaterial } from './materials';

/**
 * Procedural broadleaf trees and shrubs (replaces the low-poly "Small Trees" model, which fell apart up close).
 *  - branches are smooth tapered tubes (parallel-transport frames, no twisting), with trunk flare and child radii matched to the parent,
 *  - foliage is alpha-tested leaf-clump cards whose normals point away from the crown centre, so a crown shades like a volume instead of going black,
 *  - everything is deterministic per seed; one bark mesh + one leaf mesh per variant, instanced by the caller.
 */
/** `far`: distance version for the city's tree LOD (1: fewer tube sides, no twig tubes; 2: trunk and scaffold limbs only; the leaf cards stay). */
export interface TreeOpts { height: number; leafiness: number; trunkR: number; spread: number; lean: number; autumn: number; far?: 1 | 2 }
export interface TreeParts { bark: BufferGeometry; leaves: BufferGeometry; height: number; radius: number }

class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  get n(): number { return this.pos.length / 3; }
  geometry(withColor: boolean): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (withColor) g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx); return g;
  }
}

interface Frame { t: Vector3; n: Vector3; b: Vector3 }
function frames(pts: Vector3[]): Frame[] {
  const out: Frame[] = []; const q = new Quaternion(); let n = new Vector3(); let prevT = new Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)] as Vector3, b = pts[Math.min(pts.length - 1, i + 1)] as Vector3;
    const t = b.clone().sub(a).normalize();
    if (i === 0) { n = new Vector3().crossVectors(t, Math.abs(t.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize(); }
    else { q.setFromUnitVectors(prevT, t); n = n.clone().applyQuaternion(q); n.sub(t.clone().multiplyScalar(n.dot(t))).normalize(); }
    out.push({ t, n: n.clone(), b: new Vector3().crossVectors(t, n).normalize() }); prevT = t;
  }
  return out;
}

/** Tapered tube along `pts`; the last ring closes to a point so branch ends are never open. */
function tube(buf: Buf, pts: Vector3[], radii: number[], sides: number, vPerMetre: number): void {
  const fr = frames(pts); const base = buf.n; let v = 0;
  const last = pts[pts.length - 1] as Vector3, lt = (fr[fr.length - 1] as Frame).t;
  const P = pts.concat([last.clone().add(lt.clone().multiplyScalar((radii[radii.length - 1] as number) * 0.8))]);
  const R = radii.concat([0]); const F = fr.concat([fr[fr.length - 1] as Frame]);
  for (let i = 0; i < P.length; i++) {
    if (i > 0) v += (P[i] as Vector3).distanceTo(P[i - 1] as Vector3) * vPerMetre;
    const f = F[i] as Frame, r = R[i] as number, p = P[i] as Vector3;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2; const c = Math.cos(a), s = Math.sin(a);
      const nx = f.n.x * c + f.b.x * s, ny = f.n.y * c + f.b.y * s, nz = f.n.z * c + f.b.z * s;
      buf.pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); buf.nor.push(nx, ny, nz); buf.uv.push((j / sides) * 2, v); buf.col.push(1, 1, 1);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
    buf.idx.push(a, c, b, b, c, d);
  }
}

interface Branch { pts: Vector3[]; radii: number[]; level: number }

export function buildTree(seed: number, o: TreeOpts): TreeParts {
  const rnd = mulberry32(seed); const H = o.height;
  const branches: Branch[] = [];
  const up = new Vector3(0, 1, 0);
  const perp = (d: Vector3): [Vector3, Vector3] => { const a = new Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : up).normalize(); return [a, new Vector3().crossVectors(d, a).normalize()]; };
  const tilted = (d: Vector3, tilt: number, az: number): Vector3 => { const [a, b] = perp(d); return d.clone().multiplyScalar(Math.cos(tilt)).add(a.multiplyScalar(Math.sin(tilt) * Math.cos(az))).add(b.multiplyScalar(Math.sin(tilt) * Math.sin(az))).normalize(); };

  const grow = (p0: Vector3, dir: Vector3, len: number, r0: number, level: number): Branch => {
    const step = level === 0 ? 0.55 : level === 1 ? 0.5 : level === 2 ? 0.5 : 0.55;
    const segs = Math.max(3, Math.ceil(len / step)); const pts = [p0.clone()]; const radii: number[] = [];
    const d = dir.clone(); const curl = level === 0 ? 0.05 : 0.11 + level * 0.03; const phototropism = level === 0 ? 0.0 : level === 1 ? 0.06 : 0.02; const droop = level >= 3 ? 0.05 : 0;
    for (let i = 1; i <= segs; i++) {
      d.x += (rnd() - 0.5) * curl * 2; d.z += (rnd() - 0.5) * curl * 2; d.y += phototropism - droop * (i / segs); d.normalize();
      pts.push((pts[i - 1] as Vector3).clone().add(d.clone().multiplyScalar(len / segs)));
    }
    for (let i = 0; i <= segs; i++) {
      const t = i / segs; let r = r0 * (1 - t * (level === 0 ? 0.62 : 0.78));
      if (level === 0) { const h = (pts[i] as Vector3).y - p0.y; r *= 1 + 0.85 * Math.exp(-h / 0.45); }            // root flare
      radii.push(Math.max(r, 0.006));
    }
    const b = { pts, radii, level }; branches.push(b); return b;
  };
  const at = (b: Branch, t: number): { p: Vector3; r: number; d: Vector3 } => {
    const f = Math.min(b.pts.length - 1.001, t * (b.pts.length - 1)); const i = Math.floor(f), k = f - i;
    const p = (b.pts[i] as Vector3).clone().lerp(b.pts[i + 1] as Vector3, k);
    return { p, r: (b.radii[i] as number) * (1 - k) + (b.radii[i + 1] as number) * k, d: (b.pts[i + 1] as Vector3).clone().sub(b.pts[i] as Vector3).normalize() };
  };

  const lean = new Vector3((rnd() - 0.5) * o.lean, 1, (rnd() - 0.5) * o.lean).normalize();
  const trunkH = H * (0.34 + rnd() * 0.08);
  const trunk = grow(new Vector3(0, 0, 0), lean, trunkH, o.trunkR, 0);
  const golden = 2.399963; let az0 = rnd() * 6.28;
  // scaffold limbs from the upper trunk + two leaders from its top
  const nScaf = 5 + Math.floor(rnd() * 3);
  const scaf: Branch[] = [];
  for (let i = 0; i < nScaf; i++) {
    const t = 0.52 + 0.48 * (i / nScaf) + rnd() * 0.04; const s = at(trunk, Math.min(t, 0.99));
    const tilt = 0.75 + rnd() * 0.45 - t * 0.35; const len = H * (0.34 - 0.10 * (t - 0.5)) * o.spread * (0.85 + rnd() * 0.3);
    scaf.push(grow(s.p, tilted(s.d, tilt, az0 += golden), len, s.r * 0.62, 1));
  }
  for (let i = 0; i < 2; i++) { const s = at(trunk, 1); scaf.push(grow(s.p, tilted(s.d, 0.30 + rnd() * 0.25, az0 += golden), H * 0.40 * o.spread, s.r * 0.70, 1)); }
  const lvl2: Branch[] = [], lvl3: Branch[] = [];
  for (const sc of scaf) {
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const t = 0.28 + 0.68 * (i / n) + rnd() * 0.05; const s = at(sc, t);
      lvl2.push(grow(s.p, tilted(s.d, 0.55 + rnd() * 0.55, az0 += golden), (sc.pts.length * 0.32) * (1 - t * 0.55) * (0.8 + rnd() * 0.5) + 0.7, s.r * 0.66, 2));
    }
  }
  for (const b2 of lvl2) {
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) { const t = 0.25 + 0.7 * (i / n) + rnd() * 0.05; const s = at(b2, t); lvl3.push(grow(s.p, tilted(s.d, 0.5 + rnd() * 0.7, az0 += golden), 0.55 + rnd() * 0.9, Math.max(s.r * 0.6, 0.012), 3)); }
  }
  const bark = new Buf();
  for (const b of branches) { if (o.far && b.level >= (o.far === 2 ? 2 : 3)) continue; tube(bark, b.pts, b.radii, o.far ? (b.level === 0 ? (o.far === 2 ? 5 : 6) : b.level === 1 ? (o.far === 2 ? 3 : 4) : 3) : b.level === 0 ? 9 : b.level === 1 ? 6 : b.level === 2 ? 4 : 3, 0.9); }

  // crown extents (for leaf normals + reporting)
  let maxR = 0, top = 0; for (const b of branches) for (const p of b.pts) { maxR = Math.max(maxR, Math.hypot(p.x, p.z)); top = Math.max(top, p.y); }
  const crown = new Vector3(0, trunkH + (top - trunkH) * 0.5, 0);
  const leaves = new Buf();
  const palette = leafPalette(o.autumn);
  const addCard = (c: Vector3, size: number, tint: Color): void => {
    const nrm = c.clone().sub(crown); nrm.y = nrm.y * 0.6 + 0.35; nrm.normalize(); // outward + a little up (sky light)
    const [a, b] = perp(nrm); const ang = rnd() * Math.PI * 2; const ca = Math.cos(ang), sa = Math.sin(ang);
    const u = a.clone().multiplyScalar(ca).add(b.clone().multiplyScalar(sa)).multiplyScalar(size / 2), w = b.clone().multiplyScalar(ca).sub(a.clone().multiplyScalar(sa)).multiplyScalar(size / 2);
    // jitter the card plane so clumps do not all face the same way
    u.add(nrm.clone().multiplyScalar((rnd() - 0.5) * size * 0.5));
    const base = leaves.n; const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [cx, cy] of corners) { const p = c.clone().add(u.clone().multiplyScalar(cx)).add(w.clone().multiplyScalar(cy)); leaves.pos.push(p.x, p.y, p.z); leaves.nor.push(nrm.x, nrm.y, nrm.z); leaves.uv.push((cx + 1) / 2, (cy + 1) / 2); leaves.col.push(tint.r, tint.g, tint.b); }
    leaves.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const tintFor = (): Color => { const c = palette[Math.floor(rnd() * palette.length)] as Color; const k = 0.78 + rnd() * 0.44; return new Color(c.r * k, c.g * k, c.b * k); };
  const leafy = (b: Branch, t0: number, per: number, size: number): void => {
    for (let i = 0; i < per; i++) {
      if (rnd() > o.leafiness) continue;
      const s = at(b, t0 + (1 - t0) * (i / Math.max(1, per - 1))); const off = new Vector3((rnd() - 0.5), (rnd() - 0.5) * 0.7, (rnd() - 0.5)).multiplyScalar(0.34);
      addCard(s.p.clone().add(off).add(s.d.clone().multiplyScalar(0.1)), size * (0.8 + rnd() * 0.5), tintFor());
    }
  };
  for (const b of lvl3) leafy(b, 0.25, 4, 0.62);
  for (const b of lvl2) leafy(b, 0.55, 3, 0.7);
  return { bark: bark.geometry(false), leaves: leaves.geometry(true), height: top, radius: maxR };
}

/** Late-season palette (linear): olive, yellowing, rust, dry brown. `autumn` 0..1 shifts the mix toward the warm end. */
function leafPalette(autumn: number): Color[] {
  const g = new Color(0.085, 0.105, 0.030), y = new Color(0.20, 0.17, 0.040), r = new Color(0.20, 0.075, 0.020), b = new Color(0.095, 0.065, 0.030);
  const out: Color[] = [g, g, g];
  if (autumn > 0.25) out.push(y, g); if (autumn > 0.5) out.push(y, r); if (autumn > 0.7) out.push(r, b, b);
  return out;
}

/** Dense round shrub: leaf cards inside an ellipsoid + a few stems. */
export function buildBush(seed: number, radius: number, autumn = 0.5): TreeParts {
  const rnd = mulberry32(seed); const bark = new Buf(); const leaves = new Buf(); const palette = leafPalette(autumn);
  const rx = radius, ry = radius * (0.62 + rnd() * 0.2), rz = radius * (0.9 + rnd() * 0.2);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28 + rnd(), h = ry * (0.9 + rnd() * 0.5); tube(bark, [new Vector3(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04), new Vector3(Math.cos(a) * rx * 0.25, h * 0.5, Math.sin(a) * rz * 0.25), new Vector3(Math.cos(a) * rx * 0.5, h, Math.sin(a) * rz * 0.5)], [0.022, 0.016, 0.01], 4, 1); }
  const n = Math.round(70 + radius * 70);
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, z = 0; do { x = rnd() * 2 - 1; y = rnd(); z = rnd() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const c = new Vector3(x * rx, 0.12 + y * ry * 1.7, z * rz);
    const nrm = new Vector3(x * 0.9, y * 0.8 + 0.25, z * 0.9).normalize();
    const ang = rnd() * 6.28; const t1 = new Vector3(Math.cos(ang), 0, Math.sin(ang)); const t2 = new Vector3().crossVectors(nrm, t1).normalize(); t1.crossVectors(t2, nrm).normalize();
    const s = (0.30 + rnd() * 0.18) / 2; const base = leaves.n; const col = palette[Math.floor(rnd() * palette.length)] as Color; const k = 0.7 + rnd() * 0.5;
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as Array<[number, number]>) { const p = c.clone().add(t1.clone().multiplyScalar(cx * s)).add(t2.clone().multiplyScalar(cy * s)); leaves.pos.push(p.x, p.y, p.z); leaves.nor.push(nrm.x, nrm.y, nrm.z); leaves.uv.push((cx + 1) / 2, (cy + 1) / 2); leaves.col.push(col.r * k, col.g * k, col.b * k); }
    leaves.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { bark: bark.geometry(false), leaves: leaves.geometry(true), height: ry * 1.8, radius: rx };
}

// ---------------------------------------------------------------- textures + materials (browser only)

function periodicNoise(px: number, py: number, seed: number): (x: number, y: number) => number {
  const h = (ix: number, iy: number): number => { let n = (((ix % px) + px) % px) * 374761393 + (((iy % py) + py) % py) * 668265263 + seed * 2246822519; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  return (x, y) => { const X = x * px, Y = y * py; const ix = Math.floor(X), iy = Math.floor(Y); const fx = X - ix, fy = Y - iy; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; };
}

/** Tileable bark colour + normal map (vertical furrows, lichen patches). */
export function barkTextures(): { map: DataTexture; normalMap: DataTexture } {
  const W = 128, Hh = 256; const col = new Uint8Array(W * Hh * 4), nor = new Uint8Array(W * Hh * 4); const hgt = new Float32Array(W * Hh);
  const oct = [periodicNoise(5, 2, 1), periodicNoise(10, 4, 2), periodicNoise(20, 9, 3), periodicNoise(40, 18, 4)]; const lich = periodicNoise(3, 5, 9), lich2 = periodicNoise(9, 13, 10);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / Hh; let h = 0, a = 0.5; for (const f of oct) { h += a * (1 - Math.abs(f(u, v) * 2 - 1)); a *= 0.5; } hgt[y * W + x] = h;
  }
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; const h = hgt[i] as number; const u = x / W, v = y / Hh;
    const k = Math.min(1, Math.max(0, (h - 0.35) / 0.6)); const L = lich(u, v) * 0.7 + lich2(u, v) * 0.3; const li = Math.min(1, Math.max(0, (L - 0.58) / 0.14)) * 0.55;
    let r = 52 + 82 * k, g = 43 + 72 * k, b = 36 + 62 * k; r += (92 - r) * li; g += (102 - g) * li; b += (74 - b) * li;
    const o4 = i * 4; col[o4] = r; col[o4 + 1] = g; col[o4 + 2] = b; col[o4 + 3] = 255;
    const hl = hgt[y * W + ((x + W - 1) % W)] as number, hr = hgt[y * W + ((x + 1) % W)] as number, hd = hgt[((y + Hh - 1) % Hh) * W + x] as number, hu = hgt[((y + 1) % Hh) * W + x] as number;
    const nx = (hl - hr) * 3.2, ny = (hd - hu) * 3.2, nz = 1; const il = 1 / Math.hypot(nx, ny, nz);
    nor[o4] = (nx * il * 0.5 + 0.5) * 255; nor[o4 + 1] = (ny * il * 0.5 + 0.5) * 255; nor[o4 + 2] = (nz * il * 0.5 + 0.5) * 255; nor[o4 + 3] = 255;
  }
  const mk = (data: Uint8Array, cs: typeof SRGBColorSpace | typeof NoColorSpace): DataTexture => { const t = new DataTexture(data, W, Hh, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = cs; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return { map: mk(col, SRGBColorSpace), normalMap: mk(nor, NoColorSpace) };
}

/** Clump-of-leaves card: grey shading in RGB (tinted per card by vertex colour), alpha = leaf shapes; RGB is filled under transparent pixels so mips do not darken the edges. */
export function leafTexture(): DataTexture {
  const S = 128; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d') as CanvasRenderingContext2D; const rnd = mulberry32(77);
  const leaf = (cx: number, cy: number, ang: number, len: number, wid: number, shade: number): void => {
    g.save(); g.translate(cx, cy); g.rotate(ang);
    g.fillStyle = `rgb(${shade},${shade},${shade})`; g.beginPath(); g.moveTo(0, -len); g.bezierCurveTo(wid, -len * 0.45, wid * 0.9, len * 0.5, 0, len); g.bezierCurveTo(-wid * 0.9, len * 0.5, -wid, -len * 0.45, 0, -len); g.fill();
    g.strokeStyle = `rgb(${shade * 0.62},${shade * 0.62},${shade * 0.62})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, -len * 0.9); g.lineTo(0, len * 0.95); g.stroke(); g.restore();
  };
  for (let i = 0; i < 30; i++) { const a = rnd() * 6.28, r = 4 + rnd() * 44; leaf(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, a + (rnd() - 0.5) * 1.3, 15 + rnd() * 8, 6.5 + rnd() * 3, 150 + rnd() * 90); }
  const img = g.getImageData(0, 0, S, S); const d = img.data;
  for (let i = 0; i < d.length; i += 4) if ((d[i + 3] as number) < 8) { d[i] = d[i + 1] = d[i + 2] = 180; }
  const t = new DataTexture(new Uint8Array(d.buffer.slice(0)), S, S, RGBAFormat, UnsignedByteType);
  t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export interface FoliageMaterials { bark: MeshStandardMaterial; leaf: MeshStandardMaterial; leafDepth: MeshDepthMaterial }
/** Alpha-tested leaf-card material (both faces keep the card's authored "crown" normals; shared fog). Used by the generated trees and the photo-scanned ones. */
export function cardLeafMaterial(map: Texture, vertexColors: boolean, gain = 1): MeshStandardMaterial {
  const leaf = new MeshStandardMaterial({ map, vertexColors, alphaTest: 0.5, alphaToCoverage: true, side: DoubleSide, roughness: 0.82, metalness: 0, color: new Color(gain, gain, gain) });
  leaf.emissive = new Color(0.010, 0.012, 0.004);
  patchMaterial(leaf, { feature: 'none', fog: 'normal' });
  const patched = leaf.onBeforeCompile;
  // three would flip the normal on back faces of a DoubleSide material: keep the crown normal on both
  leaf.onBeforeCompile = ((shader: { fragmentShader: string }, r: unknown) => {
    (patched as (s: unknown, r: unknown) => void)(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  }) as unknown as typeof leaf.onBeforeCompile;
  leaf.customProgramCacheKey = () => 'lab-leaf-cards';
  return leaf;
}

export function createFoliageMaterials(): FoliageMaterials {
  const { map, normalMap } = barkTextures(); const lt = leafTexture();
  const bark = patchMaterial(new MeshStandardMaterial({ map, normalMap, color: new Color(0.9, 0.88, 0.85), roughness: 0.95, metalness: 0 }), { feature: 'none', fog: 'normal' });
  bark.normalScale.set(1.1, 1.1);
  const leaf = cardLeafMaterial(lt, true);
  const leafDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: lt, alphaTest: 0.5 });
  return { bark, leaf, leafDepth };
}
