import { Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Scene, type Texture } from 'three';
import { mulberry32 } from '../core/Rng';
import type { Collider, CollisionWorld } from '../physics/Collision2D';
import { buildFences, type FenceRun, type FenceStyle } from './Fences';
import type { LotSpec, StreetGrade } from './Grading';
import { buildHouse, makeHouseMesh, makeWindowCards, type HouseKind, type HouseParts, type HouseSpec } from './House';
import { BACK_D, FAR_D, HOUSE_FRONT_X, SIDEWALK_OUT, Z_FAR } from './Layout';
import { buildBush, buildTree, createFoliageMaterials, type TreeOpts, type TreeParts } from './TreeGen';
import { prepareScannedTrees } from './ScannedTrees';
import { PROP_COLLIDER, buildProps, type PropItem, type PropKind } from './Yard';

/** Concrete foundation under a house, reaching down to the lowest ground under its footprint (houses sit on level pads on sloping ground). */
export interface Skirt { x: number; z: number; rot: number; w: number; d: number; yBottom: number; yTop: number }
export interface CarSpot { x: number; z: number; ry: number; tint: number }
export interface NeighborhoodResult { /** world positions of wall lanterns (porch / garage) */ porchLights: Array<{ x: number; y: number; z: number }>; skirts: Skirt[]; mailboxes: Array<{ x: number; z: number; face: number; y: number }>; carSpots: CarSpot[]; stats: { houses: number; trees: number; bushes: number; props: number; fenceMetres: number; fenceTriangles: number; lots: number } }

interface Lot { mesh: Group; extent: { min: number; max: number }; side: -1 | 1; edgeNear: number; edgeFar: number; zc: number; spec: HouseSpec; parts: HouseParts; z0: number; doorZ: number; driveZ: number | null }

const TREES: Array<TreeOpts & { seed: number }> = [
  { seed: 11, height: 9.5, leafiness: 0.80, trunkR: 0.27, spread: 1.00, lean: 0.10, autumn: 0.40 },
  { seed: 23, height: 11.0, leafiness: 0.62, trunkR: 0.30, spread: 1.05, lean: 0.14, autumn: 0.80 },
  { seed: 37, height: 8.5, leafiness: 0.36, trunkR: 0.24, spread: 0.95, lean: 0.20, autumn: 0.95 },
  { seed: 41, height: 10.0, leafiness: 0.00, trunkR: 0.27, spread: 1.05, lean: 0.16, autumn: 0.50 },
  { seed: 53, height: 12.5, leafiness: 0.78, trunkR: 0.34, spread: 1.15, lean: 0.08, autumn: 0.55 },
  { seed: 67, height: 7.5, leafiness: 0.90, trunkR: 0.20, spread: 0.90, lean: 0.12, autumn: 0.15 },
];

