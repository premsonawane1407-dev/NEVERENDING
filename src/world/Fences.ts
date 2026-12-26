import { BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, DataTexture, RGBAFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/Rng';
import { patchMaterial } from './materials';

/**
 * Lot-boundary fences. Three styles seen on real US streets: white-ish picket (front/side yards), board "privacy" fence
 * (back yards), chain-link (older lots). Runs are axis-aligned lines in world space; each run becomes posts + rails +
 * boards merged into one mesh per style, plus a thin collider so nobody walks (or clips the camera) through it.
 */
export type FenceStyle = 'picket' | 'privacy' | 'chainlink';
export interface FenceRun { style: FenceStyle; x0: number; z0: number; x1: number; z1: number }
export interface FenceCollider { cx: number; cz: number; hx: number; hz: number; /** its top (m above the ground): picket and chain-link can be vaulted, a privacy fence cannot */ top: number }
/** A gap in a privacy fence where boards are missing (gameplay/Squeeze.ts): `run` its index in the runs given, `s` its middle along the run (m from x0), its middle and the run's direction. */
export interface FenceGap { run: number; s: number; x: number; z: number; ux: number; uz: number }
/**
 * Gaps in board fences (plan stage 4f, "narrow passages"): now and then a privacy fence has boards missing, kicked out or rotted off,
 * leaving a slot a person can squeeze through sideways (an adult's chest is about 0.25 m deep, ANSUR II) but a big woman with a chainsaw
 * cannot. One in `chance` runs of at least `minRun` m gets one, in a section away from the ends; a board lies in the grass below it.
 */
export const FENCE_GAP = { width: 0.34, chance: 0.32, minRun: 6 };
export interface FenceBuild { group: Group; colliders: FenceCollider[]; gaps: FenceGap[]; stats: { runs: number; metres: number; triangles: number } }

function colored(g: BufferGeometry, shade: number, tint: [number, number, number] = [1, 1, 1]): BufferGeometry {
  const n = g.getAttribute('position').count; const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tint[0] * shade; c[i * 3 + 1] = tint[1] * shade; c[i * 3 + 2] = tint[2] * shade; }
  g.setAttribute('color', new Float32BufferAttribute(c, 3)); return g;
}

/** Diamond wire mesh tile: opaque wire on transparent, with RGB filled under the transparency so mips stay clean. */
function chainTexture(): DataTexture {
  const S = 64; const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S; const a = Math.abs(((u + v) * 4) % 1 - 0.5), b = Math.abs(((u - v + 1) * 4) % 1 - 0.5);
    const wire = Math.min(a, b) < 0.075 ? 255 : 0; const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = 170; d[i + 3] = wire;
  }
  const t = new DataTexture(d, S, S, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

interface FenceMats { privacy: MeshStandardMaterial; picket: MeshStandardMaterial; chainPosts: MeshStandardMaterial; chain: MeshStandardMaterial }
let FENCE_MATS: FenceMats | null = null;
/** One set of fence materials for the whole world (the city builds fences once per street). */
function fenceMats(): FenceMats {
  if (FENCE_MATS) return FENCE_MATS;
  const chain = new MeshStandardMaterial({ map: chainTexture(), color: new Color(0.55, 0.57, 0.58), roughness: 0.5, metalness: 0.55, alphaTest: 0.4, alphaToCoverage: true, side: DoubleSide }); patchMaterial(chain, { feature: 'none' });
  FENCE_MATS = {
    privacy: patchMaterial(new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9 }), { feature: 'planks' }),
    picket: patchMaterial(new MeshStandardMaterial({ color: new Color(0.46, 0.45, 0.41), vertexColors: true, roughness: 0.86 }), { feature: 'grime' }),
    chainPosts: patchMaterial(new MeshStandardMaterial({ color: new Color(0.30, 0.31, 0.32), vertexColors: true, roughness: 0.55, metalness: 0.6 }), { feature: 'grime' }),
    chain,
  };
  return FENCE_MATS;
}

