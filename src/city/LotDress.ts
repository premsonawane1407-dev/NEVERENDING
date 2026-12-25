/**
 * Everything that lives on the lots of one street, decided in the street's own frame (x = lateral, z = -arc length): houses, foundation
 * skirts, fences, yard props, trees, shrubs, mailboxes, parked cars, porch lights and their collision footprints. Pure and deterministic
 * (seeded per lot), so a street rebuilds identically when the player comes back. RoadMesh/LotBuild turn the result into world meshes.
 * The rules are those of the Lab street (world/Neighborhood.ts) with the district of each lot changing the mood:
 *   established: tidy lawns, picket/privacy fences, lit windows, props
 *   quiet:       large wooded lots, few fences, long driveways, mature trees
 *   neglected:   overgrown yards, chain-link or no fences, dead windows, abandoned cars, piles of junk, no porch lights
 */
import { mulberry32 } from '../core/Rng';
import type { FenceRun, FenceStyle } from '../world/Fences';
import { HOUSE_FRONT_X, SIDEWALK_OUT } from '../world/Layout';
import { GROUND, FERNS, GROUND_SOLID, PINE, type GroundItem } from './FloraSpecs';
import { PACK, carKindFor, type CarKind, type PackItem } from './PackSpecs';
import type { PropItem, PropKind } from '../world/Yard';
import { PROP_COLLIDER } from '../world/Yard';
import type { CityWorld, EdgeCtx } from './CityWorld';
import type { CityLot } from './Lots';
import { accessOf, type Access } from '../world/interiors/access';

export interface FrameBox { kind: 'box'; cx: number; cz: number; hx: number; hz: number; rot: number; tag: string }
export interface FrameCircle { kind: 'circle'; x: number; z: number; r: number; tag: string }
export type FrameCollider = FrameBox | FrameCircle;
export interface DressedHouse { variant: number; x: number; z: number; ry: number; y: number; neglect: number; lot: CityLot; /** which doors open and whether it can be walked into (interiors/access.ts) */ access: Access }
export interface Skirt { x: number; z: number; rot: number; w: number; d: number; yBottom: number; yTop: number }
export interface Spot { x: number; z: number; v: number; s: number }
export interface CarSpot { x: number; z: number; ry: number; tint: number; abandoned: boolean; kind: CarKind }
export interface EdgeDress {
  houses: DressedHouse[]; skirts: Skirt[]; fences: FenceRun[]; props: PropItem[]; trees: Spot[]; scanned: Spot[]; bushes: Spot[];
  mailboxes: Array<{ x: number; z: number; face: number }>; cars: CarSpot[]; porchLights: Array<{ x: number; y: number; z: number }>; colliders: FrameCollider[];
  /** pieces of the downloaded prop pack (curbside litter, dumpsters, cones ...): see PackSpecs.ts */ pack: PackItem[];
  /** pines of the downloaded tree model (s = scale) */ pines: Spot[]; /** grass tufts, daisies, ferns, willow shrubs of the downloaded plants: see FloraSpecs.ts */ ground: GroundItem[];
}

export const TREE_VARIANTS = 6, BUSH_VARIANTS = 3, SCANNED_VARIANTS = 3;
const pickOf = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length)] as T;

