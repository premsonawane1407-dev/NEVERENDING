import { mulberry32 } from '../core/Rng';
import { BACK_D, HOUSE_FRONT_X, ROAD_HALF, SIDEWALK_OUT, Z_FAR, Z_NEAR } from './Layout';
import { lerp, smoothstep } from './Terrain';

/**
 * Anchors the street to the world elevation field and grades every lot. Pure TypeScript (no three.js): the meshes (GroundMesh.ts),
 * the player's ground sampler and every placed object read heights from here, so what you see is what you stand on.
 * Design: docs/PREPRODUCTION/TERRAIN_ELEVATION_DESIGN.md.
 *
 * Cross-section (d = |x| from the street axis), all heights relative to the road edge E(z) = crown - 7 cm:
 *   road: crown (2 % camber) -> gutter pan (-3 cm, plus a dip at storm inlets) | curb top +15 cm | sidewalk +12 cm (+/-1 cm settled slabs)
 *   verge/lawn +4 cm -> graded to the lot's level Y | optional block wall at the sidewalk edge | planted embankment | house pad
 */
export const CAMBER = 0.02, GUTTER = 0.03, CURB_W = 0.18, CURB_H = 0.15, WALK_H = 0.12, VERGE_H = 0.04, SLAB = 1.6;
export const WALL_D0 = SIDEWALK_OUT, WALL_D1 = SIDEWALK_OUT + 0.25, WALL_MAX = 1.1, APRON_D1 = 4.4, RISER = 0.17, TREAD = 0.32;
const PLAIN_D0 = SIDEWALK_OUT + 0.5;                    // flat verge before a plain lawn starts to rise or fall
const BACK_BLEND_D0 = 24, BACK_BLEND_D1 = BACK_D + 23;  // house plateau ends .. natural terrain fully takes over

/**
 * What StreetGrade needs to know about the land around ONE straight reference road in its own frame (x = right of travel, z = -arc length).
 * Terrain implements it for the Lab street; city/EdgeField.ts implements it for every curved street of the network.
 */
export interface GradeField {
  /** Natural surface used as the reference for the road centre (x = 0) and the land beside it. */
  street(x: number, z: number): number;
  detail(x: number, z: number): number;
  /** d(street at x)/dz */
  gradeZ(x: number, z: number): number;
  /** Hillside factor 1..4: the land beside the road is steeper than the road itself. */
  sideHill(z: number): number;
  /** 0..1 fade of camber, gutter and slab offsets (city roads flatten toward junctions). Absent = 1. */
  fade?(z: number): number;
}

/** the iron grate of a storm inlet in the gutter: from this far to this far out from the road's middle (m), and half its length along the kerb */
export const GRATE = { x0: 3.0, x1: 3.44, half: 0.47 };
export type SurfaceKind = 'asphalt' | 'concrete' | 'grass' | 'dirt' | 'wood' | 'tile' | 'carpet' | 'metal';   // (wood, tile and carpet: inside houses, src/gameplay/Floors.ts; metal: the storm-inlet grates)
export interface LotSpec {
  side: -1 | 1; zNear: number; zFar: number; zPlateau: number; halfPlateau: number; zDoor: number; zDrive: number | null;
  stoop: number; footD: number; key: number;
}
export interface GradedLot extends LotSpec { index: number; off: number; Yc: number; slope: number; houseY: number; terraced: boolean }
export interface PadSpec {
  kind: 'drive' | 'walk'; side: -1 | 1; lot: number; zc: number; hw: number; d0: number; d1: number;
  /** walk only: stair flight (n risers of `rh`, signed) starting at d = flight0, then a ramp to the door */
  stairs: { n: number; rh: number; flight0: number } | null; ySteps: number[];
}
export interface GroundSample { y: number; surface: SurfaceKind }

const hash01 = (a: number, b: number): number => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => 0.5 * t + 0.5 * (t * t * (3 - 2 * t));             // gentle S: mid slope 1.25x average
const ease2 = (t: number): number => 0.65 * t + 0.35 * (t * t * (3 - 2 * t));

