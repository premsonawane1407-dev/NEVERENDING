/**
 * Turns the frame-space EdgeDress of one street (LotDress.ts) into world meshes + colliders: merged houses, foundation skirts, fences,
 * props, instanced trees and shrubs, mailboxes, parked cars. All geometry is relative to the unit's rounded origin.
 */
import { Box3, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/Rng';
import { buildFencesSliced, FENCE_GAP } from '../world/Fences';
import { buildMailboxes, placeCars } from '../world/Props';
import { prepareScannedTrees, type ScannedTree } from '../world/ScannedTrees';
import { buildBush, buildTree, createFoliageMaterials, type FoliageMaterials, type TreeOpts, type TreeParts } from '../world/TreeGen';
import { buildProps } from '../world/Yard';
import type { CityWorld, EdgeCtx } from './CityWorld';
import { frameToWorld, frameYaw } from './EdgeField';
import type { PoleModels } from './Furniture';
import { TreeLod, type TreeLayer, type TreeTier } from './TreeLod';
import { CityBatch } from './CityBatch';
import { dressEdge, type CarSpot, type EdgeDress, type Spot } from './LotDress';
import { PACK_REPLACES, posHash, type CarKind, type PackPiece } from './PackSpecs';
import type { PackModel, StreetPack } from './StreetPack';
import type { Flora } from './Flora';
import { GROUND, type GroundPiece } from './FloraSpecs';
import { disposeGroup, originOf, type BoxCol, type CircleCol, type Unit } from './RoadMesh';
import { Door } from '../world/interiors/Door';
import { DOOR_PAINT, DoorSet, INNER_PAINT } from '../world/interiors/DoorMesh';
import { interiorWalls, type Opening } from '../world/interiors/plans';
import { daylightAt } from '../world/interiors/daylight';
import type { FloorRect } from '../gameplay/Floors';

export const TREES: Array<TreeOpts & { seed: number }> = [
  { seed: 11, height: 9.5, leafiness: 0.80, trunkR: 0.27, spread: 1.00, lean: 0.10, autumn: 0.40 },
  { seed: 23, height: 11.0, leafiness: 0.62, trunkR: 0.30, spread: 1.05, lean: 0.14, autumn: 0.80 },
  { seed: 37, height: 8.5, leafiness: 0.36, trunkR: 0.24, spread: 0.95, lean: 0.20, autumn: 0.95 },
  { seed: 41, height: 10.0, leafiness: 0.00, trunkR: 0.27, spread: 1.05, lean: 0.16, autumn: 0.50 },
  { seed: 53, height: 12.5, leafiness: 0.78, trunkR: 0.34, spread: 1.15, lean: 0.08, autumn: 0.55 },
  { seed: 67, height: 7.5, leafiness: 0.90, trunkR: 0.20, spread: 0.90, lean: 0.12, autumn: 0.15 },
];

/** Everything a street needs that is built once for the whole world (shared geometry + materials). */
export interface CityAssets { scanned: ScannedTree[]; foliage: FoliageMaterials; trees: TreeParts[]; treesFar: TreeParts[]; treesFar2: TreeParts[]; bushes: TreeParts[]; car: Object3D | null; /** half extents of a placed car (local x, z) */ carHalf: { x: number; z: number }; concrete: Material; poles: PoleModels | null;
  /** wrecks and 1930s sedans from the downloaded models (flattened, instanced) */ cars: Partial<Record<CarKind, PackModel>>; /** bins, hydrants, hoops, dumpsters ... from the downloaded models */ pack: StreetPack | null;
  /** pines, collection trees (also appended to `scanned`) and ground cover from the downloaded vegetation */ flora: Flora | null }
export function prepareCityAssets(treeModel: Group | null, car: Object3D | null, concrete: Material, poles: PoleModels | null = null, extra: { cars?: Partial<Record<CarKind, PackModel>>; pack?: StreetPack | null; flora?: Flora | null } = {}): CityAssets {
  const shared = <T extends TreeParts>(p: T): T => { p.bark.userData['shared'] = true; p.leaves.userData['shared'] = true; return p; };
  const scanned = [...(treeModel ? prepareScannedTrees(treeModel) : []), ...(extra.flora?.trees ?? [])]; for (const s of scanned) { s.bark.userData['shared'] = true; s.leaves.userData['shared'] = true; }
  let carHalf = { x: 2.3, z: 1.0 }; if (car) { const sz = new Box3().setFromObject(car).getSize(new Vector3()); carHalf = sz.x >= sz.z ? { x: 2.3, z: (2.3 * sz.z) / sz.x } : { x: (2.3 * sz.x) / sz.z, z: 2.3 }; }
  return { scanned, foliage: createFoliageMaterials(), trees: TREES.map((o) => shared(buildTree(o.seed, o))), treesFar: TREES.map((o) => shared(buildTree(o.seed, { ...o, far: 1 as const }))), treesFar2: TREES.map((o) => shared(buildTree(o.seed, { ...o, far: 2 as const }))), bushes: [301, 302, 303].map((seed, v) => shared(buildBush(seed, 1.0, 0.45 + v * 0.2))), car, carHalf, concrete, poles, cars: extra.cars ?? {}, pack: extra.pack ?? null, flora: extra.flora ?? null };
}

/** Frame (x = lateral, z = -arc length) -> world, relative to a unit origin. */
class FrameMap {
  private readonly P = { x: 0, z: 0, tx: 0, tz: 0 }; rx = 0; rz = 0;
  constructor(private readonly ctx: EdgeCtx, readonly ox: number, readonly oz: number) {}
  at(fx: number, fz: number): this { frameToWorld(this.ctx.e, -fz, fx, this.P); this.rx = this.P.x - this.ox; this.rz = this.P.z - this.oz; return this; }
  yaw(fz: number): number { return frameYaw(this.ctx.e, -fz); }
}

/** Ground height lookups snapped to a 10 cm grid and remembered (fence geometry asks thousands of times along the same line). */
function memoGround(w: CityWorld, ox: number, oz: number): (x: number, z: number) => number {
  const m = new Map<number, number>();
  return (x, z) => { const ix = Math.round(x * 10), iz = Math.round(z * 10), k = ix * 262144 + iz; let y = m.get(k); if (y === undefined) { y = w.groundY(ox + ix / 10, oz + iz / 10); m.set(k, y); } return y; };
}

/** One street's lots. A generator: it yields between sections so the streamer can spread the build over several frames (the whole street takes 40-70 ms in one piece); the result is identical. */
export function* buildEdgeLots(world: CityWorld, ctx: EdgeCtx, assets: CityAssets): Generator<void, Unit, void> {
  const dress: EdgeDress = dressEdge(world, ctx, assets.scanned.length); yield;
  const e = ctx.e; const P = { x: 0, z: 0, tx: 0, tz: 0 }; frameToWorld(e, (ctx.eg.sA + ctx.eg.sB) / 2, 0, P); const [ox, oz] = originOf(P.x, P.z);
  const fm = new FrameMap(ctx, ox, oz), gy = memoGround(world, ox, oz);
  const root = new Group(); root.position.set(ox, 0, oz); const colliders: BoxCol[] = [], circles: CircleCol[] = []; let triangles = 0;
  const countTris = (g: BufferGeometry): void => { triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3; };
  const prng = mulberry32(world.seed ^ 0x51ed ^ (e.id.length * 977));

  // ---- houses (one mesh per material for the whole street)
  const hg = world.lib.build(dress.houses.map((h) => { fm.at(h.x, h.z); return { variant: h.variant, x: fm.rx, y: h.y, z: fm.rz, yaw: h.ry + fm.yaw(h.z), neglect: h.neglect, open: h.access.enterable }; }));
  root.add(hg); hg.traverse((o) => { const g = (o as Mesh).geometry as BufferGeometry | undefined; if (g) countTris(g); });
  const releases: Array<() => void> = [], at = new Matrix4().makeTranslation(ox, 0, oz);
  if (CityBatch.current) for (const c of [...hg.children]) { const r = CityBatch.current.take(c as Mesh, at); if (r) { releases.push(r); hg.remove(c); } }   // (drawn with every other street's, CityBatch.ts)
  // houses from the downloaded models: one InstancedMesh per material and variant
  for (const v of world.lib.variants) {
    if (!v.glb) continue; const list = dress.houses.filter((h) => h.variant === v.index); if (!list.length) continue;
    const ms = list.map((h) => { fm.at(h.x, h.z); return new Matrix4().compose(new Vector3(fm.rx, h.y, fm.rz), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), h.ry + fm.yaw(h.z)), new Vector3(1, 1, 1)); });
    const shade = list.map((h) => { const r = Math.sin(h.x * 12.9898 + h.z * 78.233) * 43758.5453; return (0.9 + 0.14 * (r - Math.floor(r))) * (1 - 0.3 * (h.neglect ?? 0)); }), tint = new Color();   // same house, different owners: value varies, neglect darkens
    for (const l of v.glb.layers) { const im = new InstancedMesh(l.geo, l.mat, ms.length); ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, tint.setScalar(shade[i]!)); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); triangles += (l.geo.getAttribute('position').count / 3) * ms.length; }
  }

  yield;
  // ---- foundation skirts (concrete boxes down to the lowest ground under each house)
  if (dress.skirts.length) {
    const parts = dress.skirts.map((s) => {
      fm.at(s.x, s.z); const g = new BoxGeometry(s.w, s.yTop - s.yBottom, s.d); g.translate(0, (s.yTop + s.yBottom) / 2, 0); g.rotateY(s.rot + fm.yaw(s.z)); g.translate(fm.rx, 0, fm.rz);
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), a = new Float32Array(p.count * 3), uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) { a[i * 3] = p.getX(i) + ox; a[i * 3 + 1] = p.getZ(i) + oz; a[i * 3 + 2] = 0; const ay = Math.abs(n.getY(i)), ax = Math.abs(n.getX(i)); const [u, v] = ay > 0.5 ? [p.getX(i), p.getZ(i)] : ax > 0.5 ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv.setXY(i, u / 2.6, v / 2.6); }
      g.setAttribute('aRoad', new Float32BufferAttribute(a, 3)); return g;
    });
    const mesh = new Mesh(mergeGeometries(parts) as BufferGeometry, assets.concrete); mesh.receiveShadow = true; root.add(mesh); countTris(mesh.geometry); for (const g of parts) g.dispose();
  }

  yield;
  const gaps: NonNullable<Unit['gaps']> = [];
  // ---- fences (world runs; colliders are oriented boxes along each run)
  if (dress.fences.length) {
    const runs = dress.fences.map((r) => { const a = fm.at(r.x0, r.z0), x0 = a.rx, z0 = a.rz; const b = fm.at(r.x1, r.z1); return { style: r.style, x0, z0, x1: b.rx, z1: b.rz }; });
    const fb = yield* buildFencesSliced(runs, 4242 + (e.id.length << 3), gy); root.add(fb.group); fb.group.traverse((o) => { const g = (o as Mesh).geometry as BufferGeometry | undefined; if (g) countTris(g); });
    for (const [ri, r] of runs.entries()) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0, len = Math.hypot(dx, dz); if (len < 0.4) continue; const t = r.style === 'privacy' ? 0.08 : 0.06, top = r.style === 'privacy' ? 1.88 : r.style === 'picket' ? 1.2 : 1.24, ux = dx / len, uz = dz / len;
      // a run with a gap in it (Fences.ts FENCE_GAP) is two colliders with the slot between: too narrow to walk through, wide enough to squeeze (gameplay/Squeeze.ts)
      const cuts = fb.gaps.filter((g) => g.run === ri).map((g) => g.s).sort((a, b) => a - b); let s0 = 0;
      for (const s1 of [...cuts.map((c) => c - FENCE_GAP.width / 2), len]) {
        if (s1 - s0 > 0.05) { const m = (s0 + s1) / 2; colliders.push({ cx: ox + r.x0 + ux * m, cz: oz + r.z0 + uz * m, hx: (s1 - s0) / 2, hz: t, rot: Math.atan2(dz, dx), tag: 'fence', top }); }
        s0 = s1 + FENCE_GAP.width;
      }
    }
    for (const g of fb.gaps) gaps.push({ id: `gap:${Math.round((ox + g.x) * 10)}:${Math.round((oz + g.z) * 10)}`, x: ox + g.x, z: oz + g.z, ux: g.ux, uz: g.uz, y: gy(g.x, g.z) });
  }

  yield;
  // ---- props + mailboxes
  const props = dress.props.map((p) => { fm.at(p.x, p.z); return { ...p, x: fm.rx, z: fm.rz, ry: p.ry + fm.yaw(p.z), y: gy(fm.rx, fm.rz) + (p.y ?? 0) }; });
  // pieces of the downloaded models replace the procedural bins, hydrants and hoops (and add litter, dumpsters, cones ...); without the models the procedural ones stay
  const pack = assets.pack, packed: Array<{ piece: PackPiece; x: number; y: number; z: number; ry: number; s: number }> = [];
  const usable = (kind: keyof typeof PACK_REPLACES): boolean => { const f = PACK_REPLACES[kind]; return !!pack && !!f && [0, 0.85, 0.92, 0.99].every((h) => pack.pieces.has(f(h))); };
  const procedural = props.filter((p) => { if (!usable(p.kind)) return true; packed.push({ piece: PACK_REPLACES[p.kind]!(posHash(ox + p.x, oz + p.z)), x: p.x, y: p.y ?? 0, z: p.z, ry: p.ry, s: p.s ?? 1 }); return false; });
  const pm = buildProps(procedural); if (pm) { root.add(pm); countTris(pm.geometry); }
  if (pack) for (const it of dress.pack) { if (!pack.pieces.has(it.piece)) continue; fm.at(it.x, it.z); packed.push({ piece: it.piece, x: fm.rx, y: gy(fm.rx, fm.rz), z: fm.rz, ry: it.ry + fm.yaw(it.z), s: it.s ?? 1 }); }
  const instancePiece = (m: PackModel, ms: Matrix4[], name: string): void => {
    const pool = TreeLod.pool;                                                             // (drawn with every other street's, TreeLod.ts)
    if (pool) { const w = ms.map((mx) => new Matrix4().multiplyMatrices(at, mx)); for (const l of m.layers) { releases.push(pool.addStatic({ geo: l.geo, mat: l.mat, cast: true }, w)); triangles += (l.geo.getAttribute('position').count / 3) * ms.length; } return; }
    for (const l of m.layers) { const im = new InstancedMesh(l.geo, l.mat, ms.length); ms.forEach((mx, i) => im.setMatrixAt(i, mx)); im.name = name; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); triangles += (l.geo.getAttribute('position').count / 3) * ms.length; }
  };
  if (pack && packed.length) {
    const by = new Map<PackPiece, Matrix4[]>(); const up = new Vector3(0, 1, 0);
    for (const it of packed) { let a = by.get(it.piece); if (!a) { a = []; by.set(it.piece, a); } a.push(new Matrix4().compose(new Vector3(it.x, it.y - 0.02, it.z), new Quaternion().setFromAxisAngle(up, it.ry), new Vector3(it.s, it.s, it.s))); }
    for (const [piece, ms] of by) instancePiece(pack.pieces.get(piece)!, ms, 'pack:' + piece);
  }
  if (dress.mailboxes.length) { const mm = buildMailboxes(dress.mailboxes.map((m) => { fm.at(m.x, m.z); return { x: fm.rx, z: fm.rz, face: m.face, y: gy(fm.rx, fm.rz) }; })); root.add(mm); countTris(mm.geometry); for (const m of dress.mailboxes) { fm.at(m.x, m.z); circles.push({ x: ox + fm.rx, z: oz + fm.rz, r: 0.14, tag: 'mailbox' }); } }

  yield;
  // ---- trees + shrubs: one InstancedMesh pair per variant present on this street
  const q = new Quaternion(), up = new Vector3(0, 1, 0);
  const place = (list: Spot[], yOff: number, scaleY: boolean): Matrix4[] => list.map((p) => { fm.at(p.x, p.z); q.setFromAxisAngle(up, prng() * 6.283); return new Matrix4().compose(new Vector3(fm.rx, gy(fm.rx, fm.rz) + yOff, fm.rz), q, new Vector3(p.s, p.s * (scaleY ? 0.92 + prng() * 0.16 : 1), p.s)); });
  const instance = (parts: TreeParts, list: Spot[], cast: boolean): void => {
    if (!list.length) return; const ms = place(list, -0.02, true);
    if (TreeLod.pool) { const w = ms.map((m) => new Matrix4().multiplyMatrices(at, m)); releases.push(TreeLod.pool.addStatic({ geo: parts.bark, mat: assets.foliage.bark, cast }, w), TreeLod.pool.addStatic({ geo: parts.leaves, mat: assets.foliage.leaf, depth: assets.foliage.leafDepth, cast }, w)); triangles += (((parts.bark.index?.count ?? 0) + (parts.leaves.index?.count ?? 0)) / 3) * ms.length; return; }   // (pooled, TreeLod.ts)
    const bark = new InstancedMesh(parts.bark, assets.foliage.bark, ms.length), leaf = new InstancedMesh(parts.leaves, assets.foliage.leaf, ms.length);
    ms.forEach((m, i) => { bark.setMatrixAt(i, m); leaf.setMatrixAt(i, m); }); for (const m of [bark, leaf]) { m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); }
    leaf.customDepthMaterial = assets.foliage.leafDepth; root.add(bark, leaf); triangles += (((parts.bark.index?.count ?? 0) + (parts.leaves.index?.count ?? 0)) / 3) * ms.length;
  };
  const lods: TreeLod[] = []; const f = assets.foliage;
  const lodTrees = (list: Spot[], near: TreeLayer[], far1: TreeLayer[], far2: TreeLayer[], farScale: number, nearDist: number): void => {
    if (!list.length) return; const ms = place(list, -0.02, farScale === 1); const pos = ms.map((m): [number, number] => [m.elements[12]!, m.elements[14]!]);
    const fs = farScale === 1 ? undefined : ms.map((m) => m.clone().multiply(new Matrix4().makeScale(farScale, farScale, farScale)));
    const tiers: TreeTier[] = [{ layers: near, upTo: nearDist }, { layers: far1, mats: fs, upTo: 105 }, { layers: far2, mats: fs, upTo: Infinity }];
    lods.push(new TreeLod(root, ox, oz, pos, ms, tiers)); triangles += list.length * 2000;
  };
  const procLayers = (p: TreeParts, cast: boolean): TreeLayer[] => [{ geo: p.bark, mat: f.bark, cast }, { geo: p.leaves, mat: f.leaf, depth: f.leafDepth, cast }];
  for (let v = 0; v < TREES.length; v++) { const o = TREES[v]!; const list = dress.trees.filter((t) => t.v === v); lodTrees(list, procLayers(assets.trees[v]!, true), procLayers(assets.treesFar[v]!, false), procLayers(assets.treesFar2[v]!, false), 1, 60); for (const t of list) { fm.at(t.x, t.z); circles.push({ x: ox + fm.rx, z: oz + fm.rz, r: Math.max(0.3, o.trunkR * t.s * 1.25), tag: 'tree' }); } if (dress.trees.some((t) => t.v === v)) yield; }
  for (let v = 0; v < assets.scanned.length; v++) {
    const st = assets.scanned[v]!; const list = dress.scanned.filter((t) => t.v === v); if (!list.length) continue;
    const fv = [1, 4, 0][v % 3]!, farParts = assets.treesFar[fv]!, k = st.height / Math.max(1, farParts.height);
    lodTrees(list, [{ geo: st.bark, mat: st.barkMat, local: st.barkLocal, cast: true }, { geo: st.leaves, mat: st.leafMat, local: st.leafLocal, depth: st.leafDepth, cast: true }], procLayers(farParts, false), procLayers(assets.treesFar2[fv]!, false), k, 38);
    for (const t of list) { fm.at(t.x, t.z); circles.push({ x: ox + fm.rx, z: oz + fm.rz, r: Math.max(0.3, st.trunkR * t.s * 1.6), tag: 'tree' }); }
    yield;
  }
  yield;
  // ---- pines (four detail levels) and ground cover (drawn only near the player)
  const fl = assets.flora;
  if (fl?.pine && dress.pines.length) {
    const k = fl.pine, ms = place(dress.pines, -0.02, false), pos = ms.map((m): [number, number] => [m.elements[12]!, m.elements[14]!]);
    lods.push(new TreeLod(root, ox, oz, pos, ms, [{ layers: k.near, upTo: 18 }, { layers: k.mid, upTo: 75 }, { layers: k.far1, upTo: 150 }, { layers: k.far2, upTo: Infinity }], 'pine')); triangles += dress.pines.length * 4500;
  }
  if (fl && dress.ground.length) {
    const by = new Map<GroundPiece, { ms: Matrix4[]; pos: Array<[number, number]> }>();
    for (const g of dress.ground) {
      if (!fl.ground.has(g.piece)) continue; fm.at(g.x, g.z); let a = by.get(g.piece); if (!a) { a = { ms: [], pos: [] }; by.set(g.piece, a); }
      a.ms.push(new Matrix4().compose(new Vector3(fm.rx, gy(fm.rx, fm.rz) - 0.02, fm.rz), q.setFromAxisAngle(up, g.ry + fm.yaw(g.z)), new Vector3(g.s, g.s, g.s))); a.pos.push([fm.rx, fm.rz]);
    }
    for (const [piece, a] of by) { const model = fl.ground.get(piece)!; lods.push(new TreeLod(root, ox, oz, a.pos, a.ms, [{ layers: model.layers.map((l) => ({ geo: l.geo, mat: l.mat, cast: false })), upTo: GROUND[piece].reach }, { layers: [], upTo: Infinity }], 'g-' + piece)); triangles += a.ms.length * model.triangles * 0.3; }
  }
  for (let v = 0; v < 3; v++) { const list = dress.bushes.filter((b) => b.v === v); instance(assets.bushes[v]!, list, false); for (const b of list) if (b.s > 0.8) { fm.at(b.x, b.z); circles.push({ x: ox + fm.rx, z: oz + fm.rz, r: b.s * 0.5, tag: 'bush' }); } }

  yield;
  // ---- parked cars (tarped / abandoned), pitched with the ground
  const plainCars: CarSpot[] = [], otherCars = new Map<CarKind, CarSpot[]>();
  for (const c of dress.cars) { if (c.kind !== 'plain' && assets.cars[c.kind]) { let a = otherCars.get(c.kind); if (!a) { a = []; otherCars.set(c.kind, a); } a.push(c); } else plainCars.push(c); }
  for (const [kind, list] of otherCars) {      // wrecks and 1930s sedans: instanced, pitched with the ground like the tarped car
    const m = assets.cars[kind]!, up = new Vector3(0, 1, 0);
    const ms = list.map((c) => {
      fm.at(c.x, c.z); const x = fm.rx, z = fm.rz, ry = c.ry + fm.yaw(c.z), sn = Math.sin(ry), cs = Math.cos(ry), ux = cs, uz = -sn, wx = sn, wz = cs;
      const f = gy(x + ux * 1.9, z + uz * 1.9), r = gy(x - ux * 1.9, z - uz * 1.9), lt = gy(x + wx * 0.8, z + wz * 0.8), rt = gy(x - wx * 0.8, z - wz * 0.8);
      const n = new Vector3(-((f - r) / 3.8) * ux - ((lt - rt) / 1.6) * wx, 1, -((f - r) / 3.8) * uz - ((lt - rt) / 1.6) * wz).normalize();
      const q = new Quaternion().setFromUnitVectors(up, n).multiply(new Quaternion().setFromAxisAngle(up, ry));
      colliders.push({ cx: ox + x, cz: oz + z, hx: m.width / 2, hz: m.depth / 2, rot: -ry, tag: 'car' });
      return new Matrix4().compose(new Vector3(x, (f + r + lt + rt) / 4 - 0.02, z), q, new Vector3(1, 1, 1));
    });
    instancePiece(m, ms, 'car:' + kind);
  }
  if (assets.car && plainCars.length) {
    const cars = placeCars(assets.car, plainCars.map((c) => { fm.at(c.x, c.z); return { x: fm.rx, z: fm.rz, ry: c.ry + fm.yaw(c.z), tint: c.tint }; }), gy); root.add(cars);
    for (const c of plainCars) { fm.at(c.x, c.z); const ry = c.ry + fm.yaw(c.z); colliders.push({ cx: ox + fm.rx, cz: oz + fm.rz, hx: assets.carHalf.x, hz: assets.carHalf.z, rot: -ry, tag: 'car' }); }
  }

  yield;
  // ---- house, garage, porch, prop footprints (frame -> world)
  for (const c of dress.colliders) {
    if (c.kind === 'circle') { fm.at(c.x, c.z); circles.push({ x: ox + fm.rx, z: oz + fm.rz, r: c.r, tag: c.tag }); }
    else { fm.at(c.cx, c.cz); colliders.push({ cx: ox + fm.rx, cz: oz + fm.rz, hx: c.hx, hz: c.hz, rot: c.rot - fm.yaw(c.cz), tag: c.tag }); }
  }
  // ---- walk-in houses: their walls (collision), floors, doors; and the handle of every other house's front door (it is locked)
  const inside = buildInteriors(world, dress, fm, ox, oz, colliders); if (inside.doors) root.add(inside.doors.leaves, inside.doors.knobs);
  root.userData['porch'] = dress.porchLights.map((l) => { fm.at(l.x, l.z); return { x: ox + fm.rx, y: l.y, z: oz + fm.rz }; });
  const unit: Unit = { group: root, colliders, circles, triangles, doors: inside.doors ?? undefined, floors: inside.floors, knobs: inside.knobs, gaps, indoors: inside.indoors, tick: (x, z) => { for (const l of lods) l.refresh(x, z); }, dispose: () => { for (const l of lods) l.dispose(); for (const r of releases) r(); disposeGroup(root); } };
  return unit;
}

