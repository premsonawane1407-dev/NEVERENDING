/**
 * Shared house variants for the city: geometry is built once per variant, materials are shared by the whole world, and every street merges
 * its houses into one mesh per material. Siding colour, trim and door colour travel as vertex colours, so a street of 12 different houses
 * is ~9 draw calls (siding, roof, trim+doors, lanterns, up to 5 window cards) instead of ~100.
 */
import { BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORWAYS, WINDOW_COVER, buildHouse, type HouseKind, type HouseParts, type HouseSpec, type WindowVariant } from '../world/House';
import { patchMaterial } from '../world/materials';
import { reseed, windowPaneMaterial, windowSpillGeometry, windowSpillMaterial, windowUniforms } from '../world/WindowGlass';
import type { GlbHouse } from './GlbHouses';
import type { Zone } from './Lots';

export interface HouseVariant { index: number; spec: HouseSpec; parts: HouseParts; /** door position along the house's local x (ranch door is off-centre) */ doorX: number; garageX: number | null; /** a house from a downloaded model (drawn by LotBuild, not merged here) */ glb?: GlbHouse }
export interface HouseInstance { variant: number; x: number; y: number; z: number; yaw: number; /** 0..1: faded paint, grimier trim (neglected districts) */ neglect?: number }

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

const SPILL = new WeakMap<HouseVariant, BufferGeometry | null>();
/** The light a variant's lit windows throw outside (built once per variant). */
function spillOf(v: HouseVariant): BufferGeometry | null { if (!SPILL.has(v)) SPILL.set(v, windowSpillGeometry(v.parts.windowList.filter((w) => w.variant === 'lit'))); return SPILL.get(v) ?? null; }

export class HouseLibrary {
  readonly variants: HouseVariant[] = []; private readonly procCount: number;
  private sidingMat!: MeshStandardMaterial; private roofMat!: MeshStandardMaterial; private trimMat!: MeshStandardMaterial; private lightMat!: MeshBasicMaterial;
  private readonly winMats = new Map<WindowVariant, MeshBasicMaterial>(); private spillMat!: MeshBasicMaterial; private matsReady = false;
  private winGlow = 1; private lanternGlow = 1;
  /** Brightness of the lit windows and of the porch lanterns (1 = as built, 0 = the power is out). Safe before the materials exist: applied when they are made. */
  setGlow(windows: number, lanterns: number): void { this.winGlow = windows; this.lanternGlow = lanterns; this.applyGlow(); }
  private applyGlow(): void { windowUniforms.uWinGlow.value = this.winGlow; this.lightMat?.color.setRGB(6.0 * this.lanternGlow, 3.9 * this.lanternGlow, 1.8 * this.lanternGlow); }
  /** Geometry is built immediately (pure, testable); materials and window cards need a DOM and are created on the first build(). */
  constructor(private readonly env: Texture | null = null, count = 30) {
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
    const q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), m = new Matrix4(), tmp = new Color();
    for (const h of list) {
      const v = this.variants[h.variant]!; if (v.glb) continue; const p = v.parts, nz = h.neglect ?? 0; m.compose(new Vector3(h.x, h.y, h.z), q.setFromAxisAngle(up, h.yaw), one);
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