/** Same result as buildFences, built in slices: a generator that yields every ~100 boards so a long fence never holds a frame for 50 ms (the city streams with it). */
export function* buildFencesSliced(runs: FenceRun[], seed: number, groundY?: (x: number, z: number) => number): Generator<void, FenceBuild, void> {
  /** Raise every vertex by the ground height under it: panels and rails rake with the slope, posts stand on the ground. */
  const lift = (g: BufferGeometry): BufferGeometry => { if (!groundY) return g; const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + groundY(p.getX(i), p.getZ(i))); return g; };
  const rnd = mulberry32(seed);
  const picket: BufferGeometry[] = [], privacy: BufferGeometry[] = [], chain: BufferGeometry[] = [], chainPosts: BufferGeometry[] = [];
  const colliders: FenceCollider[] = [], gaps: FenceGap[] = []; let metres = 0;

  for (const [ri, run] of runs.entries()) {
    const dx = run.x1 - run.x0, dz = run.z1 - run.z0; const len = Math.hypot(dx, dz); if (len < 0.4) continue;
    const ux = dx / len, uz = dz / len; const th = Math.atan2(-uz, ux); metres += len;
    /** Box in run-local space (X along the run, centred at distance s along it), then rotated + moved into the world. */
    const box = (s: number, y: number, off: number, w: number, h: number, t: number, shade: number, lean = 0, tint?: [number, number, number]): BufferGeometry => {
      const g = new BoxGeometry(w, h, t); if (lean) g.rotateX(lean); g.translate(s, y, off);
      g.applyMatrix4(new Matrix4().makeRotationY(th)); g.translate(run.x0, 0, run.z0); return colored(lift(g).toNonIndexed(), shade, tint);
    };
    const n = Math.max(1, Math.round(len / (run.style === 'chainlink' ? 3.0 : 2.4))); const sp = len / n;
    if (run.style === 'privacy') {
      const H = 1.82;
      for (let i = 0; i <= n; i++) privacy.push(box(i * sp, H / 2 + 0.02, 0, 0.13, H + 0.06, 0.13, 0.8 + rnd() * 0.3));
      // a gap? decided by its own generator, so the fence's other boards come out as before
      const gr = mulberry32((seed ^ Math.round(run.x0 * 71.3 + run.z0 * 131.7 + run.x1 * 17.9)) >>> 0), gapAt = n >= 3 && len >= FENCE_GAP.minRun && gr() < FENCE_GAP.chance ? 1 + Math.floor(gr() * (n - 2)) : -1;
      for (let i = 0; i < n; i++) {
        if ((i & 15) === 15) yield;
        const h = H - 0.08 - (rnd() < 0.15 ? rnd() * 0.12 : 0); const lean = rnd() < 0.14 ? (rnd() - 0.5) * 0.10 : 0, y = h / 2 + 0.07 + (rnd() < 0.1 ? 0.04 : 0), shade = 0.85 + rnd() * 0.25;
        if (i === gapAt) {                                                                          // the panel in two, with the slot between; the fallen board in the grass
          const a = i * sp + 0.06, b = (i + 1) * sp - 0.06, m = (a + b) / 2 + (gr() - 0.5) * 0.6, w = FENCE_GAP.width / 2, side = gr() < 0.5 ? -1 : 1;
          privacy.push(box((a + m - w) / 2, y, 0.06, m - w - a, h, 0.045, shade, lean), box((m + w + b) / 2, y, 0.06, b - m - w, h, 0.045, shade * 0.96));
          privacy.push(box(m + 0.25 * side, 0.025, 0.06 + side * 0.45, 0.14, 1.6, 0.02, shade * 0.8, Math.PI / 2 - 0.04));
          gaps.push({ run: ri, s: m, x: run.x0 + ux * m, z: run.z0 + uz * m, ux, uz });
        } else privacy.push(box((i + 0.5) * sp, y, 0.06, sp - 0.12, h, 0.045, shade, lean));
        privacy.push(box((i + 0.5) * sp, H - 0.03, 0.0, sp - 0.1, 0.07, 0.10, 0.9));          // cap rail
      }
    } else if (run.style === 'picket') {
      const H = 0.95;
      for (let i = 0; i <= n; i++) { const sh = 0.85 + rnd() * 0.2; picket.push(box(i * sp, 0.58, 0, 0.10, 1.16, 0.10, sh), box(i * sp, 1.18, 0, 0.14, 0.04, 0.14, sh)); }
      for (let i = 0; i < n; i++) { picket.push(box((i + 0.5) * sp, 0.30, 0.04, sp, 0.07, 0.035, 0.8), box((i + 0.5) * sp, 0.78, 0.04, sp, 0.07, 0.035, 0.8)); }
      for (let s = 0.12, k = 0; s < len - 0.08; s += 0.165) {
        if ((++k & 63) === 0) yield;
        if (rnd() < 0.045) continue;                                                       // missing picket
        const h = H - rnd() * 0.07 - (rnd() < 0.06 ? 0.25 : 0); const lean = rnd() < 0.07 ? (rnd() - 0.5) * 0.22 : 0;
        picket.push(box(s, 0.08 + h / 2, 0.07, 0.085, h, 0.022, 0.72 + rnd() * 0.35, lean));
      }
    } else {
      const H = 1.22;
      for (let i = 0; i <= n; i++) chainPosts.push(box(i * sp, H / 2 + 0.02, 0, 0.055, H + 0.04, 0.055, 0.8 + rnd() * 0.2));
      for (let i = 0; i < n; i++) {
        if ((i & 15) === 15) yield;                                                        // top rail + mesh per post-to-post section so they follow the ground
        chainPosts.push(box((i + 0.5) * sp, H, 0, sp, 0.045, 0.045, 0.9));
        const p = new PlaneGeometry(sp, H - 0.1); const uvs = p.getAttribute('uv'); for (let k = 0; k < uvs.count; k++) uvs.setXY(k, uvs.getX(k) * (sp / 0.40), uvs.getY(k) * ((H - 0.1) / 0.40));
        p.translate((i + 0.5) * sp, (H - 0.1) / 2 + 0.06, 0.0); p.applyMatrix4(new Matrix4().makeRotationY(th)); p.translate(run.x0, 0, run.z0); chain.push(lift(p));
      }
    }
    const t = run.style === 'privacy' ? 0.08 : 0.06; const cx = (run.x0 + run.x1) / 2, cz = (run.z0 + run.z1) / 2;
    const top = run.style === 'privacy' ? 1.88 : run.style === 'picket' ? 1.2 : 1.24;   // (picket posts stand 1.2 m, the pickets 1.03; chain-link 1.24)
    colliders.push(Math.abs(dz) < 1e-6 ? { cx, cz, hx: len / 2, hz: t, top } : { cx, cz, hx: t, hz: len / 2, top });
  }

  const group = new Group(); let triangles = 0;
  const add = (geos: BufferGeometry[], mat: MeshStandardMaterial, shadow: boolean): void => {
    if (!geos.length) return; const g = mergeGeometries(geos) as BufferGeometry; const m = new Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); triangles += g.getAttribute('position').count / 3;
  };
  const fm = fenceMats();
  add(privacy, fm.privacy, true); add(picket, fm.picket, true); add(chainPosts, fm.chainPosts, true);
  if (chain.length) add(chain.map((g) => (g.index ? g.toNonIndexed() : g)), fm.chain, false);
  return { group, colliders, gaps, stats: { runs: runs.length, metres, triangles } };
}

export function buildFences(runs: FenceRun[], seed: number, groundY?: (x: number, z: number) => number): FenceBuild { const g = buildFencesSliced(runs, seed, groundY); let s = g.next(); while (!s.done) s = g.next(); return s.value; }