export function dressEdge(world: CityWorld, ctx: EdgeCtx, scannedCount: number): EdgeDress {
  const out: EdgeDress = { houses: [], skirts: [], fences: [], props: [], trees: [], scanned: [], bushes: [], mailboxes: [], cars: [], porchLights: [], colliders: [], pack: [], pines: [], ground: [] };
  const grade = ctx.grade, lib = world.lib; const taken: Array<{ x: number; z: number; r: number }> = [];
  const free = (x: number, z: number, r: number): boolean => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
  const claim = (x: number, z: number, r: number): void => { taken.push({ x, z, r }); };
  const lotLine = new Map<string, FenceStyle | null>();
  const splitRun = (style: FenceStyle, axis: 'x' | 'z', fixed: number, a: number, b: number, gaps: Array<[number, number]>, maxLen = 99): void => {
    const lo = Math.min(a, b), hi = Math.max(a, b); const cuts = gaps.filter(([g0, g1]) => g1 > lo && g0 < hi).sort((p, q) => p[0] - q[0]); let cur = lo;
    const emit = (u0: number, u1: number): void => {
      if (u1 - u0 < 0.5) return; const n = Math.max(1, Math.ceil((u1 - u0) / maxLen));
      for (let i = 0; i < n; i++) { const p0 = u0 + ((u1 - u0) * i) / n, p1 = u0 + ((u1 - u0) * (i + 1)) / n; out.fences.push(axis === 'x' ? { style, x0: p0, z0: fixed, x1: p1, z1: fixed } : { style, x0: fixed, z0: p0, x1: fixed, z1: p1 }); }
    };
    for (const [g0, g1] of cuts) { emit(cur, Math.max(cur, g0)); cur = Math.max(cur, g1); }
    emit(cur, hi);
  };

  for (const lot of ctx.lots) {
    const rnd = mulberry32(lot.key), vr = mulberry32((lot.key ^ 0x2c1b3a) >>> 0), side = lot.side, v = lib.variants[lot.variant]!, parts = v.parts, spec = v.spec, D = parts.footprint.d, W = parts.footprint.w;
    const zone = lot.zone, neglected = zone === 'neglected', quiet = zone === 'quiet';
    const edgeNear = lot.zNear, edgeFar = lot.zFar, backD = lot.backD, houseBackD = HOUSE_FRONT_X + D;
    // the lawn's detailed trees: the three small-tree models, now and then one of the collection's broadleaf trees (indices >= 3) instead; own PRNG, the rest of the layout is unchanged
    const scannedVariant = (v6: number): number => { const base = [0, 2, 2, 1, 0, 2][v6]! % Math.min(3, scannedCount); return scannedCount > 3 && vr() < 0.4 ? 3 + Math.floor(vr() * (scannedCount - 3)) : base; };
    const neglect = neglected ? 0.55 + rnd() * 0.45 : quiet ? 0.1 + rnd() * 0.15 : rnd() * 0.12;
    // ---- house
    const hx = side * (HOUSE_FRONT_X + D / 2), ry = side < 0 ? Math.PI / 2 : -Math.PI / 2, cs = Math.cos(ry), sn = Math.sin(ry), rc = -ry;
    const toW = (lx: number, lz: number): [number, number] => [hx + lx * cs + lz * sn, lot.z0 - lx * sn + lz * cs];
    const access = accessOf(lot.key, zone, !v.glb);
    out.houses.push({ variant: lot.variant, x: hx, z: lot.z0, ry, y: lot.houseY + (v.glb ? 0.10 : 0.04), neglect, lot, access });
    if (v.glb?.spec.colliders) {            // an enterable building: the walls only (the doorway stays open)
      for (const [bx, bz, bhx, bhz] of v.glb.spec.colliders) { const [wx, wz] = toW(bx, bz); out.colliders.push({ kind: 'box', cx: wx, cz: wz, hx: bhx, hz: bhz, rot: rc, tag: 'house' }); }
      for (const p of v.glb.spec.props ?? []) { const [wx, wz] = toW(p.x, p.z); out.props.push({ kind: p.kind, x: wx, z: wz, ry: p.ry + ry, y: 0.10 }); }
    } else if (!access.enterable) out.colliders.push({ kind: 'box', cx: hx, cz: lot.z0, hx: W / 2, hz: D / 2, rot: rc, tag: 'house' });   // (a walk-in house's walls are added by LotBuild from its plan)
    if (spec.garage !== 'none') { const gx = (spec.garage === 'left' ? -1 : 1) * (W / 2 + 1.95); const [wx, wz] = toW(gx, D / 2 - 3.1); out.colliders.push({ kind: 'box', cx: wx, cz: wz, hx: 2.0, hz: 3.1, rot: rc, tag: 'garage' }); }
    if (!v.glb && access.enterable) {      // a walk-in house: the porch posts stand, the step can be walked over
      const posts: Array<[number, number]> = spec.kind === 'colonial' ? [[-0.7, D / 2 + 1.3], [0.7, D / 2 + 1.3]] : spec.kind === 'ranch' ? [[v.doorX - 0.95, D / 2 + 1.4], [v.doorX + 0.95, D / 2 + 1.4]] : [-W / 2 + 0.4, -1.5, 1.5, W / 2 - 0.4].map((px): [number, number] => [px, D / 2 + 1.9]);
      for (const [lx, lz] of posts) { const [wx, wz] = toW(lx, lz); out.colliders.push({ kind: 'circle', x: wx, z: wz, r: 0.1, tag: 'post' }); }
    } else if (!v.glb) { const doorLocal = v.doorX; const [px, pz] = spec.kind === 'cottage' ? toW(0, D / 2 + 1.05) : spec.kind === 'ranch' ? toW(doorLocal, D / 2 + 0.75) : toW(0, D / 2 + 0.85);
      out.colliders.push({ kind: 'box', cx: px, cz: pz, hx: spec.kind === 'cottage' ? W / 2 : spec.kind === 'ranch' ? 1.1 : 0.95, hz: spec.kind === 'cottage' ? 1.05 : 0.8, rot: rc, tag: 'porch' }); }
    // foundation skirt down to the lowest ground under the footprint (houses sit on level pads on sloping ground)
    { let low = Infinity; const ext = parts.extent;
      for (let a = 0; a <= 4; a++) for (const lz of [-D / 2, 0, D / 2]) { const [wx, wz] = toW(ext.min + ((ext.max - ext.min) * a) / 4, lz); low = Math.min(low, grade.base(wx, wz)); }
      const [cx, cz] = toW((ext.min + ext.max) / 2, 0); out.skirts.push({ x: cx, z: cz, rot: ry, w: ext.max - ext.min + 0.1, d: D + 0.1, yBottom: low - 0.15, yTop: lot.houseY + (v.glb ? 0.10 : 0.08) }); }
    if (!neglected) for (const [lx, ly, lz] of parts.lightPoints) { const [wx, wz] = toW(lx, lz); out.porchLights.push({ x: wx, y: lot.houseY + ly, z: wz }); }

    // ---- mailbox, fences
    const mz = Math.min(edgeNear - 1.5, Math.max(edgeFar + 1.5, (lot.driveZ ?? lot.doorZ) + 2.9));
    out.mailboxes.push({ x: side * (SIDEWALK_OUT + 0.55), z: mz, face: -side });
    const fenceStyle = (): FenceStyle | null => { const r = rnd(); return neglected ? (r < 0.5 ? 'chainlink' : r < 0.62 ? 'privacy' : null) : quiet ? (r < 0.12 ? 'picket' : r < 0.22 ? 'privacy' : null) : r < 0.34 ? 'privacy' : r < 0.55 ? 'picket' : r < 0.78 ? 'chainlink' : null; };
    const drawLine = (z: number, st: FenceStyle | null): void => {
      if (!st) return; const d0 = st === 'privacy' ? HOUSE_FRONT_X + 0.5 : st === 'picket' ? SIDEWALK_OUT + 2.0 : SIDEWALK_OUT + 0.9;
      splitRun(st, 'x', z, side * d0, side * backD, []);
    };
    for (const z of [edgeNear, edgeFar]) { const key = `${side}:${z.toFixed(2)}`; if (lotLine.has(key)) continue; const st = fenceStyle(); lotLine.set(key, st); drawLine(z, st); }
    const br = rnd(); const backStyle: FenceStyle | null = neglected ? (br < 0.4 ? 'chainlink' : null) : quiet ? (br < 0.25 ? 'privacy' : null) : br < 0.55 ? 'privacy' : br < 0.82 ? 'chainlink' : 'picket';
    if (backStyle) splitRun(backStyle, 'z', side * backD, edgeNear - 0.05, edgeFar + 0.05, [], 6);
    const frontStyle: FenceStyle | null = !neglected && !quiet && rnd() < 0.28 ? (rnd() < 0.6 ? 'picket' : 'chainlink') : null; const dmin = frontStyle ? 8.7 : 7.4;
    if (frontStyle) { const gaps: Array<[number, number]> = [[lot.doorZ - 0.85, lot.doorZ + 0.85]]; if (lot.driveZ !== null) gaps.push([lot.driveZ - 2.2, lot.driveZ + 2.2]); splitRun(frontStyle, 'z', side * (SIDEWALK_OUT + 2.4), edgeNear - 0.05, edgeFar + 0.05, gaps, 6); }

    // ---- curbside: bins, hydrant, sign
    const face = -side * Math.PI / 2;
    if (rnd() < (neglected ? 0.25 : 0.5)) { const bz = (lot.driveZ ?? lot.doorZ) + (rnd() < 0.5 ? 2.6 : -2.6); out.props.push({ kind: 'bin', x: side * (SIDEWALK_OUT + 0.45), z: bz, ry: face + (rnd() - 0.5) * (neglected ? 1.4 : 0.4) }, { kind: 'recycle', x: side * (SIDEWALK_OUT + 0.5), z: bz + 0.8, ry: face + (rnd() - 0.5) * 0.4 }); }
    else if (rnd() < 0.5) out.props.push({ kind: 'bin', x: side * (HOUSE_FRONT_X + D * 0.25), z: edgeFar + 1.2, ry: face });
    if (rnd() < 0.3) out.props.push({ kind: 'hydrant', x: side * (SIDEWALK_OUT + 0.45), z: edgeNear - 0.8, ry: face });
    if (rnd() < (neglected ? 0.3 : 0.08)) out.props.push({ kind: 'sign', x: side * (SIDEWALK_OUT + 1.2), z: lot.zc + (rnd() - 0.5) * 3, ry: -side * Math.PI / 2 });
    // ---- driveway: hoop, parked car
    if (lot.driveZ !== null) {
      if (!neglected && rnd() < 0.4) { const up = rnd() < 0.5; out.props.push({ kind: 'hoop', x: side * (SIDEWALK_OUT + 3.0), z: lot.driveZ + (up ? 2.4 : -2.4), ry: up ? Math.PI : 0 }); }
      if (rnd() < (neglected ? 0.45 : 0.34)) { const tint = rnd(); out.cars.push({ x: side * (HOUSE_FRONT_X - 4.4), z: lot.driveZ, ry: -side * Math.PI / 2, tint, abandoned: neglected, kind: carKindFor(neglected, tint) }); }
    }
    // ---- front lawn: tree, toys, planters
    const lo = edgeFar + 1.8, hi3 = edgeNear - 1.8;
    const avoid = (x: number, z: number, r: number): boolean => Math.abs(z - lot.doorZ) > 1.6 + r && (lot.driveZ === null || Math.abs(z - lot.driveZ) > 2.4 + r) && free(x, z, r);
    const front = quiet ? 2 : 1;
    for (let n = 0; n < front; n++) if (rnd() < (quiet ? 0.85 : 0.6)) for (let k = 0; k < 8; k++) { const z = lo + rnd() * (hi3 - lo), d = dmin + rnd() * 3.2; if (avoid(side * d, z, 1.6)) { const v6 = Math.floor(rnd() * TREE_VARIANTS), sc = 0.85 + rnd() * 0.45; if (scannedCount > 0) out.scanned.push({ x: side * d, z, v: scannedVariant(v6), s: sc }); else out.trees.push({ x: side * d, z, v: v6, s: sc }); claim(side * d, z, 1.6); break; } }
    if (rnd() < (neglected ? 0.55 : 0.30)) for (let k = 0; k < 6; k++) { const z = lo + rnd() * (hi3 - lo), d = dmin + rnd() * 3.5; if (avoid(side * d, z, 0.8)) { out.props.push({ kind: pickOf<PropKind>(rnd, neglected ? ['wheelbarrow', 'bike', 'wood', 'wheelbarrow'] : ['bike', 'ball', 'ball', 'wheelbarrow']), x: side * d, z, ry: rnd() * 6.28 }); claim(side * d, z, 0.8); break; } }
    if (!neglected && rnd() < 0.25) out.props.push({ kind: 'planter', x: side * (HOUSE_FRONT_X - 1.0), z: lot.doorZ + (rnd() < 0.5 ? -1.3 : 1.3), ry: 0 });
    // ---- foundation bushes + corner shrubs (overgrown yards get many more)
    const garageZ = lot.driveZ; const bushStep = neglected ? 1.1 : 1.9;
    for (let z = lot.z0 - W / 2 + 0.6; z < lot.z0 + W / 2 - 0.4; z += bushStep + rnd() * 1.1) {
      if (z > edgeNear - 1.0 || z < edgeFar + 1.0) continue; if (Math.abs(z - lot.doorZ) < 1.5 || (garageZ !== null && Math.abs(z - garageZ) < 2.3)) continue;
      const r = (0.55 + rnd() * 0.45) * (neglected ? 1.35 : 1); out.bushes.push({ x: side * (HOUSE_FRONT_X - 0.55 - r * 0.5), z, s: r, v: Math.floor(rnd() * 3) });
    }
    for (let k = 0; k < (neglected ? 6 : 2); k++) { const z = rnd() < 0.5 ? edgeNear - 1.0 - rnd() * 3.5 : edgeFar + 1.0 + rnd() * 3.5; const d = 6.2 + rnd() * 6.5; if (free(side * d, z, 0.7)) { out.bushes.push({ x: side * d, z, s: (0.7 + rnd() * 0.5) * (neglected ? 1.4 : 1), v: Math.floor(rnd() * 3) }); claim(side * d, z, 0.7); } }
    // ---- back yard
    const bd0 = houseBackD + 2.5, bd1 = backD - 1.8;
    if (bd1 - bd0 > 3) {
      const spots: Array<[PropKind, number]> = [['shed', 3.4], ['swing', 3.0], ['trampoline', 2.4], ['grill', 1.0], ['clothesline', 3.2], ['wood', 1.3], ['doghouse', 1.2], ['chair', 0.9], ['wheelbarrow', 0.9]];
      const nProps = (neglected ? 1 : 2) + Math.floor(rnd() * 3);
      for (let n = 0, tries = 0; n < nProps && tries < 40; tries++) {
        const [kind, r] = pickOf(rnd, spots); if (bd1 - bd0 < 2 * r + 0.5) continue; const d = bd0 + r + rnd() * Math.max(0.1, bd1 - bd0 - 2 * r); const z = edgeFar + 1.5 + r + rnd() * Math.max(0.1, edgeNear - edgeFar - 3.0 - 2 * r);
        if (kind === 'clothesline' && edgeNear - edgeFar < 9) continue; if (!free(side * d, z, r)) continue; claim(side * d, z, r);
        out.props.push({ kind, x: side * d, z, ry: kind === 'shed' ? face : kind === 'clothesline' ? Math.PI / 2 : rnd() * 6.28 }); if (kind === 'chair') out.props.push({ kind: 'chair', x: side * d + 0.7, z: z + 0.2, ry: rnd() * 6.28 }); n++;
      }
      for (let k = 0, placed = 0; k < 20 && placed < (quiet ? 4 : neglected ? 3 : 2); k++) { const d = bd0 + 1 + rnd() * Math.max(0.1, bd1 - bd0 - 2); const z = edgeFar + 2 + rnd() * (edgeNear - edgeFar - 4); if (free(side * d, z, 2.2)) { out.trees.push({ x: side * d, z, v: Math.floor(rnd() * TREE_VARIANTS), s: 0.9 + rnd() * 0.5 }); claim(side * d, z, 2.2); placed++; } }
    }
    // hedge of shrubs along the back line, a tree behind it (the neighbouring lot or woods carries on from there)
    for (let z = edgeFar + 1; z < edgeNear - 1; z += 2.6 + rnd() * 3.0) if (rnd() < (neglected ? 0.9 : 0.7)) out.bushes.push({ x: side * (backD - 0.9 - rnd() * 0.8), z, s: 0.8 + rnd() * 0.7, v: Math.floor(rnd() * 3) });
    out.trees.push({ x: side * (backD + 3 + rnd() * 5), z: lot.zc + (rnd() - 0.5) * (edgeNear - edgeFar) * 0.7, v: 4, s: 1.0 + rnd() * 0.35 });

    // ---- pines (tall conifers behind and beside the houses of the wooded districts) and ground cover (own PRNG)
    {
      const fr = mulberry32((lot.key ^ 0x6f1d27) >>> 0), zLo = edgeFar + 1.5, zHi = edgeNear - 1.5, hasBack = bd1 - bd0 > 4;
      const nPine = quiet ? (fr() < 0.55 ? 1 + (fr() < 0.4 ? 1 : 0) : 0) : neglected ? (fr() < 0.28 ? 1 : 0) : (fr() < 0.10 ? 1 : 0);
      if (hasBack) for (let k = 0; k < nPine; k++) for (let t = 0; t < 8; t++) { const d = bd0 + 1.5 + fr() * (bd1 - bd0 - 3), z = zLo + fr() * (zHi - zLo); if (free(side * d, z, 2.4)) { claim(side * d, z, 2.4); out.pines.push({ x: side * d, z, v: 0, s: 0.7 + fr() * 0.45 }); break; } }
      const scatter = (piece: keyof typeof GROUND, n: number, back: boolean, r: number, smin: number, smax: number): void => {
        for (let k = 0, placed = 0; k < n * 4 && placed < n; k++) {
          const x = back ? side * (bd0 + 0.5 + fr() * Math.max(0.1, bd1 - bd0 - 1)) : side * (SIDEWALK_OUT + 0.9 + fr() * Math.max(0.1, HOUSE_FRONT_X - 2.2 - SIDEWALK_OUT - 0.9)), z = zLo + fr() * (zHi - zLo);
          if (back ? !hasBack || !free(x, z, r) : !avoid(x, z, r)) continue; out.ground.push({ piece, x, z, ry: fr() * 6.283, s: smin + fr() * (smax - smin) }); placed++;
        }
      };
      if (neglected) { scatter('tuft', 4 + Math.floor(fr() * 5), false, 0.6, 1.3, 2.1); scatter('tuft', 2 + Math.floor(fr() * 4), true, 0.6, 1.3, 2.2); if (fr() < 0.4) scatter('daisies', 1 + Math.floor(fr() * 2), false, 1.4, 0.55, 0.9); if (fr() < 0.5) for (let k = 0, n = 1 + Math.floor(fr() * 4); k < n; k++) scatter(FERNS[Math.floor(fr() * FERNS.length)]!, 1, true, 0.7, 1.5, 2.3); if (fr() < 0.25) scatter('willow', 1, true, 1.0, 1.2, 1.9); }
      else if (quiet) { scatter('tuft', 2 + Math.floor(fr() * 3), false, 0.6, 1.2, 1.9); scatter('tuft', 1 + Math.floor(fr() * 3), true, 0.6, 1.2, 2.0); if (fr() < 0.25) scatter('daisies', 1, false, 1.4, 0.5, 0.8); if (fr() < 0.55) for (let k = 0, n = 2 + Math.floor(fr() * 4); k < n; k++) scatter(FERNS[Math.floor(fr() * FERNS.length)]!, 1, true, 0.7, 1.5, 2.3); if (fr() < 0.2) scatter('willow', 1, true, 1.0, 1.2, 1.9); }
      else if (fr() < 0.06) scatter('daisies', 1, false, 1.4, 0.45, 0.7);
    }

    // ---- downloaded prop pack: curbside bags and boxes, the odd dumpster, cones, a barrier, a bench. Own PRNG, so everything above keeps its layout.
    {
      const pr = mulberry32((lot.key ^ 0x7a31c5) >>> 0), zLo = edgeFar + 1.6, zHi = edgeNear - 1.6, curbX = side * (SIDEWALK_OUT + 0.75), mid = lot.driveZ ?? lot.doorZ;
      const inLot = (z: number): boolean => z > zLo && z < zHi;
      const clearOfDrive = (z: number, r: number): boolean => lot.driveZ === null || Math.abs(z - lot.driveZ) > 2.2 + r;
      const bags = (z: number, n: number): void => { for (let k = 0; k < n; k++) out.pack.push({ piece: 'bag', x: curbX + side * (pr() - 0.5) * 0.6, z: z + (k - (n - 1) / 2) * 0.55 + (pr() - 0.5) * 0.2, ry: pr() * 6.283, s: 0.85 + pr() * 0.3 }); };
      const pz = mid + (pr() < 0.5 ? 4.4 : -4.4);
      if (neglected) {
        if (pr() < 0.65 && inLot(pz) && clearOfDrive(pz, 1.2)) bags(pz, 1 + Math.floor(pr() * 3));
        if (pr() < 0.35) { const z = mid + (pr() < 0.5 ? -3.3 : 3.3); if (inLot(z) && clearOfDrive(z, 0.6)) for (let k = 0, n = 1 + Math.floor(pr() * 2); k < n; k++) out.pack.push({ piece: 'box', x: curbX + side * (0.3 + 0.5 * k), z: z + k * 0.4, ry: pr() * 6.283, s: 0.9 + pr() * 0.4 }); }
        if (pr() < 0.14) { const x = side * (SIDEWALK_OUT + 2.2), z = lot.zc + (pr() - 0.5) * 4; if (inLot(z) && clearOfDrive(z, 1.1) && free(x, z, 1.3)) { claim(x, z, 1.3); out.pack.push({ piece: 'dumpster', x, z, ry: (pr() < 0.5 ? 0 : Math.PI) + (pr() - 0.5) * 0.25 }); } }
        if (pr() < 0.14 && lot.driveZ !== null) for (let k = 0, n = 2 + Math.floor(pr() * 2); k < n; k++) { const z = lot.driveZ + (k - (n - 1) / 2) * 1.5; if (inLot(z)) out.pack.push({ piece: 'cone', x: side * (SIDEWALK_OUT + 0.6 + pr() * 0.3), z, ry: pr() * 6.283 }); }
        if (pr() < 0.07 && lot.driveZ !== null) out.pack.push({ piece: 'barrier', x: side * (SIDEWALK_OUT + 1.0), z: lot.driveZ + (pr() - 0.5) * 0.8, ry: (pr() - 0.5) * 0.3 });
      } else {
        if (pr() < 0.08 && inLot(pz) && clearOfDrive(pz, 1.0)) bags(pz, 1 + Math.floor(pr() * 2));
        if (!quiet && pr() < 0.03) { const x = side * (SIDEWALK_OUT + 1.15), z = lot.zc + (pr() - 0.5) * 3; if (inLot(z) && clearOfDrive(z, 1.0) && free(x, z, 0.9)) { claim(x, z, 0.9); out.pack.push({ piece: 'bench', x, z, ry: face }); } }
      }
    }
  }

  // collision footprints of props, trees and bushes (frame coordinates; rotations are resolved when the frame is mapped to the world)
  for (const p of out.props) { const c = PROP_COLLIDER[p.kind]; if (!c) continue; if ('r' in c) out.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: c.r * (p.s ?? 1), tag: 'prop' }); else out.colliders.push({ kind: 'box', cx: p.x, cz: p.z, hx: c.hx, hz: c.hz, rot: -p.ry, tag: 'prop' }); }
  for (const p of out.pines) out.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: Math.max(0.3, PINE.trunkR * p.s * 1.8), tag: 'tree' });
  for (const g of out.ground) { const r = GROUND_SOLID[g.piece]; if (r) out.colliders.push({ kind: 'circle', x: g.x, z: g.z, r: r * g.s, tag: 'bush' }); }
  for (const p of out.pack) { const c = PACK[p.piece].solid; if (!c) continue; if ('r' in c) out.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: c.r * (p.s ?? 1), tag: 'prop' }); else out.colliders.push({ kind: 'box', cx: p.x, cz: p.z, hx: c.hx, hz: c.hz, rot: -p.ry, tag: 'prop' }); }
  return out;
}