export class StreetGrade {
  readonly lots: GradedLot[] = [];
  readonly pads: PadSpec[] = [];
  /** On a storm inlet's iron grate (the bars GroundMesh draws in the gutter at each inlet)? */
  onGrate(z: number): boolean { for (const zi of this.inlets) if (Math.abs(z - zi) < GRATE.half) return true; return false; }
  /** z of storm inlets (road sags). */
  readonly inlets: number[] = [];
  private readonly sides: [GradedLot[], GradedLot[]] = [[], []];

  constructor(readonly terrain: GradeField, private readonly zNear = Z_NEAR, private readonly zFar = Z_FAR) { this.findInlets(); }
  private f(z: number): number { return this.terrain.fade ? this.terrain.fade(z) : 1; }

  /**
   * Hillside factor 1..4: in the hilliest districts the land beside a road is steeper than the road itself (roads follow contours).
   * 1 over most of the world, so ordinary streets keep the plain field.
   */
  sideHill(z: number): number { return this.terrain.sideHill(z); }
  /** Natural ground beside the street: the road's own level plus the (hillside-amplified) cross slope of the field. */
  natural(x: number, z: number): number { const c = this.roadCentre(z); return c + this.sideHill(z) * (this.terrain.street(x, z) - c); }

  // ------------------------------------------------------------------ road frame
  roadCentre(z: number): number { return this.terrain.street(0, z); }
  /** Road edge level E(z): the reference for curb, sidewalk and verge. */
  roadEdge(z: number): number { return this.roadCentre(z) - CAMBER * this.f(z) * ROAD_HALF; }
  /** Sidewalk top without slab settlement. */
  sw0(z: number): number { return this.roadEdge(z) + WALK_H; }
  slabIndex(z: number): number { return Math.floor((z + 0.37) / SLAB); }
  slabOffset(k: number): number { const r = hash01(k, 91), r2 = hash01(k, 92); let o = (r - 0.5) * 0.010; if (r2 < 0.05) o += 0.022; else if (r2 < 0.09) o -= 0.018; return o; }
  sidewalkTop(z: number): number { return this.sw0(z) + this.slabOffset(this.slabIndex(z)) * this.f(z); }
  curbTop(z: number): number { return this.roadEdge(z) + CURB_H; }
  gutterDip(z: number): number { let d = 0; for (const zi of this.inlets) { const u = (z - zi) / 2.4; if (Math.abs(u) < 3) d += 0.028 * Math.exp(-u * u); } return d; }
  /** Asphalt height at distance d (0 = crown) from the axis. */
  roadHeight(d: number, z: number): number {
    const k = d / ROAD_HALF, f = this.f(z); return this.roadCentre(z) - CAMBER * f * ROAD_HALF * k * k - f * (GUTTER * smoothstep(2.7, 3.45, d) + this.gutterDip(z) * smoothstep(2.4, 3.45, d));
  }
  /** Curb cut + apron: wedge from the road edge up to the sidewalk, only in front of driveways. */
  apronHeight(d: number, z: number): number { return lerp(this.roadHeight(ROAD_HALF, z) + 0.02, this.sw0(z), smoothstep(ROAD_HALF, APRON_D1, d)); }
  apronAt(side: number, z: number): boolean { for (const l of this.sides[side < 0 ? 0 : 1]) if (l.zDrive !== null && Math.abs(z - l.zDrive) < 2.1) return true; return false; }
  apronRanges(side: number): Array<[number, number]> { return this.sides[side < 0 ? 0 : 1].filter((l) => l.zDrive !== null).map((l) => [l.zDrive! - 2.1, l.zDrive! + 2.1] as [number, number]); }

