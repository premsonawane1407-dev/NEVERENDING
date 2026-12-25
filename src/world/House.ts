import { BoxGeometry, BufferGeometry, Color, Euler, ExtrudeGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape, type Texture, Group, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../assets/Loader';
import { patchMaterial } from './materials';
import { mulberry32 } from '../core/Rng';
import { DIMS, planFor } from './interiors/plans';
import { tagPane, windowPaneMaterial, windowSeed, windowSpillGeometry, windowSpillMaterial, type WindowCover } from './WindowGlass';

/** What hangs in each kind of window, for the glass (WindowGlass.ts). */
export const WINDOW_COVER: Record<WindowVariant, WindowCover> = { dark: 0, curtain: 1, curtainDark: 2, blind: 3, lit: 0 };

/**
 * Procedural US suburban houses (stand-ins until the CC-BY Sketchfab houses are downloaded). Two archetypes, three
 * weathered colourways. Windows are quads carrying interior-silhouette cards (dark room / curtains / blinds / lit).
 * Local frame: ground at y=0, origin at footprint centre, FRONT faces +Z.
 */
export type WindowVariant = 'dark' | 'curtain' | 'curtainDark' | 'blind' | 'lit';
export type HouseKind = 'colonial' | 'cottage' | 'ranch';
export interface HouseSpec { kind: HouseKind; colorway: number; seed: number; garage: 'left' | 'right' | 'none'; litWindows: number }

export const COLORWAYS = [new Color(0.42, 0.42, 0.38), new Color(0.20, 0.27, 0.22), new Color(0.34, 0.29, 0.20), new Color(0.15, 0.19, 0.25), new Color(0.40, 0.36, 0.27), new Color(0.18, 0.11, 0.08), new Color(0.27, 0.19, 0.18), new Color(0.24, 0.08, 0.06)]; // white, sage, ochre, slate blue, cream, brown, dusty rose, barn red (linear, weathered)

const T = (g: BufferGeometry): BufferGeometry => (g.index ? g.toNonIndexed() : g);
function box(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ')), new Vector3(1, 1, 1));
  g.applyMatrix4(m); return T(g);
}
/** Triangular gable end (extruded triangle) with its base at (x,y,z), apex up, thickness along z, rotated about Y. */
function gableEnd(w: number, h: number, thick: number, x: number, y: number, z: number, ry = 0): BufferGeometry {
  const s = new Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }); g.translate(0, 0, -thick / 2);
  g.applyMatrix4(new Matrix4().makeRotationY(ry)); g.translate(x, y, z); return T(g);
}
/** Height the roof's underside sits above the wall plate at the wall line (walls are raised by this so there is never a sky gap under the eaves). */
const eaveLift = (rise: number, over: number, span: number): number => (rise * over) / span - 0.04;
/** Gable roof with ridge along local X (or Z if alongZ). Two thick slabs + overhang. */
function gableRoof(w: number, d: number, rise: number, over: number, x: number, y: number, z: number, alongZ: boolean): BufferGeometry {
  const span = (alongZ ? w : d) / 2 + over;
  const slopeLen = Math.hypot(span, rise); const ang = Math.atan2(rise, span);
  const len = (alongZ ? d : w) + over * 2; const parts: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    if (alongZ) {
      const gg = new BoxGeometry(slopeLen, 0.14, len); gg.applyMatrix4(new Matrix4().makeRotationZ(-s * ang)); gg.translate(s * span / 2, rise / 2, 0); gg.translate(x, y, z); parts.push(T(gg));
    } else {
      const g = new BoxGeometry(len, 0.14, slopeLen); g.rotateX(s * ang); g.translate(0, rise / 2, s * span / 2); g.translate(x, y, z); parts.push(T(g));
    }
  }
  return mergeGeometries(parts) as BufferGeometry;
}

interface WinDef { x: number; y: number; z: number; w: number; h: number; ry: number; shutters?: boolean }

