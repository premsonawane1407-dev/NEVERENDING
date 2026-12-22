import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Color } from 'three';
import { APRON_D1, CURB_W, SLAB, StreetGrade, TREAD, WALL_D0, WALL_D1, type PadSpec } from './Grading';
import { ROAD_HALF, SIDEWALK_OUT, Z_FAR, Z_NEAR } from './Layout';
import { patchMaterial } from './materials';

/**
 * Builds the street surface (road, curbs, sidewalk slabs, curb cuts, driveways, front walks + stairs, block walls, lawn height-field)
 * from StreetGrade, so geometry and the player's ground sampler agree. Reusable per chunk: it only needs the grade and a z range.
 */
export interface GroundMaterials { asphalt: MeshStandardMaterial; concrete: MeshStandardMaterial; grass: MeshStandardMaterial }
/** Where a street lives in the world: frame (x = lateral, z = -arc length) -> world xz. City streets are curved, so every vertex is moved individually. */
export interface GroundOptions {
  /** Maps a vertex of the straight reference frame to world xz (relative to the mesh origin the caller sets). Absent = identity (the Lab street). */
  map?: (x: number, z: number, out: { x: number; z: number }) => void;
  /** Build the lawn height-field too (default true). The city builds lawn per chunk from the unified ground function instead. */
  lawn?: boolean;
}
export interface GroundBuild { group: Group; colliders: Array<{ cx: number; cz: number; hx: number; hz: number }>; stats: { triangles: number; meshes: number; wallMetres: number; stairSets: number } }

/** Hard-edged geometry builder: unshared vertices, planar world UVs (same mapping the old boxes used). */
export class Soup {
  private p: number[] = []; private n: number[] = []; private uv: number[] = []; private ix: number[] = [];
  constructor(private readonly tile: number) {}
  quad(a: number[], b: number[], c: number[], d: number[]): void {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const base = this.p.length / 3; const ay = Math.abs(ny), ax = Math.abs(nx);
    for (const v of [a, b, c, d]) { this.p.push(v[0]!, v[1]!, v[2]!); this.n.push(nx, ny, nz); const [u, w] = ay > 0.5 ? [v[0]!, v[2]!] : ax > 0.5 ? [v[2]!, v[1]!] : [v[0]!, v[1]!]; this.uv.push(u / this.tile, w / this.tile); }
    this.ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** Prism with a top that is linear in z (y00 at z0, y01 at z1), flat bottom. Faces: top, +x, -x, +z, -z. */
  slabZ(x0: number, x1: number, z0: number, z1: number, y00: number, y01: number, yb: number): void {
    this.quad([x0, y00, z0], [x0, y01, z1], [x1, y01, z1], [x1, y00, z0]);
    this.quad([x1, yb, z0], [x1, y00, z0], [x1, y01, z1], [x1, yb, z1]); this.quad([x0, yb, z1], [x0, y01, z1], [x0, y00, z0], [x0, yb, z0]);
    this.quad([x1, yb, z1], [x1, y01, z1], [x0, y01, z1], [x0, yb, z1]); this.quad([x0, yb, z0], [x0, y00, z0], [x1, y00, z0], [x1, yb, z0]);
  }
  /** Prism with a top that is linear in x (y0 at x0, y1 at x1). */
  slabX(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, yb: number): void {
    this.quad([x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]);
    this.quad([x1, yb, z0], [x1, y1, z0], [x1, y1, z1], [x1, yb, z1]); this.quad([x0, yb, z1], [x0, y0, z1], [x0, y0, z0], [x0, yb, z0]);
    this.quad([x1, yb, z1], [x1, y1, z1], [x0, y0, z1], [x0, yb, z1]); this.quad([x0, yb, z0], [x0, y0, z0], [x1, y1, z0], [x1, yb, z0]);
  }
  get empty(): boolean { return this.p.length === 0; }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2)); g.setIndex(this.ix); g.computeBoundingSphere(); return g;
  }
}