  private findInlets(): void {
    const step = 2, win = 25; const zs: number[] = []; for (let z = this.zNear; z >= this.zFar; z -= step) zs.push(z);
    const e = zs.map((z) => this.roadEdge(z)); const w = Math.round(win / step);
    for (let i = w; i < zs.length - w; i++) { let ok = true; for (let k = 1; k <= w && ok; k++) if (e[i]! > e[i - k]! || e[i]! > e[i + k]!) ok = false; if (ok && (this.inlets.length === 0 || Math.abs(zs[i]! - this.inlets[this.inlets.length - 1]!) > 40)) this.inlets.push(zs[i]!); }
  }

  // ------------------------------------------------------------------ lots
  setLots(specs: LotSpec[]): void {
    this.lots.length = 0; this.pads.length = 0; this.sides[0].length = 0; this.sides[1].length = 0;
    specs.forEach((s, index) => { const l: GradedLot = { ...s, index, off: 0, Yc: 0, slope: 0, houseY: 0, terraced: false }; this.lots.push(l); this.sides[s.side < 0 ? 0 : 1].push(l); });
    for (const arr of this.sides) {
      arr.sort((a, b) => b.zPlateau - a.zPlateau); let prev: number | null = null;
      for (const l of arr) {
        const rnd = mulberry32(l.key * 7919 + 13); const zr = l.zDrive ?? l.zDoor, sw = this.sw0(zr);
        const nat = this.natural(l.side * HOUSE_FRONT_X, l.zPlateau) - this.roadCentre(l.zPlateau);   // side-hill: uphill houses sit higher
        const jit = (rnd() - 0.5) * 0.36 + (rnd() < 0.1 ? (rnd() - 0.5) * 0.8 : 0);
        let off = clamp(0.10 + 0.95 * nat + jit, -0.9, l.zDrive !== null ? 1.2 : 1.8);
        if (prev !== null) off = clamp(off, prev - 0.4, prev + 0.4);
        prev = off; l.off = off; l.slope = 0.62 * this.terrain.gradeZ(0, l.zPlateau);
        l.Yc = sw + off - l.slope * (zr - l.zPlateau); l.houseY = l.Yc + Math.abs(l.slope) * Math.max(0, l.halfPlateau - 1) - 0.04;
      }
    }
    for (const l of this.lots) {      // terraced when the yard stays well above the sidewalk along the whole frontage
      let rise = 9; for (let k = 0; k <= 4; k++) { const z = lerp(l.zFar + 1, l.zNear - 1, k / 4); rise = Math.min(rise, this.yardLevel(l.side, z) - (this.roadEdge(z) + VERGE_H)); }
      l.terraced = rise >= 0.5;
    }
    for (const l of this.lots) {
      if (l.zDrive !== null) this.pads.push({ kind: 'drive', side: l.side, lot: l.index, zc: l.zDrive, hw: 1.8, d0: SIDEWALK_OUT, d1: HOUSE_FRONT_X, stairs: null, ySteps: [] });
      this.pads.push(this.makeWalk(l));
    }
  }

  private makeWalk(l: GradedLot): PadSpec {
    const d0 = SIDEWALK_OUT, d1 = HOUSE_FRONT_X - l.stoop, len = d1 - d0; const sw = this.sw0(l.zDoor), Yw = this.yardLevel(l.side, l.zDoor) + 0.03, R = Yw - sw, sg = Math.sign(R) || 1;
    let n = 0; while (n < 14 && Math.abs(R - n * RISER * sg) > 0.085 * (len - 0.25 - n * TREAD)) n++;
    return { kind: 'walk', side: l.side, lot: l.index, zc: l.zDoor, hw: 0.6, d0, d1, stairs: n > 0 ? { n, rh: RISER * sg, flight0: d0 + 0.25 } : null, ySteps: [] };
  }

  lotAt(side: number, z: number, pad = 1): GradedLot | null { for (const l of this.sides[side < 0 ? 0 : 1]) if (z <= l.zNear + pad && z >= l.zFar - pad) return l; return null; }
  private level(l: GradedLot, z: number): number { return l.Yc + l.slope * (z - l.zPlateau); }