/** One window as built: its centre in the house's own frame (feet of the house at 0), size, the wall it is on (`ry`: 0 = the front, +z) and what is drawn behind its glass. For the window sighting (src/hunt/scares/WindowSighting.ts). */
export interface WindowRect { x: number; y: number; z: number; w: number; h: number; ry: number; variant: WindowVariant; /** the pane's seed (its room, curtain, bars; WindowGlass.ts) */ seed: number }
export interface HouseParts { /** a walk-in house (buildHouse with `hollow`): the height of its siding walls, which interiors/shell.ts rebuilds with doorways and windows cut out */ wallTop?: number; /** local positions of the wall lanterns (porch / garage) so the atmosphere can scatter their light */ lightPoints: Array<[number, number, number]>; /** every window, where it is (none for the downloaded houses, whose windows are painted on) */ windowList: WindowRect[]; siding: BufferGeometry; roof: BufferGeometry; trim: BufferGeometry; doors: BufferGeometry; lights: BufferGeometry | null; windows: Record<WindowVariant, BufferGeometry | null>; height: number; footprint: { w: number; d: number }; /** local-x extent of house + garage */ extent: { min: number; max: number } }

/**
 * Build a house's parts. `hollow`: the walk-in version (interiors/shell.ts adds the walls): the solid block of the walls and the front door's
 * flat panel are left out (a real door hangs there), the ground-floor windows get no picture of a room behind the glass (the real room is
 * there) and the concrete foundation is a ring round the walls instead of a slab through the floor.
 */