/** Shared-vertex height-field grid (smooth normals). xs/zs ascending; `fixSeamLo/Hi`: average the odd rows of that edge column so it meets a coarser neighbour without cracks. */
export function gridGeometry(xs: number[], zs: number[], f: (x: number, z: number) => number, tile: number, seam: { lo?: boolean; hi?: boolean; rowOrigin: number; rowStep: number } | null = null): BufferGeometry {
  const nx = xs.length, nz = zs.length; const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const Y: number[] = new Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Y[j * nx + i] = f(xs[i]!, zs[j]!);
  if (seam) for (const col of [seam.lo ? 0 : -1, seam.hi ? nx - 1 : -1]) { if (col < 0) continue; for (let j = 1; j < nz - 1; j++) { const odd = Math.round((zs[j]! - seam.rowOrigin) / seam.rowStep) % 2 !== 0; if (odd) Y[j * nx + col] = (Y[(j - 1) * nx + col]! + Y[(j + 1) * nx + col]!) / 2; } }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; pos[k * 3] = xs[i]!; pos[k * 3 + 1] = Y[k]!; pos[k * 3 + 2] = zs[j]!; uv[k * 2] = xs[i]! / tile; uv[k * 2 + 1] = zs[j]! / tile; }
  const idx: number[] = []; for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = (j + 1) * nx + i, c = (j + 1) * nx + i + 1, d = j * nx + i + 1; idx.push(a, b, c, a, c, d); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
const range = (a: number, b: number, step: number): number[] => { const r: number[] = []; for (let v = a; v < b - 1e-9; v += step) r.push(v); r.push(b); return r; };
const uniqSorted = (a: number[]): number[] => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
/** Sorted unique rows strictly inside (zFar, zNear), with the two ends kept EXACT (city streets end at arbitrary arc lengths, not round numbers). */
const clipRows = (a: number[], zFar: number, zNear: number): number[] => [zFar, ...uniqSorted(a).filter((z) => z > zFar + 2e-3 && z < zNear - 2e-3), zNear];

const warpTmp = { x: 0, z: 0 };
/** Frame -> world warp of a finished geometry: remembers the frame position as the road-frame coordinate (aRoad = lat, -s, 0) the surface shaders use, then rebuilds the normals. */
export function warpGeometry(g: BufferGeometry, map: NonNullable<GroundOptions['map']>): void {
  const pos = g.getAttribute('position'); const road = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); road[i * 3] = x; road[i * 3 + 1] = z; map(x, z, warpTmp); pos.setX(i, warpTmp.x); pos.setZ(i, warpTmp.z); }
  g.setAttribute('aRoad', new Float32BufferAttribute(road, 3)); pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
}