  /** Yard level under / between the houses of one side: level plateau per lot, smooth transition across the side yards. */
  yardLevel(side: number, z: number): number {
    const arr = this.sides[side < 0 ? 0 : 1]; if (!arr.length) return this.sw0(z);
    for (let k = 0; k < arr.length; k++) {
      const l = arr[k]!, zA = l.zPlateau + l.halfPlateau, zB = l.zPlateau - l.halfPlateau;
      if (z >= zA) return this.level(l, zA);
      if (z >= zB) return this.level(l, z);
      const nx = arr[k + 1]; if (!nx) return this.level(l, zB);
      const zA2 = nx.zPlateau + nx.halfPlateau; if (z > zA2) { const t = (zB - z) / (zB - zA2); return lerp(this.level(l, zB), this.level(nx, zA2), t * t * (3 - 2 * t)); }
    }
    return this.sw0(z);
  }

  /** 0..1 how strongly this frontage is terraced at z (tapers over 2.5 m beyond the lot ends). */
  terraceWeight(side: number, z: number): number {
    let w = 0; for (const l of this.sides[side < 0 ? 0 : 1]) { if (!l.terraced) continue; const o = z > l.zNear ? z - l.zNear : z < l.zFar ? l.zFar - z : 0; w = Math.max(w, 1 - smoothstep(0, 2.5, o)); } return w;
  }
  /** Height of the block wall at the sidewalk edge (above the sidewalk), 0 where there is none. */
  wallHeight(side: number, z: number): number {
    const w = this.terraceWeight(side, z); if (w <= 0) return 0; const rise = this.yardLevel(side, z) - (this.roadEdge(z) + VERGE_H);
    return w * Math.min(WALL_MAX, 0.45 * Math.max(0, rise));
  }
  /** z intervals where the wall is interrupted (driveway and stairs) on this side. */
  wallGaps(side: number): Array<[number, number]> { return this.pads.filter((p) => p.side === side && (p.kind === 'drive' || p.stairs)).map((p) => [p.zc - p.hw - 0.05, p.zc + p.hw + 0.05] as [number, number]); }

  // ------------------------------------------------------------------ the finished ground (lawn side, d >= SIDEWALK_OUT)
  private frontBase(side: number, d: number, z: number): number {
    const A = this.roadEdge(z) + VERGE_H, Y = this.yardLevel(side, z);
    const plain = lerp(A, Y, ease(clamp((d - PLAIN_D0) / (HOUSE_FRONT_X - PLAIN_D0), 0, 1)));
    const w = this.terraceWeight(side, z); if (w <= 0) return plain;
    const Wt = this.sw0(z) + this.wallHeight(side, z) - 0.05;
    const terr = d <= WALL_D1 ? lerp(A, Wt, smoothstep(WALL_D0, WALL_D1, d)) : lerp(Wt, Y, ease(clamp((d - WALL_D1) / (HOUSE_FRONT_X - WALL_D1), 0, 1)));
    return lerp(plain, terr, w);
  }
  /** Ground without small-scale detail or pad carving: the "structural" surface (fence posts, house levels, props use this). */
  base(x: number, z: number): number {
    const d = Math.abs(x), side = x < 0 ? -1 : 1;
    if (d < HOUSE_FRONT_X) return this.frontBase(side, d, z);
    return lerp(this.yardLevel(side, z), this.natural(x, z), smoothstep(BACK_BLEND_D0, BACK_BLEND_D1, d));
  }
  private detailWeight(side: number, d: number, z: number): number {
    let w = smoothstep(6.5, 11, d); const l = this.lotAt(side, z, 2); if (!l) return w;
    const dz = Math.abs(z - l.zPlateau) - l.halfPlateau, dd = Math.max(HOUSE_FRONT_X - 0.8 - d, d - (HOUSE_FRONT_X + l.footD + 0.8));
    return w * smoothstep(0, 2.5, Math.max(dz, dd));
  }
  /** Surface height of a pad at distance d along it. */
  padHeight(p: PadSpec, d: number): number {
    const sw = this.sw0(p.zc), Y = this.yardLevel(p.side, p.zc);
    if (p.kind === 'drive') return lerp(sw, Y - 0.02, ease2(clamp((d - p.d0) / (p.d1 - p.d0), 0, 1)));
    const Yw = Y + 0.03, st = p.stairs;
    if (!st) return lerp(sw, Yw, ease2(clamp((d - p.d0) / (p.d1 - p.d0), 0, 1)));
    const f1 = st.flight0 + TREAD * st.n; if (d <= st.flight0) return sw;
    if (d < f1) return sw + st.rh * (Math.floor((d - st.flight0) / TREAD) + 1);
    return lerp(sw + st.rh * st.n, Yw, clamp((d - f1) / Math.max(0.1, p.d1 - f1), 0, 1));
  }
  /** Tread / riser break points along a walk (for the mesh builder). */
  padBreaks(p: PadSpec): number[] {
    const b = [p.d0]; if (p.kind === 'walk' && p.stairs) { for (let i = 0; i <= p.stairs.n; i++) b.push(p.stairs.flight0 + TREAD * i); }
    const last = b[b.length - 1]!; const step = 0.5; for (let d = last + step; d < p.d1 - 0.01; d += step) b.push(d); b.push(p.d1); return [...new Set(b.map((v) => Math.round(v * 1000) / 1000))].sort((a, c) => a - c);
  }
  padAt(side: number, d: number, z: number, margin = 0): PadSpec | null {
    for (const p of this.pads) if (p.side === side && d >= p.d0 - margin && d <= p.d1 + margin && Math.abs(z - p.zc) <= p.hw + margin) return p; return null;
  }