export function buildHouse(spec: HouseSpec, opts: { hollow?: boolean } = {}): HouseParts {
  const rnd = mulberry32(spec.seed);
  const siding: BufferGeometry[] = [], roof: BufferGeometry[] = [], trim: BufferGeometry[] = [], doors: BufferGeometry[] = [], lights: BufferGeometry[] = []; const lightPoints: Array<[number, number, number]> = [];
  const wins: WinDef[] = [];
  let W: number, D: number, H: number; let doorX = 0;
  if (spec.kind === 'colonial') {
    W = 10.5; D = 8.2; H = 5.4; const rise = 2.6, over = 0.55, lift = eaveLift(rise, over, D / 2 + over);
    siding.push(box(W, H + lift, D, 0, (H + lift) / 2, 0));
    roof.push(gableRoof(W, D, rise, over, 0, H, 0, false));
    const gh = rise - 0.06 - lift; siding.push(gableEnd(D, gh, 0.2, -W / 2 + 0.1, H + lift, 0, Math.PI / 2), gableEnd(D, gh, 0.2, W / 2 - 0.1, H + lift, 0, Math.PI / 2));
    siding.push(box(1.0, 2.8, 1.0, W / 2 - 1.4, H + 1.5, -1.2));                      // chimney
    trim.push(box(1.2, 0.2, 1.2, W / 2 - 1.4, H + 2.9, -1.2));
    for (const fx of [-3.4, 0, 3.4]) wins.push({ x: fx, y: 3.9, z: D / 2, w: 1.0, h: 1.5, ry: 0, shutters: true });
    for (const fx of [-3.4, 3.4]) wins.push({ x: fx, y: 1.5, z: D / 2, w: 1.0, h: 1.5, ry: 0, shutters: true });
    wins.push({ x: -W / 2, y: 3.9, z: 0, w: 0.9, h: 1.4, ry: -Math.PI / 2 }, { x: W / 2, y: 3.9, z: 0, w: 0.9, h: 1.4, ry: Math.PI / 2 }, { x: W / 2, y: 1.5, z: 1.5, w: 0.9, h: 1.4, ry: Math.PI / 2 });
    doors.push(box(1.0, 2.1, 0.12, 0, 1.05, D / 2 + 0.03));
    // stoop with a flat-roofed hood on two posts
    trim.push(box(0.12, 2.35, 0.12, -0.7, 1.2, D / 2 + 1.3), box(0.12, 2.35, 0.12, 0.7, 1.2, D / 2 + 1.3), box(1.9, 0.24, 1.7, 0, 0.12, D / 2 + 0.85), box(1.9, 0.12, 0.14, 0, 2.4, D / 2 + 1.64));
    roof.push(box(2.0, 0.12, 1.9, 0, 2.55, D / 2 + 0.82, 0, 0.20));
    siding.push(box(1.7, 0.5, 0.06, 0, 2.2, D / 2 + 0.04));
  } else if (spec.kind === 'cottage') {
    W = 7.6; D = 7.6; H = 3.1; const rise = 2.9, over = 0.5, lift = eaveLift(rise, over, W / 2 + over);
    siding.push(box(W, H + lift, D, 0, (H + lift) / 2, 0));
    roof.push(gableRoof(W, D, rise, over, 0, H, 0, true));
    const gh = rise - 0.06 - lift; siding.push(gableEnd(W, gh, 0.2, 0, H + lift, D / 2 - 0.1, 0), gableEnd(W, gh, 0.2, 0, H + lift, -D / 2 + 0.1, 0));
    siding.push(box(0.9, 2.6, 0.9, -W / 2 + 1.2, H + 1.1, 0.5));
    trim.push(box(1.1, 0.18, 1.1, -W / 2 + 1.2, H + 2.45, 0.5));
    wins.push({ x: -2.2, y: 1.6, z: D / 2, w: 1.0, h: 1.4, ry: 0, shutters: true }, { x: 2.2, y: 1.6, z: D / 2, w: 1.0, h: 1.4, ry: 0, shutters: true }, { x: 0, y: H + 1.2, z: D / 2 - 0.05, w: 0.8, h: 0.9, ry: 0 });
    wins.push({ x: -W / 2, y: 1.6, z: -1.5, w: 0.9, h: 1.3, ry: -Math.PI / 2 }, { x: W / 2, y: 1.6, z: -1.5, w: 0.9, h: 1.3, ry: Math.PI / 2 }, { x: W / 2, y: 1.6, z: 1.8, w: 0.9, h: 1.3, ry: Math.PI / 2 });
    doors.push(box(0.95, 2.05, 0.12, 0, 1.02, D / 2 + 0.03));
    for (const px of [-W / 2 + 0.4, -1.5, 1.5, W / 2 - 0.4]) trim.push(box(0.14, 2.7, 0.14, px, 1.35, D / 2 + 1.9));
    trim.push(box(W, 0.16, 2.2, 0, 2.75, D / 2 + 1.05), box(W, 0.2, 2.0, 0, 0.1, D / 2 + 1.05));
    roof.push(box(W + 0.3, 0.12, 2.4, 0, 2.95, D / 2 + 1.05, 0, 0.12));
  } else {
    // ranch: long single storey, low gable roof, picture window, small stoop
    W = 12.6; D = 7.6; H = 2.75; const rise = 1.55, over = 0.65, lift = eaveLift(rise, over, D / 2 + over); doorX = 2.4;
    siding.push(box(W, H + lift, D, 0, (H + lift) / 2, 0));
    roof.push(gableRoof(W, D, rise, over, 0, H, 0, false));
    const gh = rise - 0.06 - lift; siding.push(gableEnd(D, gh, 0.2, -W / 2 + 0.1, H + lift, 0, Math.PI / 2), gableEnd(D, gh, 0.2, W / 2 - 0.1, H + lift, 0, Math.PI / 2));
    siding.push(box(0.9, 2.2, 0.9, -2.2, H + 1.0, -1.4)); trim.push(box(1.1, 0.16, 1.1, -2.2, H + 2.1, -1.4));
    wins.push({ x: -4.2, y: 1.45, z: D / 2, w: 1.1, h: 1.3, ry: 0, shutters: true }, { x: -1.0, y: 1.4, z: D / 2, w: 2.2, h: 1.35, ry: 0 }, { x: 5.2, y: 1.45, z: D / 2, w: 1.1, h: 1.3, ry: 0, shutters: true });
    wins.push({ x: -W / 2, y: 1.45, z: -1.2, w: 0.9, h: 1.2, ry: -Math.PI / 2 }, { x: W / 2, y: 1.45, z: 0.8, w: 0.9, h: 1.2, ry: Math.PI / 2 }, { x: W / 2, y: 1.45, z: -2.0, w: 0.9, h: 1.2, ry: Math.PI / 2 });
    doors.push(box(1.0, 2.1, 0.12, doorX, 1.05, D / 2 + 0.03));
    trim.push(box(2.2, 0.22, 1.5, doorX, 0.11, D / 2 + 0.75), box(0.12, 2.3, 0.12, doorX - 0.95, 1.15, D / 2 + 1.4), box(0.12, 2.3, 0.12, doorX + 0.95, 1.15, D / 2 + 1.4));
    roof.push(box(2.4, 0.12, 1.7, doorX, 2.45, D / 2 + 0.8, 0, 0.16));
  }
  const lightX = (spec.kind === 'cottage' ? 0.9 : doorX + 0.85), lightY = 1.95, lightZ = spec.kind === 'cottage' ? D / 2 + 0.06 : D / 2 + 0.06;
  if (rnd() < 0.55 || spec.litWindows > 0) { lights.push(box(0.12, 0.22, 0.12, lightX, lightY, lightZ)); lightPoints.push([lightX, lightY, lightZ + 0.2]); }
  if (opts.hollow) {                                                                     // a ring under the walls, open at the doorways (the doors' thresholds are at floor level)
    const ex = planFor(spec.kind).exits;
    for (const zf of [D / 2 - 0.02, -D / 2 + 0.02]) { let x0 = -W / 2 - 0.05; for (const e of ex.filter((q) => Math.sign(q.z) === Math.sign(zf)).sort((a, b) => a.x - b.x)) { const g0 = e.x - e.w / 2 - 0.02; if (g0 - x0 > 0.01) trim.push(box(g0 - x0, 0.42, 0.14, (x0 + g0) / 2, 0.21, zf)); x0 = e.x + e.w / 2 + 0.02; } trim.push(box(W / 2 + 0.05 - x0, 0.42, 0.14, (x0 + W / 2 + 0.05) / 2, 0.21, zf)); }
    trim.push(box(0.14, 0.42, D - 0.1, -W / 2 + 0.02, 0.21, 0), box(0.14, 0.42, D - 0.1, W / 2 - 0.02, 0.21, 0));
  }
  else trim.push(box(W + 0.1, 0.42, D + 0.1, 0, 0.21, 0));                                   // concrete foundation
  trim.push(box(0.9, 0.8, 0.9, W / 2 + 0.55, 0.4, -D / 4));                             // AC condenser
  trim.push(box(0.08, H - 0.2, 0.08, -W / 2 + 0.1, (H - 0.2) / 2 + 0.2, D / 2 + 0.06));  // downspouts
  trim.push(box(0.08, H - 0.2, 0.08, W / 2 - 0.1, (H - 0.2) / 2 + 0.2, D / 2 + 0.06));
  let minX = -W / 2, maxX = W / 2;
  if (spec.garage !== 'none') {
    const gw = 4.0, gd = 6.2, gh0 = 2.9, rise = 1.1, over = 0.4, lift = eaveLift(rise, over, gw / 2 + over);
    const gx = (spec.garage === 'left' ? -1 : 1) * (W / 2 + gw / 2 - 0.05);
    const gz = D / 2 - gd / 2;                       // garage front flush with the house front (z = D/2)
    siding.push(box(gw, gh0 + lift, gd, gx, (gh0 + lift) / 2, gz));
    roof.push(gableRoof(gw, gd, rise, over, gx, gh0, gz, true));
    const gt = rise - 0.06 - lift; siding.push(gableEnd(gw, gt, 0.2, gx, gh0 + lift, D / 2 - 0.1, 0), gableEnd(gw, gt, 0.2, gx, gh0 + lift, D / 2 - gd + 0.1, 0));
    doors.push(box(3.1, 2.15, 0.14, gx, 1.075, D / 2 + 0.07));
    for (let i = 1; i < 4; i++) trim.push(box(3.1, 0.035, 0.05, gx, i * 0.54, D / 2 + 0.145));
    trim.push(box(gw + 0.1, 0.3, gd + 0.1, gx, 0.15, gz), box(0.08, gh0 - 0.2, 0.08, gx + (spec.garage === 'left' ? -1 : 1) * (gw / 2 - 0.1), (gh0 - 0.2) / 2 + 0.2, D / 2 + 0.06));
    lights.push(box(0.12, 0.22, 0.12, gx + 1.9, 2.5, D / 2 + 0.06)); lightPoints.push([gx + 1.9, 2.5, D / 2 + 0.26]);
    if (spec.garage === 'left') minX = gx - gw / 2; else maxX = gx + gw / 2;
  }
  // window frames + sills (trim) and the window quads (cards) grouped by variant
  const variants: WindowVariant[] = ['dark', 'curtain', 'curtainDark', 'blind'];
  const buckets: Record<WindowVariant, BufferGeometry[]> = { dark: [], curtain: [], curtainDark: [], blind: [], lit: [] };
  let lit = spec.litWindows; const windowList: WindowRect[] = [];
  wins.forEach((w, wi) => {
    const f = 0.09;
    const place = (g: BufferGeometry, dx: number, dy: number, dz: number): BufferGeometry => { const m = new Matrix4().makeRotationY(w.ry); g.applyMatrix4(m); g.translate(w.x, w.y, w.z); const off = new Vector3(dx, dy, dz).applyMatrix4(m); g.translate(off.x, off.y, off.z); return g; };
    trim.push(
      place(box(w.w + f * 2, f, 0.09, 0, 0, 0), 0, w.h / 2 + f / 2, 0.045), place(box(w.w + f * 2, f, 0.09, 0, 0, 0), 0, -w.h / 2 - f / 2, 0.045),
      place(box(f, w.h, 0.09, 0, 0, 0), -w.w / 2 - f / 2, 0, 0.045), place(box(f, w.h, 0.09, 0, 0, 0), w.w / 2 + f / 2, 0, 0.045),
      place(box(w.w + 0.3, 0.07, 0.2, 0, 0, 0), 0, -w.h / 2 - f - 0.04, 0.1),
    );
    if (w.shutters && rnd() < 0.75) for (const sx of [-1, 1]) doors.push(place(box(0.36, w.h + 0.1, 0.05, 0, 0, 0), sx * (w.w / 2 + 0.3), 0, 0.03));
    const v: WindowVariant = lit > 0 && rnd() < 0.5 ? (lit--, 'lit') : (variants[Math.floor(rnd() * variants.length)] as WindowVariant);
    const seed = windowSeed(spec.seed, wi);
    if (!(opts.hollow && w.y - w.h / 2 < DIMS[spec.kind].ceiling)) buckets[v].push(place(tagPane(T(new PlaneGeometry(w.w, w.h)), seed, w.w, w.h), 0, 0, 0.012));
    windowList.push({ x: w.x, y: w.y, z: w.z, w: w.w, h: w.h, ry: w.ry, variant: v, seed });
  });
  const windows = {} as Record<WindowVariant, BufferGeometry | null>;
  (Object.keys(buckets) as WindowVariant[]).forEach((k) => { windows[k] = buckets[k].length ? (mergeGeometries(buckets[k]) as BufferGeometry) : null; });
  const m = (a: BufferGeometry[]): BufferGeometry => mergeGeometries(a) as BufferGeometry;
  let wallTop: number | undefined;
  if (opts.hollow) { const g = siding.shift()!; g.computeBoundingBox(); wallTop = g.boundingBox!.max.y; g.dispose(); doors.shift()?.dispose(); }   // the solid wall block and the front door's panel are the first of each in every kind
  return { wallTop, lightPoints, windowList, siding: m(siding), roof: m(roof), trim: m(trim), doors: m(doors), lights: lights.length ? m(lights) : null, windows, height: H, footprint: { w: W, d: D }, extent: { min: minX, max: maxX } };
}

