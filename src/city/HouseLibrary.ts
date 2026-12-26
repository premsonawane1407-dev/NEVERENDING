/**
 * Shared house variants for the city: geometry is built once per variant, materials are shared by the whole world, and every street merges
 * its houses into one mesh per material. Siding colour, trim and door colour travel as vertex colours, so a street of 12 different houses
 * is ~9 draw calls (siding, roof, trim+doors, lanterns, up to 5 window cards) instead of ~100.
 */
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORWAYS, WINDOW_COVER, buildHouse, type HouseKind, type HouseParts, type HouseSpec, type WindowVariant } from '../world/House';
import { patchMaterial } from '../world/materials';
import { reseed, windowPaneMaterial, windowSpillGeometry, windowSpillMaterial, windowUniforms } from '../world/WindowGlass';
import type { GlbHouse } from './GlbHouses';
import { houseShell, type HouseShell } from '../world/interiors/shell';
import { buildInteriorGeo, type InteriorGeo } from '../world/interiors/InteriorMesh';
import type { Zone } from './Lots';

export interface HouseVariant { index: number; spec: HouseSpec; parts: HouseParts; /** door position along the house's local x (ranch door is off-centre) */ doorX: number; garageX: number | null; /** a house from a downloaded model (drawn by LotBuild, not merged here) */ glb?: GlbHouse }
export interface HouseInstance { variant: number; x: number; y: number; z: number; yaw: number; /** 0..1: faded paint, grimier trim (neglected districts) */ neglect?: number; /** a house that can be walked into: built hollow, with its rooms (interiors/) */ open?: boolean }
/** The walk-in version of a procedural variant: its hollow parts, the rooms and walls (shell) and their geometry. */
export interface OpenVariant { parts: HouseParts; shell: HouseShell; geo: InteriorGeo }

const KINDS: HouseKind[] = ['colonial', 'cottage', 'ranch'];
const TRIM = new Color(0.30, 0.30, 0.28), DOOR = new Color(0.10, 0.13, 0.12), GREY = new Color(0.30, 0.29, 0.27);

interface ShaderLike { fragmentShader: string }
/** The siding feature paints from a uniform; the city wants one material for every colourway, so it reads the vertex colour instead. */
function sidingFromVertexColor<T extends Material>(m: T): T {
  const prev = m.onBeforeCompile; const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = ((shader: ShaderLike, r: unknown) => { (prev as unknown as (s: ShaderLike, r: unknown) => void).call(m, shader, r); shader.fragmentShader = shader.fragmentShader.replace('vec3 paint = uSidingColor * (0.86 + 0.24*seed);', 'vec3 paint = vColor.rgb * (0.86 + 0.24*seed);'); }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `${key()}-vc`; return m;
}
function tinted(g: BufferGeometry, c: Color): BufferGeometry {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new Float32BufferAttribute(a, 3)); return g;
}

/**
 * Photographic surfaces for the walk-in houses: ambientCG 1K sets (CC0, tools/assets/interior-tex.mjs), shipped as KTX2 like the street's asphalt.
 * Interior UVs are the house's own metres, so `metres` is how much floor or wall one copy of the texture covers, set from what the photo shows:
 * WoodFloor041 has 14 boards across, so 1.25 m gives the 9 cm softwood strip of a pre-war house; Tiles012 is 4 x 4 tiles, so 1.22 m gives the
 * standard 12 in (305 mm) tile; plaster has no unit and is set so its hairline cracks read at room scale, its relief kept faint (a skim-coated wall is smooth; full strength reads as stucco). `gain` brings the photo's mean albedo
 * (linear) to the value the rooms were calibrated with: walls stay the room's paint colour (mean 0.516 -> 1), the floor a dark worn 0.12
 * (0.080 measured), the ceiling 0.49 (0.657), the tile a little grimier than new (0.363). The procedural wear (scuffs, water stains, mould,
 * dust, cracks) is still laid over the photo by the material features.
 */
const ISURF = {
  floor: { id: 'WoodFloor041', metres: 1.25, ao: true, gain: 1.5, normalScale: 1.0 },
  tile: { id: 'Tiles012', metres: 1.22, ao: false, gain: 0.85, normalScale: 0.8 },
  plaster: { id: 'PaintedPlaster017', metres: 2.4, ao: false, gain: 1.94, normalScale: 0.18 },
  ceiling: { id: 'Plaster001', metres: 2.0, ao: false, gain: 0.75, normalScale: 0.2 },
  carpet: { id: 'Carpet016', metres: 0.9, ao: false, gain: 0.55, normalScale: 0.6 },
} as const;
export type SurfaceMapLoader = (id: string, map: 'color' | 'normal' | 'rough' | 'ao') => Promise<Texture>;