/** One door in a gap of a house's walls (house frame) placed in the world. */
function doorIn(o: Opening, id: string, locked: boolean, outer: boolean, toW: (x: number, z: number) => [number, number], yaw: number, y: number): Door {
  const hx = o.axis === 'x' ? o.x + (o.hinge ?? -1) * o.w / 2 : o.x, hz = o.axis === 'z' ? o.z + (o.hinge ?? -1) * o.w / 2 : o.z;
  const ux = o.axis === 'x' ? -(o.hinge ?? -1) : 0, uz = o.axis === 'z' ? -(o.hinge ?? -1) : 0, sx = o.axis === 'z' ? (o.swing ?? 1) : 0, sz = o.axis === 'x' ? (o.swing ?? 1) : 0;
  const swing = ux * sz - uz * sx >= 0 ? 1 : -1, [wx, wz] = toW(hx, hz);
  return new Door({ id, hx: wx, hz: wz, closedAt: Math.atan2(uz, ux) - yaw, swing, width: o.w - 0.02, thick: outer ? 0.05 : 0.044, y, outer, locked });
}

function buildInteriors(world: CityWorld, dress: EdgeDress, fm: FrameMap, ox: number, oz: number, colliders: BoxCol[]): { doors: DoorSet | null; floors: FloorRect[]; knobs: Array<{ id: string; x: number; y: number; z: number }>; indoors: NonNullable<Unit['indoors']> } {
  const doors: Door[] = [], paints: Color[] = [], floors: FloorRect[] = [], knobs: Array<{ id: string; x: number; y: number; z: number }> = [], indoors: NonNullable<Unit['indoors']> = [];
  for (const h of dress.houses) {
    fm.at(h.x, h.z); const wx = ox + fm.rx, wz = oz + fm.rz, yaw = h.ry + fm.yaw(h.z), c = Math.cos(yaw), sn = Math.sin(yaw), key = h.lot.key;
    const toW = (lx: number, lz: number): [number, number] => [wx + lx * c + lz * sn, wz - lx * sn + lz * c];
    const v = world.lib.variants[h.variant]!, ov = h.access.enterable ? world.lib.open(h.variant) : null;
    if (!ov) { const d = v.glb ? v.glb.d : v.parts.footprint.d; const [kx, kz] = toW(v.doorX, d / 2 + 0.12); knobs.push({ id: `${key}:front`, x: kx, y: h.y + 1.0, z: kz }); continue; }
    const walls = interiorWalls(ov.shell.plan);
    const sh = ov.shell, rnd = mulberry32((key ^ 0x6a09e667) >>> 0);
    indoors.push({ id: `in:${key}`, x: wx, y: h.y, z: wz, r: Math.min(sh.plan.W, sh.plan.D) / 2 - 0.25, key, variant: h.variant, yaw, neglect: h.neglect });
    for (const k of sh.colliders) { const [cx, cz] = toW(k.cx, k.cz); colliders.push({ cx, cz, hx: k.hx, hz: k.hz, rot: -yaw, tag: k.tag }); }
    for (const f of sh.floors) { const [cx, cz] = toW((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2); floors.push({ cx, cz, hx: (f.x1 - f.x0) / 2, hz: (f.z1 - f.z0) / 2, rot: -yaw, y: h.y + f.y, surface: f.surface }); }
    // the doorstep in front of the front door (the porch slab of each kind, House.ts), so the feet go up onto it and down into the house
    const step = STEP[v.spec.kind], [sx, sz] = toW(step.x === 'door' ? v.doorX : 0, sh.plan.D / 2 + step.z);
    floors.push({ cx: sx, cz: sz, hx: step.w / 2, hz: step.d / 2, rot: -yaw, y: h.y + step.top, surface: step.surface });
    const paint = DOOR_PAINT[key % DOOR_PAINT.length]!;
    sh.plan.exits.forEach((e, i) => { doors.push(doorIn(e, `${key}:x${i}`, i === 0 ? h.access.frontLocked : h.access.backLocked, true, toW, yaw, h.y)); paints.push(paint); });
    // inner doors take the daylight where they hang (a door deep in the house is as dim as the walls round it)
    sh.plan.openings.forEach((o, i) => { if (!o.door) return; const d = doorIn(o, `${key}:d${i}`, false, false, toW, yaw, h.y); const r = rnd(); if (r < 0.55) d.angle = d.target = r < 0.25 ? 1.5 : 0.25 + r * 1.6; doors.push(d);
      const nx = o.axis === 'z' ? 1 : 0, nz = o.axis === 'x' ? 1 : 0, day = 0.5 * (daylightAt(sh, walls, o.x + nx * 0.3, 1.2, o.z + nz * 0.3, nx, 0, nz) + daylightAt(sh, walls, o.x - nx * 0.3, 1.2, o.z - nz * 0.3, -nx, 0, -nz)); paints.push(INNER_PAINT.clone().multiplyScalar(Math.min(1, 0.15 + day * 1.2))); });
  }
  return { doors: doors.length ? new DoorSet(doors, paints, ox, oz, world.lib.env) : null, floors, knobs, indoors };
}

/** The front step of each kind of house (House.ts): its size, how far in front of the wall, its top, and what it is made of. */
const STEP: Record<'colonial' | 'cottage' | 'ranch', { x: 'door' | 'centre'; z: number; w: number; d: number; top: number; surface: FloorRect['surface'] }> = {
  colonial: { x: 'centre', z: 0.85, w: 1.9, d: 1.7, top: 0.24, surface: 'concrete' },
  cottage: { x: 'centre', z: 1.05, w: 7.6, d: 2.0, top: 0.2, surface: 'wood' },
  ranch: { x: 'door', z: 0.75, w: 2.2, d: 1.5, top: 0.22, surface: 'concrete' },
};