/** `treeModel`: the decoded detailed-tree GLB (front lawns use it when present; yards and the far background use the generated trees). */
export function buildNeighborhood(scene: Scene, collision: CollisionWorld, env: Texture | null, treeModel: Group | null, grade: StreetGrade): NeighborhoodResult {
  const scanned = treeModel ? prepareScannedTrees(treeModel) : [];
  const scannedSpots: Array<{ x: number; z: number; v: number; s: number }> = [];
  const cards = makeWindowCards();
  const mailboxes: NeighborhoodResult['mailboxes'] = []; const carSpots: CarSpot[] = [];
  const props: PropItem[] = []; const fences: FenceRun[] = [];
  const stats = { houses: 0, trees: 0, bushes: 0, props: 0, fenceMetres: 0, fenceTriangles: 0, lots: 0 };
  const rnd = mulberry32(31337);
  const taken: Array<{ x: number; z: number; r: number }> = [];
  const free = (x: number, z: number, r: number): boolean => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
  const claim = (x: number, z: number, r: number): void => { taken.push({ x, z, r }); };
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T;

  // ------------------------------------------------------------------ lots + houses
  const lots: Lot[] = [];
  const houses = new Group(); scene.add(houses); let hi = 0;
  for (const side of [-1, 1] as const) {
    const s = side < 0 ? -1 : 1;                      // local x -> world z sign (left houses are rotated +90°)
    let edge = (side < 0 ? 9 : 3) + rnd() * 4;
    while (edge > Z_FAR + 28) {
      const kind: HouseKind = rnd() < 0.34 ? 'colonial' : rnd() < 0.42 ? 'cottage' : 'ranch';
      const garage: HouseSpec['garage'] = kind === 'cottage' ? (rnd() < 0.25 ? (rnd() < 0.5 ? 'left' : 'right') : 'none') : rnd() < 0.82 ? (rnd() < 0.5 ? 'left' : 'right') : 'none';
      const spec: HouseSpec = { kind, colorway: Math.floor(rnd() * 8), seed: 101 + hi * 7, garage, litWindows: rnd() < 0.2 ? 1 : 0 };
      hi++;
      const parts = buildHouse(spec);
      const extent = parts.extent.max - parts.extent.min;
      const width = Math.max(extent + 5.2 + rnd() * 3.2, 15.5);
      const zc = edge - width / 2; const cLocal = (parts.extent.min + parts.extent.max) / 2;
      const z0 = zc - s * cLocal;                      // so that house+garage are centred in the lot
      const g = makeHouseMesh(parts, spec, cards, env);
      g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.position.set(side * (HOUSE_FRONT_X + parts.footprint.d / 2), 0.04, z0);
      houses.add(g);
      const th = g.rotation.y, cs = Math.cos(th), sn = Math.sin(th), rc = -th; const W = parts.footprint.w, D = parts.footprint.d;
      const toW = (lx: number, lz: number): [number, number] => [g.position.x + lx * cs + lz * sn, g.position.z - lx * sn + lz * cs];
      collision.addBox(g.position.x, g.position.z, W / 2, D / 2, rc, 'house');
      let driveZ: number | null = null;
      if (spec.garage !== 'none') {
        const gx = (spec.garage === 'left' ? -1 : 1) * (W / 2 + 1.95); const [wx, wz] = toW(gx, D / 2 - 3.1); collision.addBox(wx, wz, 2.0, 3.1, rc, 'garage'); driveZ = z0 + s * gx;
      }
      const doorLocal = spec.kind === 'ranch' ? 2.4 : 0; const doorZ = z0 + s * doorLocal;
      { const [px, pz] = spec.kind === 'cottage' ? toW(0, D / 2 + 1.05) : spec.kind === 'ranch' ? toW(doorLocal, D / 2 + 0.75) : toW(0, D / 2 + 0.85);
        collision.addBox(px, pz, spec.kind === 'cottage' ? W / 2 : spec.kind === 'ranch' ? 1.1 : 0.95, spec.kind === 'cottage' ? 1.05 : 0.8, rc, 'porch'); }
      stats.houses++;
      lots.push({ mesh: g, extent: parts.extent, side, edgeNear: edge, edgeFar: edge - width, zc, spec, parts, z0, doorZ, driveZ });
      edge -= width;
    }
  }
  stats.lots = lots.length;

  // ------------------------------------------------------------------ grading: each lot gets its own level, houses and their foundation skirts follow
  const specs: LotSpec[] = lots.map((l) => ({ side: l.side, zNear: l.edgeNear, zFar: l.edgeFar, zPlateau: l.zc, halfPlateau: (l.extent.max - l.extent.min) / 2 + 1.0, zDoor: l.doorZ, zDrive: l.driveZ, stoop: l.spec.kind === 'cottage' ? 2.3 : 1.9, footD: l.parts.footprint.d, key: l.spec.seed }));
  grade.setLots(specs);
  const skirts: Skirt[] = []; const porchLights: NeighborhoodResult['porchLights'] = [];
  lots.forEach((l, i) => {
    const gl = grade.lots[i]!; l.mesh.position.y = gl.houseY;
    const th = l.mesh.rotation.y, cs = Math.cos(th), sn = Math.sin(th), D = l.parts.footprint.d; let low = Infinity;
    const toW = (lx: number, lz: number): [number, number] => [l.mesh.position.x + lx * cs + lz * sn, l.mesh.position.z - lx * sn + lz * cs];
    for (let a = 0; a <= 4; a++) for (const lz of [-D / 2, 0, D / 2]) { const [wx, wz] = toW(l.extent.min + (l.extent.max - l.extent.min) * a / 4, lz); low = Math.min(low, grade.base(wx, wz)); }
    for (const [lx, ly, lz] of l.parts.lightPoints) { const [wx, wz] = toW(lx, lz); porchLights.push({ x: wx, y: gl.houseY + ly, z: wz }); }
    const [cx, cz] = toW((l.extent.min + l.extent.max) / 2, 0);
    skirts.push({ x: cx, z: cz, rot: th, w: l.extent.max - l.extent.min + 0.1, d: D + 0.1, yBottom: low - 0.15, yTop: gl.houseY + 0.08 });
  });

  // ------------------------------------------------------------------ per-lot: pads, mailboxes, fences, props, plants
  const treeSpots: Array<{ x: number; z: number; v: number; s: number }> = [];
  const bushSpots: Array<{ x: number; z: number; s: number; v: number }> = [];
  const fenceStyle = (): FenceStyle | null => { const r = rnd(); return r < 0.34 ? 'privacy' : r < 0.55 ? 'picket' : r < 0.78 ? 'chainlink' : null; };
  const splitRun = (style: FenceStyle, axis: 'x' | 'z', fixed: number, a: number, b: number, gaps: Array<[number, number]>): void => {
    const lo = Math.min(a, b), hi2 = Math.max(a, b); const cuts = gaps.filter(([g0, g1]) => g1 > lo && g0 < hi2).sort((p, q) => p[0] - q[0]); let cur = lo;
    const emit = (u0: number, u1: number): void => { if (u1 - u0 < 0.5) return; fences.push(axis === 'x' ? { style, x0: u0, z0: fixed, x1: u1, z1: fixed } : { style, x0: fixed, z0: u0, x1: fixed, z1: u1 }); };
    for (const [g0, g1] of cuts) { emit(cur, Math.max(cur, g0)); cur = Math.max(cur, g1); }
    emit(cur, hi2);
  };
  const lotLine = new Map<string, FenceStyle | null>();                      // one style per shared lot line
  for (const lot of lots) {
    const { side, parts } = lot; const D = parts.footprint.d;
    const houseBackD = HOUSE_FRONT_X + D;
    // ---- mailbox
    const mz = Math.min(lot.edgeNear - 1.5, Math.max(lot.edgeFar + 1.5, (lot.driveZ ?? lot.doorZ) + 2.9));
    mailboxes.push({ x: side * (SIDEWALK_OUT + 0.55), z: mz, face: -side, y: 0 });
    // ---- fences: shared lot lines (side), back line, optional front line
    const drawLine = (z: number, st: FenceStyle | null): void => {
      if (!st || z > 20 || z < Z_FAR + 30) return;
      const d0 = st === 'privacy' ? HOUSE_FRONT_X + 0.5 : st === 'picket' ? SIDEWALK_OUT + 2.0 : SIDEWALK_OUT + 0.9;
      const nearPole = side < 0 && [16, -20, -56, -92, -128, -164, -200].some((pz) => Math.abs(pz - z) < 0.7);
      splitRun(st, 'x', z, side * (nearPole ? Math.max(d0, 7.0) : d0), side * BACK_D, []);
    };
    for (const z of [lot.edgeNear, lot.edgeFar]) {
      const key = `${side}:${z.toFixed(2)}`; if (lotLine.has(key)) continue;
      const st = fenceStyle(); lotLine.set(key, st); drawLine(z, st);
    }
    // back line + (sometimes) a front line
    const backStyle: FenceStyle = rnd() < 0.55 ? 'privacy' : rnd() < 0.6 ? 'chainlink' : 'picket';
    splitRun(backStyle, 'z', side * BACK_D, lot.edgeNear - 0.05, lot.edgeFar + 0.05, []);
    const frontStyle: FenceStyle | null = rnd() < 0.28 ? (rnd() < 0.6 ? 'picket' : 'chainlink') : null; const dmin = frontStyle ? 8.7 : 7.4;
    if (frontStyle) {
      const gaps: Array<[number, number]> = [[lot.doorZ - 0.85, lot.doorZ + 0.85]]; if (lot.driveZ !== null) gaps.push([lot.driveZ - 2.2, lot.driveZ + 2.2]);
      splitRun(frontStyle, 'z', side * (SIDEWALK_OUT + 2.4), lot.edgeNear - 0.05, lot.edgeFar + 0.05, gaps);
    }
    // ---- curbside: bins, hydrant
    const face = -side * Math.PI / 2;
    if (rnd() < 0.5) { const bz = (lot.driveZ ?? lot.doorZ) + (rnd() < 0.5 ? 2.6 : -2.6); props.push({ kind: 'bin', x: side * (SIDEWALK_OUT + 0.45), z: bz, ry: face + (rnd() - 0.5) * 0.4 }, { kind: 'recycle', x: side * (SIDEWALK_OUT + 0.5), z: bz + 0.8, ry: face + (rnd() - 0.5) * 0.4 }); }
    else if (rnd() < 0.5) props.push({ kind: 'bin', x: side * (HOUSE_FRONT_X + D * 0.25), z: lot.edgeFar + 1.2, ry: face });
    if (rnd() < 0.3) props.push({ kind: 'hydrant', x: side * (SIDEWALK_OUT + 0.45), z: lot.edgeNear - 0.8, ry: face });
    // ---- driveway: hoop, parked car
    if (lot.driveZ !== null) {
      if (rnd() < 0.4) { const up = rnd() < 0.5; props.push({ kind: 'hoop', x: side * (SIDEWALK_OUT + 3.0), z: lot.driveZ + (up ? 2.4 : -2.4), ry: up ? Math.PI : 0 }); }
      if (rnd() < 0.34) carSpots.push({ x: side * (HOUSE_FRONT_X - 4.4), z: lot.driveZ, ry: -side * Math.PI / 2, tint: rnd() });
    }
    // ---- front lawn: tree, toys, planters
    const lo = lot.edgeFar + 1.8, hi3 = lot.edgeNear - 1.8;
    const avoid = (x: number, z: number, r: number): boolean => Math.abs(z - lot.doorZ) > 1.6 + r && (lot.driveZ === null || Math.abs(z - lot.driveZ) > 2.4 + r) && free(x, z, r);
    if (rnd() < 0.6) for (let k = 0; k < 8; k++) { const z = lo + rnd() * (hi3 - lo), d = dmin + rnd() * 3.2; if (avoid(side * d, z, 1.6)) { const v6 = Math.floor(rnd() * 6), sc = 0.85 + rnd() * 0.35; if (scanned.length) scannedSpots.push({ x: side * d, z, v: [0, 2, 2, 1, 0, 2][v6]! % scanned.length, s: sc }); else treeSpots.push({ x: side * d, z, v: v6, s: sc }); claim(side * d, z, 1.6); break; } }
    if (rnd() < 0.30) for (let k = 0; k < 6; k++) { const z = lo + rnd() * (hi3 - lo), d = dmin + rnd() * 3.5; if (avoid(side * d, z, 0.8)) { props.push({ kind: pick<PropKind>(['bike', 'ball', 'ball', 'wheelbarrow']), x: side * d, z, ry: rnd() * 6.28 }); claim(side * d, z, 0.8); break; } }
    if (rnd() < 0.25) props.push({ kind: 'planter', x: side * (HOUSE_FRONT_X - 1.0), z: lot.doorZ + (rnd() < 0.5 ? -1.3 : 1.3), ry: 0 });
    if (rnd() < 0.08) props.push({ kind: 'sign', x: side * (SIDEWALK_OUT + 1.2), z: lot.zc + (rnd() - 0.5) * 3, ry: -side * Math.PI / 2 });
    // ---- foundation bushes along the front wall + a couple of corner shrubs
    const garageZ = lot.driveZ;
    for (let z = lot.z0 - parts.footprint.w / 2 + 0.6; z < lot.z0 + parts.footprint.w / 2 - 0.4; z += 1.9 + rnd() * 1.1) {
      if (z > lot.edgeNear - 1.0 || z < lot.edgeFar + 1.0) continue;
      if (Math.abs(z - lot.doorZ) < 1.5 || (garageZ !== null && Math.abs(z - garageZ) < 2.3)) continue;
      const r = 0.55 + rnd() * 0.45; bushSpots.push({ x: side * (HOUSE_FRONT_X - 0.55 - r * 0.5), z, s: r, v: Math.floor(rnd() * 3) });
    }
    for (let k = 0; k < 2; k++) { const z = rnd() < 0.5 ? lot.edgeNear - 1.0 - rnd() * 0.8 : lot.edgeFar + 1.0 + rnd() * 0.8; const d = 6.2 + rnd() * 6.5; if (free(side * d, z, 0.7)) { bushSpots.push({ x: side * d, z, s: 0.7 + rnd() * 0.5, v: Math.floor(rnd() * 3) }); claim(side * d, z, 0.7); } }
    // ---- back yard
    const bd0 = houseBackD + 2.5, bd1 = BACK_D - 1.8;
    const spots: Array<[PropKind, number]> = [['shed', 3.4], ['swing', 3.0], ['trampoline', 2.4], ['grill', 1.0], ['clothesline', 3.2], ['wood', 1.3], ['doghouse', 1.2], ['chair', 0.9], ['wheelbarrow', 0.9]];
    const nProps = 2 + Math.floor(rnd() * 3);
    for (let n = 0, tries = 0; n < nProps && tries < 40; tries++) {
      const [kind, r] = pick(spots); const d = bd0 + r + rnd() * Math.max(0.1, bd1 - bd0 - 2 * r); const z = lot.edgeFar + 1.5 + r + rnd() * Math.max(0.1, lot.edgeNear - lot.edgeFar - 3.0 - 2 * r);
      if (kind === 'clothesline' && lot.edgeNear - lot.edgeFar < 9) continue;
      if (!free(side * d, z, r)) continue; claim(side * d, z, r);
      props.push({ kind, x: side * d, z, ry: kind === 'shed' ? face : kind === 'clothesline' ? Math.PI / 2 : rnd() * 6.28 });
      if (kind === 'chair') { props.push({ kind: 'chair', x: side * d + 0.7, z: z + 0.2, ry: rnd() * 6.28 }); }
      n++;
    }
    for (let k = 0, placed = 0; k < 20 && placed < 2; k++) { const d = bd0 + 1 + rnd() * (bd1 - bd0 - 2); const z = lot.edgeFar + 2 + rnd() * (lot.edgeNear - lot.edgeFar - 4); if (free(side * d, z, 2.2)) { treeSpots.push({ x: side * d, z, v: Math.floor(rnd() * 6), s: 0.9 + rnd() * 0.4 }); claim(side * d, z, 2.2); placed++; } }
    // back hedge of shrubs along the back line, and big trees behind it
    for (let z = lot.edgeFar + 1; z < lot.edgeNear - 1; z += 2.6 + rnd() * 3.0) if (rnd() < 0.7) bushSpots.push({ x: side * (BACK_D - 0.9 - rnd() * 0.8), z, s: 0.8 + rnd() * 0.7, v: Math.floor(rnd() * 3) });
    treeSpots.push({ x: side * (BACK_D + 3 + rnd() * 7), z: lot.zc + (rnd() - 0.5) * (lot.edgeNear - lot.edgeFar) * 0.7, v: 4, s: 1.0 + rnd() * 0.35 });
    if (rnd() < 0.6) treeSpots.push({ x: side * (BACK_D + 9 + rnd() * 9), z: lot.zc + (rnd() - 0.5) * 14, v: Math.floor(rnd() * 6), s: 1.0 + rnd() * 0.4 });
  }

  // ------------------------------------------------------------------ far row of houses behind the back fences (silhouettes in the fog)
  for (const side of [-1, 1] as const) {
    let z = 14 + rnd() * 8;
    while (z > Z_FAR + 20) {
      const kind: HouseKind = pick<HouseKind>(['colonial', 'cottage', 'ranch', 'ranch']); const spec: HouseSpec = { kind, colorway: Math.floor(rnd() * 8), seed: 900 + hi++, garage: 'none', litWindows: 0 };
      const parts = buildHouse(spec); const g = makeHouseMesh(parts, spec, cards, env, true);
      g.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2; g.position.set(side * (FAR_D + parts.footprint.d / 2), grade.groundY(side * (FAR_D + parts.footprint.d / 2), z) - 0.02, z); houses.add(g);
      z -= parts.footprint.w + 7 + rnd() * 9;
    }
  }

  // ------------------------------------------------------------------ build meshes: fences, props, trees, shrubs
  const fb = buildFences(fences, 4242, (x, z) => grade.groundY(x, z)); scene.add(fb.group); stats.fenceMetres = fb.stats.metres; stats.fenceTriangles = fb.stats.triangles;
  for (const c of fb.colliders) { const b = collision.addBox(c.cx, c.cz, c.hx, c.hz, 0, 'fence'); (b as Collider).top = c.top; }
  for (const p of props) p.y = grade.groundY(p.x, p.z);
  const pm = buildProps(props); if (pm) scene.add(pm); stats.props = props.length;
  for (const p of props) { const c = PROP_COLLIDER[p.kind]; if (!c) continue; if ('r' in c) collision.addCircle(p.x, p.z, c.r * (p.s ?? 1), 'prop'); else { const q = Math.abs(Math.sin(p.ry)) > 0.7; collision.addBox(p.x, p.z, q ? c.hz : c.hx, q ? c.hx : c.hz, 0, 'prop'); } }

  const mats = createFoliageMaterials();
  const q = new Quaternion(); const up = new Vector3(0, 1, 0); const prng = mulberry32(777);
  const instance = (parts: TreeParts, spots: Array<{ x: number; z: number; s: number }>, castShadow: boolean): void => {
    if (!spots.length) return;
    // spatial chunks (60 m of street each) so view-frustum and shadow-frustum culling can drop whole groups of trees
    const chunks = new Map<number, Array<{ x: number; z: number; s: number }>>();
    for (const p of spots) { const k = Math.floor((p.z - Z_FAR) / 60); (chunks.get(k) ?? chunks.set(k, []).get(k))!.push(p); }
    for (const list of chunks.values()) {
      const ms = list.map((p) => { q.setFromAxisAngle(up, prng() * 6.283); return new Matrix4().compose(new Vector3(p.x, grade.groundY(p.x, p.z) - 0.02, p.z), q, new Vector3(p.s, p.s * (0.92 + prng() * 0.16), p.s)); });
      const bark = new InstancedMesh(parts.bark, mats.bark, ms.length); const leaf = new InstancedMesh(parts.leaves, mats.leaf, ms.length);
      ms.forEach((m, i) => { bark.setMatrixAt(i, m); leaf.setMatrixAt(i, m); });
      bark.castShadow = castShadow; leaf.castShadow = castShadow; bark.receiveShadow = true; leaf.receiveShadow = true; leaf.customDepthMaterial = mats.leafDepth;
      bark.computeBoundingSphere(); leaf.computeBoundingSphere(); scene.add(bark, leaf);
    }
  };
  TREES.forEach((o, v) => {
    const parts = buildTree(o.seed, o); const spots = treeSpots.filter((t) => t.v === v);
    instance(parts, spots, true); stats.trees += spots.length;
    for (const t of spots) collision.addCircle(t.x, t.z, Math.max(0.3, o.trunkR * t.s * 1.25), 'tree');
  });
  // detailed (scanned) trees on the front lawns: instance matrix = placement × the mesh's own local matrix (keeps the model's dequantisation scale)
  scanned.forEach((st, v) => {
    const spots = scannedSpots.filter((s) => s.v === v); if (!spots.length) return;
    const chunks = new Map<number, Array<{ x: number; z: number; s: number }>>();
    for (const p of spots) { const k = Math.floor((p.z - Z_FAR) / 60); (chunks.get(k) ?? chunks.set(k, []).get(k))!.push(p); }
    for (const list of chunks.values()) {
      const bark = new InstancedMesh(st.bark, st.barkMat, list.length); const leaf = new InstancedMesh(st.leaves, st.leafMat, list.length);
      list.forEach((p, i) => { q.setFromAxisAngle(up, prng() * 6.283); const place = new Matrix4().compose(new Vector3(p.x, grade.groundY(p.x, p.z) - 0.02, p.z), q, new Vector3(p.s, p.s, p.s)); bark.setMatrixAt(i, place.clone().multiply(st.barkLocal)); leaf.setMatrixAt(i, place.clone().multiply(st.leafLocal)); });
      for (const m of [bark, leaf]) { m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); }
      leaf.customDepthMaterial = st.leafDepth; scene.add(bark, leaf);
    }
    stats.trees += spots.length; for (const t of spots) collision.addCircle(t.x, t.z, Math.max(0.3, st.trunkR * t.s * 1.6), 'tree');
  });
  [301, 302, 303].forEach((seed, v) => { const parts = buildBush(seed, 1.0, 0.45 + v * 0.2); const spots = bushSpots.filter((b) => b.v === v); instance(parts, spots, false); stats.bushes += spots.length; for (const b of spots) if (b.s > 0.8) collision.addCircle(b.x, b.z, b.s * 0.5, 'bush'); });
  for (const m of mailboxes) m.y = grade.groundY(m.x, m.z);
  return { porchLights, skirts, mailboxes, carSpots, stats };
}