const SPILL = new WeakMap<HouseVariant, BufferGeometry | null>();
/** The light a variant's lit windows throw outside (built once per variant). */
function spillOf(v: HouseVariant): BufferGeometry | null { if (!SPILL.has(v)) SPILL.set(v, windowSpillGeometry(v.parts.windowList.filter((w) => w.variant === 'lit'))); return SPILL.get(v) ?? null; }

export class HouseLibrary {
  readonly variants: HouseVariant[] = []; private readonly procCount: number;
  private sidingMat!: MeshStandardMaterial; private roofMat!: MeshStandardMaterial; private trimMat!: MeshStandardMaterial; private lightMat!: MeshBasicMaterial;
  private readonly winMats = new Map<WindowVariant, MeshBasicMaterial>(); private spillMat!: MeshBasicMaterial; private matsReady = false;
  private winGlow = 1; private lanternGlow = 1;
  private readonly opened = new Map<number, OpenVariant>();
  private imats: { plaster: MeshStandardMaterial; floor: MeshStandardMaterial; tile: MeshStandardMaterial; carpet: MeshStandardMaterial; ceiling: MeshStandardMaterial; glass: MeshStandardMaterial; trim: MeshStandardMaterial } | null = null;
  /** Brightness of the lit windows and of the porch lanterns (1 = as built, 0 = the power is out). Safe before the materials exist: applied when they are made. */
  setGlow(windows: number, lanterns: number): void { this.winGlow = windows; this.lanternGlow = lanterns; this.applyGlow(); }
  private applyGlow(): void { windowUniforms.uWinGlow.value = this.winGlow; this.lightMat?.color.setRGB(6.0 * this.lanternGlow, 3.9 * this.lanternGlow, 1.8 * this.lanternGlow); }
  /** Geometry is built immediately (pure, testable); materials and window cards need a DOM and are created on the first build(). */
  constructor(readonly env: Texture | null = null, count = 30) {
    this.procCount = count;
    for (let i = 0; i < count; i++) {
      const kind = KINDS[i % 3]!, colorway = (i * 5 + (i >= 24 ? 3 : 0)) % 8, lit = i >= 24 ? 1 : 0;
      const garage: HouseSpec['garage'] = kind === 'cottage' ? (i % 9 === 1 ? 'left' : 'none') : i % 7 === 0 ? 'none' : (i % 2 === 0 ? 'left' : 'right');
      const spec: HouseSpec = { kind, colorway, seed: 101 + i * 7, garage, litWindows: lit };
      const parts = buildHouse(spec);
      const doorX = kind === 'ranch' ? 2.4 : 0, garageX = garage === 'none' ? null : (garage === 'left' ? -1 : 1) * (parts.footprint.w / 2 + 1.95);
      this.variants.push({ index: i, spec, parts, doorX, garageX });
    }
  }
  private ensureMats(): void {
    if (this.matsReady) return; this.matsReady = true; const env = this.env;
    this.sidingMat = sidingFromVertexColor(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, vertexColors: true }), { feature: 'siding', sidingColor: COLORWAYS[0] as Color }));
    this.roofMat = patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), { feature: 'roof' });
    this.trimMat = patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, vertexColors: true }), { feature: 'grime' });
    this.lightMat = patchMaterial(new MeshBasicMaterial({ color: new Color(6.0, 3.9, 1.8), toneMapped: false }), { fog: 'normal' });
    for (const k of Object.keys(WINDOW_COVER) as WindowVariant[]) this.winMats.set(k, windowPaneMaterial({ lit: k === 'lit' ? 1 : 0, cover: WINDOW_COVER[k], env }));
    this.spillMat = windowSpillMaterial();
    this.applyGlow();
  }

  /** The walk-in version of a procedural variant (built once, on first use). Null for a downloaded-model house. */
  open(variant: number): OpenVariant | null {
    const v = this.variants[variant]; if (!v || v.glb) return null; let o = this.opened.get(variant);
    if (!o) { const parts = buildHouse(v.spec, { hollow: true }); const shell = houseShell(v.spec.kind, parts.wallTop ?? parts.height, parts.windowList); o = { parts, shell, geo: buildInteriorGeo(shell) }; this.opened.set(variant, o); }
    return o;
  }
  /** The glass of the walk-in houses' ground-floor windows (one material for all of them), once a walk-in house has been built. */
  get interiorGlass(): Material | null { return this.imats?.glass ?? null; }
  private interiorMats(): NonNullable<HouseLibrary['imats']> {
    if (this.imats) return this.imats; const env = this.env;
    const uv = <T extends MeshStandardMaterial>(m: T): T => { m.defines = { ...(m.defines ?? {}), USE_UV: '' }; return m; };
    this.imats = {
      plaster: uv(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, vertexColors: true, envMap: env, envMapIntensity: 0.25 }), { feature: 'plaster', daylight: true })),
      floor: uv(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, envMap: env, envMapIntensity: 0.35 }), { feature: 'floorboards', daylight: true })),
      tile: uv(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, envMap: env, envMapIntensity: 0.5 }), { feature: 'tile', daylight: true })),
      carpet: uv(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 1, envMap: env, envMapIntensity: 0.1 }), { feature: 'carpet', daylight: true })),
      ceiling: uv(patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, envMap: env, envMapIntensity: 0.2 }), { feature: 'ceiling', daylight: true })),
      trim: patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, vertexColors: true, envMap: env, envMapIntensity: 0.3 }), { feature: 'grime', daylight: true }),
      glass: patchMaterial(new MeshStandardMaterial({ color: new Color(0.03, 0.035, 0.04), roughness: 0.06, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false, side: DoubleSide, envMap: env, envMapIntensity: 1.2 })),
    };
    return this.imats;
  }

  /** Puts the photographic maps on the interior materials (ISURF). Safe to call again (texture quality change); without it the rooms keep the
   *  procedural look. A map that fails to load leaves that surface procedural. */
  async useInteriorTextures(tex: SurfaceMapLoader): Promise<void> {
    const im = this.interiorMats();
    await Promise.all((Object.keys(ISURF) as Array<keyof typeof ISURF>).map(async (k) => {
      const s = ISURF[k], m = im[k];
      const got = await Promise.all([tex(s.id, 'color'), tex(s.id, 'normal'), tex(s.id, 'rough'), s.ao ? tex(s.id, 'ao') : Promise.resolve(null)]).catch((e) => { console.warn(`interior texture ${s.id} unavailable`, e); return null; });
      if (!got) return;
      const fit = (t: Texture | null): Texture | null => { if (!t) return null; const u = t.clone(); u.repeat.set(1 / s.metres, 1 / s.metres); u.needsUpdate = true; return u; };
      for (const old of [m.map, m.normalMap, m.roughnessMap, m.aoMap]) old?.dispose();
      m.map = fit(got[0]); m.normalMap = fit(got[1]); m.roughnessMap = fit(got[2]); m.aoMap = fit(got[3]);
      m.normalScale.set(s.normalScale, s.normalScale); m.roughness = 1; m.color.setScalar(s.gain); m.needsUpdate = true;
    }));
  }

  /** Variant indices: variants 24+ have lit windows and are used sparingly, never in neglected districts. */
  pick(r: number, lit: boolean): number { return lit ? 24 + Math.floor(r * (this.procCount - 24)) : Math.floor(r * 24); }

  /** Register a house from a downloaded model as a variant (before any street is planned). */
  addGlb(h: GlbHouse): number {
    const none = (): BufferGeometry => new BufferGeometry();
    const parts: HouseParts = { lightPoints: h.spec.lights.map(([x, y, fz]): [number, number, number] => [x, y, h.d / 2 - fz]), windowList: [], siding: none(), roof: none(), trim: none(), doors: none(), lights: null, windows: {} as HouseParts['windows'], height: h.h, footprint: { w: h.w, d: h.d }, extent: { min: -h.w / 2, max: h.w / 2 } };
    const index = this.variants.length; this.variants.push({ index, spec: { kind: 'colonial', colorway: 0, seed: 0, garage: 'none', litWindows: 0 }, parts, doorX: h.spec.doorX, garageX: null, glb: h }); return index;
  }
  /** A downloaded-model house for a new lot, or -1 for a procedural one. */
  glbFor(zone: Zone, r: number): number {
    let acc = 0; for (const v of this.variants) if (v.glb) { acc += v.glb.spec.weight[zone]; if (r < acc) return v.index; } return -1;
  }

  /** Merge a set of placed houses into one Group (one mesh per material). Geometry is copied with each instance transform baked in; positions are relative to the group. */
  build(list: HouseInstance[]): Group {
    const g = new Group(); if (!list.length) return g; this.ensureMats();
    const buckets = new Map<string, { mat: Material; geos: BufferGeometry[]; shadow: boolean }>();
    const add = (key: string, mat: Material, shadow: boolean, geo: BufferGeometry | null, m: Matrix4, color?: Color): void => {
      if (!geo) return; let b = buckets.get(key); if (!b) { b = { mat, geos: [], shadow }; buckets.set(key, b); }
      const c = geo.clone(); if (color) tinted(c, color); else if (c.getAttribute('color')) c.deleteAttribute('color'); c.applyMatrix4(m); if (reseedBy) reseed(c, reseedBy); b.geos.push(c);
    };
    let reseedBy = 0;
    /** like add, but keeps the geometry's own vertex colours (each room's paint), darkened by `dim`; pieces without colours get white */
    const keep = (key: string, mat: Material, shadow: boolean, geo: BufferGeometry | null, mm: Matrix4, dim: number): void => {
      if (!geo) return; let b = buckets.get(key); if (!b) { b = { mat, geos: [], shadow }; buckets.set(key, b); }
      const c = geo.clone(); const col = c.getAttribute('color'); if (col) { for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * dim, col.getY(i) * dim, col.getZ(i) * dim); } else tinted(c, new Color(dim, dim, dim)); c.applyMatrix4(mm); b.geos.push(c);
    };
    const q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), m = new Matrix4(), tmp = new Color();
    for (const h of list) {
      const v = this.variants[h.variant]!; if (v.glb) continue; const ov = h.open ? this.open(h.variant) : null, p = ov ? ov.parts : v.parts, nz = h.neglect ?? 0; m.compose(new Vector3(h.x, h.y, h.z), q.setFromAxisAngle(up, h.yaw), one);
      if (ov) {                                                                                               // a walk-in house: its walls with the openings, and its rooms
        const im = this.interiorMats(), g = ov.geo, dim = 1 - nz * 0.35;
        add('siding', this.sidingMat, true, g.siding, m, tmp.copy(COLORWAYS[v.spec.colorway % COLORWAYS.length] as Color).lerp(GREY, nz * 0.45).multiplyScalar(1 - nz * 0.25).clone());
        keep('iplaster', im.plaster, true, g.plaster, m, dim); keep('itrim', im.trim, false, g.trim, m, dim);
        add('ifloor', im.floor, false, g.floor, m); add('itile', im.tile, false, g.tile, m); add('icarpet', im.carpet, false, g.carpet, m); add('iceil', im.ceiling, true, g.ceiling, m); add('iglass', im.glass, false, g.glass, m);
      }
      add('siding', this.sidingMat, true, p.siding, m, tmp.copy(COLORWAYS[v.spec.colorway % COLORWAYS.length] as Color).lerp(GREY, nz * 0.45).multiplyScalar(1 - nz * 0.25).clone());
      add('roof', this.roofMat, true, p.roof, m);
      add('trim', this.trimMat, false, p.trim, m, tmp.copy(TRIM).multiplyScalar(1 - nz * 0.3).clone()); add('trim', this.trimMat, false, p.doors, m, tmp.copy(DOOR).clone());
      add('light', this.lightMat, false, nz > 0.5 ? null : p.lights, m);
      reseedBy = Math.abs(Math.sin(h.x * 0.731 + h.z * 1.913) * 97.13) % 1;                                    // each copy of a house shows its own rooms
      for (const k of Object.keys(p.windows) as WindowVariant[]) { const kk: WindowVariant = k === 'lit' && nz > 0.4 ? 'dark' : k; add(`w${kk}`, this.winMats.get(kk)!, false, p.windows[k], m); }
      if (nz <= 0.4) add('wspill', this.spillMat, false, spillOf(v), m);
      reseedBy = 0;
    }
    for (const b of buckets.values()) { const geo = mergeGeometries(b.geos, false); for (const c of b.geos) c.dispose(); if (!geo) continue; const mesh = new Mesh(geo, b.mat); mesh.castShadow = b.shadow; mesh.receiveShadow = b.mat !== this.spillMat; if (b.mat === this.spillMat) mesh.renderOrder = 2; geo.computeBoundingSphere(); g.add(mesh); }
    return g;
  }
}