/** Interior-silhouette card textures (shared). */
export function makeWindowCards(): Record<WindowVariant, Texture> {
  const room = (g: CanvasRenderingContext2D, w: number, h: number, top: string, bot: string): void => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
  return {
    dark: canvasTexture(64, 96, (g, w, h) => { room(g, w, h, '#05070a', '#020304'); g.fillStyle = '#030405'; g.fillRect(w * 0.12, h * 0.55, w * 0.32, h * 0.45); g.fillRect(w * 0.6, h * 0.35, w * 0.16, h * 0.65); }),
    curtain: canvasTexture(64, 96, (g, w, h) => { room(g, w, h, '#2b2924', '#15130f'); for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(0,0,0,${0.12 + 0.12 * Math.sin(i * 1.7)})`; g.fillRect((i / 9) * w, 0, w / 18, h); } g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, w, h * 0.06); }),
    curtainDark: canvasTexture(64, 96, (g, w, h) => { room(g, w, h, '#17100f', '#0a0605'); for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(0,0,0,${0.2 + 0.15 * Math.sin(i * 2.3)})`; g.fillRect((i / 9) * w, 0, w / 16, h); } }),
    blind: canvasTexture(64, 96, (g, w, h) => { room(g, w, h, '#232628', '#101213'); for (let y = 0; y < h; y += 5) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y, w, 1.6); } g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, w, h * 0.12); }),
    lit: canvasTexture(64, 96, (g, w, h) => { room(g, w, h, '#a8793f', '#5d3a17'); const rg = g.createRadialGradient(w * 0.5, h * 0.35, 2, w * 0.5, h * 0.35, w * 0.8); rg.addColorStop(0, 'rgba(255,214,150,0.9)'); rg.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(30,18,8,0.85)'; g.fillRect(w * 0.15, h * 0.62, w * 0.3, h * 0.38); g.fillRect(w * 0.62, h * 0.5, w * 0.1, h * 0.5); g.beginPath(); g.ellipse(w * 0.67, h * 0.46, w * 0.1, h * 0.06, 0, 0, Math.PI * 2); g.fill(); }),
  };
}