  /** Finished lawn/yard height (detail + pad carving) for the lawn mesh. */
  height(x: number, z: number): number {
    const d = Math.abs(x), side = x < 0 ? -1 : 1; let g = this.base(x, z) + this.terrain.detail(x, z) * this.detailWeight(side, d, z);
    for (const p of this.pads) {
      if (p.side !== side) continue; const dz = Math.abs(z - p.zc) - p.hw; if (dz > 0.7) continue; const dd = Math.max(p.d0 - d, d - p.d1); const out = Math.max(dz, dd); if (out > 0.7) continue;
      const w = 1 - smoothstep(0, 0.7, Math.max(0, out)); const dc = clamp(d, p.d0, p.d1); g = lerp(g, this.padHeight(p, dc) - 0.04, w);
    }
    return g;
  }

  /** The ground under the player: same functions as the meshes. */
  surfaceAt(x: number, z: number, out: GroundSample): void {
    const d = Math.abs(x), side = x < 0 ? -1 : 1;
    if (d < ROAD_HALF) { out.y = this.roadHeight(d, z); out.surface = d > GRATE.x0 && d < GRATE.x1 && this.onGrate(z) ? 'metal' : 'asphalt'; return; }
    if (d < ROAD_HALF + CURB_W) { out.y = this.apronAt(side, z) ? this.apronHeight(d, z) : this.curbTop(z); out.surface = 'concrete'; return; }
    if (d < SIDEWALK_OUT) { out.y = this.apronAt(side, z) ? (d < APRON_D1 ? this.apronHeight(d, z) : this.sw0(z)) : this.sidewalkTop(z); out.surface = 'concrete'; return; }
    const p = this.padAt(side, d, z); if (p) { out.y = this.padHeight(p, d); out.surface = 'concrete'; return; }
    out.y = this.height(x, z); out.surface = 'grass';
  }
  private readonly tmp: GroundSample = { y: 0, surface: 'grass' };
  /** Ground height anywhere (road, curb, sidewalk, pads, lawn): what placed objects stand on. */
  groundY(x: number, z: number): number { this.surfaceAt(x, z, this.tmp); return this.tmp.y; }
}
export { Z_FAR, Z_NEAR };