export function buildGround(grade: StreetGrade, mats: GroundMaterials, zNear = Z_NEAR, zFar = Z_FAR, lawnFar = Z_FAR - 40, opts: GroundOptions = {}): GroundBuild {
  const group = new Group(); const colliders: GroundBuild['colliders'] = []; const stats = { triangles: 0, meshes: 0, wallMetres: 0, stairSets: 0 };
  const add = (g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, receive = true): Mesh => { if (opts.map) warpGeometry(g, opts.map); const me = new Mesh(g, m); me.receiveShadow = receive; group.add(me); stats.meshes++; stats.triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3; return me; };
  const sides = [-1, 1] as const;

  // ---------------- road: crown + gutter pan, dense near storm inlets
  const rz: number[] = range(zFar, zNear, 2); for (const zi of grade.inlets) for (let z = zi - 4; z <= zi + 4; z += 0.5) rz.push(z);
  const roadZ = clipRows(rz, zFar, zNear);
  const half = [0, 0.6, 1.2, 1.8, 2.4, 2.8, 3.15, ROAD_HALF]; const roadX = [...half.slice(1).reverse().map((v) => -v), ...half];
  add(gridGeometry(roadX, roadZ, (x, z) => grade.roadHeight(Math.abs(x), z), 3.2), mats.asphalt);

  // ---------------- concrete: curbs, sidewalk slabs, curb cuts, pads, walls (one merged mesh)
  const c = new Soup(2.6);
  for (const s of sides) {
    const aprons = grade.apronRanges(s); const inApron = (z: number): boolean => aprons.some(([a, b]) => z > a && z < b);
    // curb
    const cz = uniqSorted([...roadZ, ...aprons.flat()]);
    for (let i = 0; i < cz.length - 1; i++) {
      const z0 = cz[i]!, z1 = cz[i + 1]!; if (inApron((z0 + z1) / 2)) continue;
      const x0 = s < 0 ? -(ROAD_HALF + CURB_W) : ROAD_HALF, x1 = s < 0 ? -ROAD_HALF : ROAD_HALF + CURB_W;
      const yb = Math.min(grade.roadHeight(ROAD_HALF, z0), grade.roadHeight(ROAD_HALF, z1)) - 0.06;
      c.slabZ(x0, x1, z0, z1, grade.curbTop(z0), grade.curbTop(z1), yb);
    }
    // sidewalk slabs (settled: each slab has its own small offset), apron zone leaves the inner part to the wedge
    const sz: number[] = [zFar, zNear, ...aprons.flat()]; for (let k = Math.floor((zFar + 0.37) / SLAB); k <= Math.ceil((zNear + 0.37) / SLAB); k++) sz.push(k * SLAB - 0.37);
    const wz = clipRows(sz, zFar, zNear);
    for (let i = 0; i < wz.length - 1; i++) {
      const z0 = wz[i]!, z1 = wz[i + 1]!, zm = (z0 + z1) / 2; const ap = inApron(zm); const off = ap ? 0 : grade.slabOffset(grade.slabIndex(zm));
      const d0 = ap ? APRON_D1 : ROAD_HALF + CURB_W, d1 = SIDEWALK_OUT; const x0 = s < 0 ? -d1 : d0, x1 = s < 0 ? -d0 : d1;
      c.slabZ(x0, x1, z0, z1, grade.sw0(z0) + off, grade.sw0(z1) + off, Math.min(grade.sw0(z0), grade.sw0(z1)) - 0.3);
    }
  }
  const apronGeoms: BufferGeometry[] = [];
  for (const s of sides) for (const [za, zb] of grade.apronRanges(s)) {
    const xs = (s < 0 ? [-APRON_D1, -3.9, -ROAD_HALF] : [ROAD_HALF, 3.9, APRON_D1]); const zs = range(za, zb, 0.35);
    apronGeoms.push(gridGeometry(xs, zs, (x, z) => grade.apronHeight(Math.abs(x), z), 2.6));
    for (const [z, nz] of [[za, -1], [zb, 1]] as const) { const yb = Math.min(grade.apronHeight(ROAD_HALF, z), grade.apronHeight(APRON_D1, z)) - 0.2; const x0 = s < 0 ? -APRON_D1 : ROAD_HALF, x1 = s < 0 ? -ROAD_HALF : APRON_D1; const ya = grade.apronHeight(Math.abs(x0), z), yc = grade.apronHeight(Math.abs(x1), z);
      if (nz > 0) c.quad([x1, yb, z], [x1, yc, z], [x0, ya, z], [x0, yb, z]); else c.quad([x0, yb, z], [x0, ya, z], [x1, yc, z], [x1, yb, z]); }
  }

  // pads: driveways, front walks (ramps or stairs)
  for (const p of grade.pads) stats.stairSets += buildPad(c, grade, p) ? 1 : 0;

  // block retaining walls at the sidewalk edge (taper where the street climbs to meet the yard)
  for (const s of sides) {
    const gaps = grade.wallGaps(s); const inGap = (z: number): boolean => gaps.some(([a, b]) => z > a && z < b);
    const wzs = uniqSorted([...range(zFar, zNear, 0.5), ...gaps.flat()]); let run: [number, number] | null = null;
    const flush = (): void => { if (run) { const [a, b] = run; colliders.push({ cx: s * (WALL_D0 + WALL_D1) / 2, cz: (a + b) / 2, hx: 0.17, hz: (b - a) / 2 }); stats.wallMetres += b - a; run = null; } };
    for (let i = 0; i < wzs.length - 1; i++) {
      const z0 = wzs[i]!, z1 = wzs[i + 1]!, h0 = grade.wallHeight(s, z0), h1 = grade.wallHeight(s, z1);
      if (inGap((z0 + z1) / 2) || (h0 < 0.05 && h1 < 0.05)) { flush(); continue; }
      const x0 = s < 0 ? -WALL_D1 : WALL_D0, x1 = s < 0 ? -WALL_D0 : WALL_D1;
      c.slabZ(x0, x1, z0, z1, grade.sw0(z0) + h0, grade.sw0(z1) + h1, Math.min(grade.sw0(z0), grade.sw0(z1)) - 0.25);
      if (Math.max(h0, h1) > 0.3) { run = run ? [run[0], z1] : [z0, z1]; } else flush();
    }
    flush();
  }
  const concrete = add(c.geometry(), mats.concrete); void concrete;
  for (const g of apronGeoms) add(g, mats.concrete);

  // ---------------- lawn height-field in three LODs per side (fine near the street, coarse far away), 60 m chunks, crack-free seams
  const origin = lawnFar; const lawn = (d0: number, d1: number, dStep: number, zStep: number, seam: { lo?: boolean; hi?: boolean }): void => {
    for (const s of sides) for (let z0 = origin; z0 < zNear - 1e-6; z0 += 60) {
      const z1 = Math.min(zNear, z0 + 60); const dsAll = d1 - d0 > 30 ? uniqSorted([d0, ...range(d0, 40, dStep), ...range(40, d1, 7)].filter((v) => v <= d1 + 1e-6)) : range(d0, d1, dStep);
      const ds = uniqSorted(dsAll.length ? dsAll : [d0, d1]); const xs = s < 0 ? ds.map((v) => -v).reverse() : ds; const zs = range(z0, z1, zStep);
      const sm = (seam.lo || seam.hi) ? { lo: s < 0 ? seam.hi : seam.lo, hi: s < 0 ? seam.lo : seam.hi, rowOrigin: origin, rowStep: zStep } : null;
      add(gridGeometry(xs, zs, (x, z) => grade.height(x, z), 2.8, sm), mats.grass);
    }
  };
  // rows halve in density outward; only the FINER side of each seam is pinned to the coarser neighbour's edge (crack-free)
  if (opts.lawn !== false) {
    lawn(SIDEWALK_OUT, 13.4, 0.5, 0.5, { hi: true });       // front yards, driveways, walls
    lawn(13.4, 25, 2.1, 1.0, {});                            // house plateau + back yards (side-yard transitions need 1 m rows)
    lawn(25, 45, 2.5, 1.0, { hi: true });                    // back yards blending to natural terrain
    lawn(45, 80, 5, 2.0, {});                                // far field
  }

  // ---------------- storm-inlet grates in the gutter (the dip in the road is already in roadHeight)
  const grate = new MeshBasicMaterial({ color: new Color(0.012, 0.012, 0.014) }); patchMaterial(grate, { fog: 'normal' }); grate.polygonOffset = true; grate.polygonOffsetFactor = -2; grate.polygonOffsetUnits = -2;
  const gs = new Soup(1); const bars: Array<[number, number]> = [[-0.45, -0.3], [-0.2, -0.05], [0.05, 0.2], [0.3, 0.45]];
  for (const zi of grade.inlets) for (const s of sides) {
    const xa = s < 0 ? -3.42 : 3.02, xb = s < 0 ? -3.02 : 3.42;
    for (const [a, b] of bars) { const za = zi + a, zb = zi + b; const y = (x: number, z: number): number => grade.roadHeight(Math.abs(x), z) + 0.008; gs.quad([xa, y(xa, za), za], [xa, y(xa, zb), zb], [xb, y(xb, zb), zb], [xb, y(xb, za), za]); }
  }
  if (!gs.empty) add(gs.geometry(), grate, false);
  return { group, colliders, stats };
}

/** Driveway / walk as stacked prisms along d. Returns true when it contains stairs. */
export function buildPad(c: Soup, grade: StreetGrade, p: PadSpec): boolean {
  const br = grade.padBreaks(p); const z0 = p.zc - p.hw, z1 = p.zc + p.hw; const sw = grade.sw0(p.zc); const st = p.stairs; const f1 = st ? st.flight0 + TREAD * st.n : -1;
  for (let i = 0; i < br.length - 1; i++) {
    const a = br[i]!, b = br[i + 1]!; if (b - a < 0.02) continue; const tread = !!st && b <= f1 + 1e-6 && a >= st.flight0 - 1e-6;
    const x0 = p.side < 0 ? -b : a, x1 = p.side < 0 ? -a : b;
    const ya = tread ? grade.padHeight(p, (a + b) / 2) : grade.padHeight(p, a + 1e-4), yb2 = tread ? ya : grade.padHeight(p, b - 1e-4);
    const yLow = tread ? Math.min(sw, ya) - 0.25 : Math.min(ya, yb2) - 0.14;
    const [t0, t1] = p.side < 0 ? [yb2, ya] : [ya, yb2];
    c.slabX(x0, x1, z0, z1, t0, t1, yLow);
  }
  return !!st;
}