/** Assemble a house as a Group of merged meshes (siding, roof, trim, doors, window cards). */
export function makeHouseMesh(parts: HouseParts, spec: HouseSpec, cards: Record<WindowVariant, Texture>, env: Texture | null, far = false): Group {
  const grp = new Group();
  const sidingMat = patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 }), { feature: 'siding', sidingColor: COLORWAYS[spec.colorway % COLORWAYS.length] as Color });
  const roofMat = patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), { feature: 'roof' });
  const trimMat = patchMaterial(new MeshStandardMaterial({ color: new Color(0.30, 0.30, 0.28), roughness: 0.75 }), { feature: 'grime' });
  const doorMat = patchMaterial(new MeshStandardMaterial({ color: new Color(0.10, 0.13, 0.12), roughness: 0.7 }), { feature: 'grime' });
  grp.add(new Mesh(parts.siding, sidingMat), new Mesh(parts.roof, roofMat));
  if (far) { grp.traverse((o) => { if (o instanceof Mesh) { o.castShadow = false; o.receiveShadow = true; } }); return grp; }
  grp.add(new Mesh(parts.trim, trimMat), new Mesh(parts.doors, doorMat));
  if (parts.lights) grp.add(new Mesh(parts.lights, patchMaterial(new MeshBasicMaterial({ color: new Color(6.0, 3.9, 1.8), toneMapped: false }), { fog: 'normal' })));
  void cards;
  (Object.keys(parts.windows) as WindowVariant[]).forEach((k) => {
    const g = parts.windows[k]; if (!g) return;
    grp.add(new Mesh(g, windowPaneMaterial({ lit: k === 'lit' ? 1 : 0, cover: WINDOW_COVER[k], env })));
  });
  const spill = windowSpillGeometry(parts.windowList.filter((w) => w.variant === 'lit'));
  if (spill) { const sm = new Mesh(spill, windowSpillMaterial()); sm.renderOrder = 2; grp.add(sm); }
  grp.traverse((o) => { if (o instanceof Mesh) { o.castShadow = o.material === sidingMat || o.material === roofMat; o.receiveShadow = true; } });
  return grp;
}
