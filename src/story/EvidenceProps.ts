/**
 * The evidence as objects in the world (src/story/evidence.ts says what each is). Every object is built with its face toward its own +z
 * (so it can be held up to the eye by turning +z to the camera) and lies or hangs where StoryPlaces puts it.
 * Paper (letter, card, clipping, photograph, calendar) is two sheets back to back, a fraction of a millimetre apart, faces from paper.ts.
 * The framed photograph is the Poly Haven frame the houses already use with her portrait in it; the necklace a fine chain snapped in two
 * with an oval locket, its initials and the inscription inside cut into the metal (drawn as a bump map); the diary an open book.
 * Materials take the game's fog and the house's daylight like everything indoors (patchMaterial).
 */
import { Box3, BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, FrontSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, TubeGeometry, Vector3, type Material, type Object3D, type Texture } from 'three';
import { patchMaterial } from '../world/materials';
import { mulberry32 } from '../core/Rng';
import { calendar, card, cartridgeBox, clipping, diaryPages, guestCheck, ledger, letter, loadFonts, matchbook, phoneFaces, photo, polaroid, storyTexture, type Sheet } from './paper';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Evidence } from './evidence';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Revolver } from '../gun/Revolver';
import { Cylinder } from '../gun/cylinder';

export interface EvidenceObject {
  root: Group;
  /** the size of its face (m): the examine view frames this */ w: number; h: number;
  /** lies on a surface face up (paper, jewellery), face down (the instant photograph at the corner), stands (the frame), or hangs on a wall (the calendar) */ rest: 'flat' | 'down' | 'stand' | 'wall';
  dispose(): void;
}

const fogged = <T extends Material>(m: T): T => patchMaterial(m, { feature: 'none' });
function paperSheet(s: Sheet, rough = 0.85, gloss = false): { group: Group; mats: Material[] } {
  const g = new Group(), geo = new PlaneGeometry(s.w, s.h);
  const front = fogged(new MeshStandardMaterial({ map: s.map, roughness: gloss ? 0.32 : rough, metalness: 0, side: FrontSide, alphaMap: s.alpha ?? null, alphaTest: s.alpha ? 0.5 : 0, envMapIntensity: 0.4 }));
  const back = fogged(new MeshStandardMaterial({ map: s.back, roughness: rough, metalness: 0, side: FrontSide, alphaMap: s.alpha ?? null, alphaTest: s.alpha ? 0.5 : 0, envMapIntensity: 0.3 }));
  if (s.alpha) { const a = s.alpha.clone(); a.repeat.x = -1; a.offset.x = 1; a.needsUpdate = true; back.alphaMap = a; }       // the back is mirrored left-right, as turning a sheet over does
  const f = new Mesh(geo, front), b = new Mesh(geo, back); b.rotation.y = Math.PI; b.position.z = -0.0003; f.castShadow = b.castShadow = false; f.receiveShadow = b.receiveShadow = true;
  g.add(f, b); return { group: g, mats: [front, back] };
}
function engraving(text: readonly string[], seed: number): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  g.textAlign = 'center'; const r = mulberry32(seed);
  text.forEach((t, i) => { g.font = `${text.length > 1 ? 54 : 84}px "NE Script"`; g.fillStyle = '#303030'; g.fillText(t, 128 + (r() - 0.5) * 3, 128 + (i - (text.length - 1) / 2) * 62 + 24); });
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},0.08)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 30, 1); }   // fine scratches
  return new CanvasTexture(c);
}
function necklace(e: Evidence): { group: Group; mats: Material[]; w: number; h: number } {
  const g = new Group(), gold = fogged(new MeshStandardMaterial({ color: new Color(0.80, 0.62, 0.33), metalness: 1, roughness: 0.32, envMapIntensity: 0.9 })); const mats: Material[] = [gold];
  const r = mulberry32(5);
  for (const [sx, n] of [[-1, 14], [1, 11]] as const) {      // the chain, snapped: two strands lying loose
    const pts: Vector3[] = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new Vector3(sx * (0.008 + t * 0.07) + (r() - 0.5) * 0.01, 0.02 + Math.sin(t * 3 + sx) * 0.03 - t * 0.02 * sx, 0.002)); }
    g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.0007, 5, false), gold));
  }
  const bumpF = engraving(e.face, 1), bumpB = engraving(e.back ?? [], 2);
  const lf = fogged(new MeshStandardMaterial({ color: new Color(0.80, 0.62, 0.33), metalness: 1, roughness: 0.28, bumpMap: bumpF, bumpScale: 1.5 })), lb = fogged(new MeshStandardMaterial({ color: new Color(0.78, 0.60, 0.32), metalness: 1, roughness: 0.34, bumpMap: bumpB, bumpScale: 1.5 }));
  const edge = gold; mats.push(lf, lb);
  const disc = new CylinderGeometry(0.011, 0.011, 0.003, 32, 1); disc.rotateX(Math.PI / 2); disc.scale(1, 1.3, 1);
  const locket = new Mesh(disc, [edge, lf, lb]); locket.position.set(0, -0.012, 0.0015); g.add(locket);
  // cylinder groups: 0 side, 1 top (+y before the turn: now +z, the face), 2 bottom (the back)
  return { group: g, mats, w: 0.09, h: 0.07 };
}
/**
 * A cellular phone of the period (the flip phones of 1989 to 1995: about 6 x 15 x 2.3 cm closed, a hinged flip over the keypad that carried the
 * microphone, a stub antenna, a small segment display, a battery pack clipped on the back), unbranded. Lying on its back with the flip snapped
 * off at the hinge and lying beside it, the display cracked and still lit, showing what it was dialling. Its back is the battery with a label-maker label on it.
 */
async function phone(e: Evidence): Promise<{ group: Group; mats: Material[]; tex: Texture[]; w: number; h: number }> {
  const g = new Group(), f = await phoneFaces(e.back ?? []);
  const shell = fogged(new MeshStandardMaterial({ color: new Color(0.055, 0.058, 0.062), roughness: 0.46, metalness: 0, envMapIntensity: 0.7 }));
  const scuffed = fogged(new MeshStandardMaterial({ color: new Color(0.075, 0.078, 0.08), roughness: 0.62, metalness: 0 }));
  const keys = fogged(new MeshStandardMaterial({ map: f.keys, roughness: 0.55, metalness: 0 }));
  const glass = fogged(new MeshStandardMaterial({ map: f.screen, emissiveMap: f.screen, emissive: new Color(0.55, 0.62, 0.4), emissiveIntensity: 0.9, roughness: 0.12, metalness: 0, envMapIntensity: 1.1 }));   // still lit: the one light at the corner that is not a street lamp
  const label = fogged(new MeshStandardMaterial({ map: f.label, roughness: 0.7, metalness: 0 }));
  const W = 0.056, H = 0.148, D = 0.021;
  const body = new Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.006), shell); body.position.set(0, 0, D / 2); g.add(body);
  const kp = new Mesh(new PlaneGeometry(W * 0.86, H * 0.5), keys); kp.position.set(0, -H * 0.19, D + 0.0004); g.add(kp);
  const sc = new Mesh(new PlaneGeometry(W * 0.72, W * 0.36), glass); sc.position.set(0, H * 0.2, D + 0.0006); g.add(sc);
  for (let i = 0; i < 5; i++) { const slot = new Mesh(new BoxGeometry(W * 0.4, 0.0012, 0.0008), scuffed); slot.position.set(0, H * 0.4 - i * 0.0026, D + 0.0002); g.add(slot); }   // the earpiece grille
  const ant = new Mesh(new CylinderGeometry(0.0035, 0.0042, 0.03, 16), scuffed); ant.position.set(W * 0.32, H / 2 + 0.013, D * 0.62); g.add(ant);
  const bat = new Mesh(new RoundedBoxGeometry(W * 0.9, H * 0.62, 0.006, 3, 0.002), shell); bat.position.set(0, -H * 0.12, -0.0025); g.add(bat);
  const lab = new Mesh(new PlaneGeometry(W * 0.7, W * 0.35), label); lab.rotation.y = Math.PI; lab.position.set(0, -H * 0.1, -0.0056); g.add(lab);
  // the flip, snapped off at its hinge, lying by the phone at an angle (the broken hinge pins showing)
  const flip = new Mesh(new RoundedBoxGeometry(W * 0.96, H * 0.42, 0.005, 3, 0.002), shell); flip.position.set(W * 0.95, -H * 0.3, 0.0025); flip.rotation.z = 0.5; g.add(flip);
  for (const sx of [-1, 1]) { const pin = new Mesh(new CylinderGeometry(0.0016, 0.0016, 0.006, 10), scuffed); pin.rotation.z = Math.PI / 2; pin.position.set(sx * W * 0.38, -H / 2 + 0.002, D * 0.3); g.add(pin); }
  g.position.z = 0.0056;                                                    // lying on its battery: the lowest point at the ground
  return { group: g, mats: [shell, scuffed, keys, glass, label], tex: [f.keys, f.screen, f.label], w: 0.11, h: 0.17 };
}
async function framed(load: (name: string) => Promise<Object3D | null>): Promise<{ group: Group; w: number; h: number }> {
  const g = new Group(), frame = await load('standing_picture_frame_01'), pic = await storyTexture('portrait.jpg');
  if (frame) { frame.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const mat = m.material as MeshStandardMaterial; if (mat.name?.includes('artwork')) { mat.map = pic; pic.flipY = false; mat.needsUpdate = true; } }); frame.rotation.y = 0; g.add(frame); }
  return { group: g, w: 0.17, h: 0.22 };
}

/**
 * The detective's revolver as he left it (GUN_PLAN G6): the same model the player's hands hold (public/assets/models/revolver.glb, its own copy,
 * the materials taking the house's fog), hammer down, cylinder shut, its chambers as found (Cylinder.found: the fired cases and `live` rounds).
 * Lying on its left side, as a revolver put down on a table does (it cannot rest on its grip or its cylinder): its right side, the side the
 * cylinder swings away from, faces up. Built with the barrel along +x, so it lies beside the page with its grip toward it (Story.ts PAIR_AT).
 */
async function revolver(load: (name: string) => Promise<Object3D | null>, live: number): Promise<{ group: Group; mats: Material[]; w: number; h: number }> {
  const g = new Group(), mats: Material[] = [], src = await load('revolver'); if (!src) return { group: g, mats, w: 0.18, h: 0.12 };
  const m = cloneSkinned(src); m.traverse((o) => { const me = o as Mesh; if (!me.isMesh) return; const mat = fogged((me.material as MeshStandardMaterial).clone()); me.material = mat; mats.push(mat); me.castShadow = true; me.receiveShadow = true; });
  const rev = new Revolver(m), cyl = Cylinder.found(live); rev.pose(0, 0, 0, 0, 0, cyl.chambers);
  for (const r of rev.rounds) if (r && r.material && !mats.includes(r.material as Material)) { const mat = fogged((r.material as MeshStandardMaterial)); mats.push(mat); }   // (the live and fired cases' own materials)
  m.traverse((o) => { const me = o as Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; } });
  const turn = new Group(); turn.rotation.y = -Math.PI / 2; turn.add(m); g.add(turn); g.updateMatrixWorld(true);   // gun +x (its right side) to +z, the barrel (-z) to +x
  const b = new Box3().setFromObject(turn), c = b.getCenter(new Vector3()); turn.position.set(-c.x, -c.y, -b.min.z);   // its middle at the origin, its lowest point on the surface
  return { group: g, mats, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
}
/** The box of the detective's rounds: printed board, lid up, its bottom with his name on it. */
async function roundsBox(e: Evidence): Promise<{ group: Group; mats: Material[]; tex: Texture[]; w: number; h: number }> {
  const s = await cartridgeBox(e.face, e.back ?? []), g = new Group(), D = 0.04;
  const side = fogged(new MeshStandardMaterial({ color: new Color(0.62, 0.45, 0.13), roughness: 0.85 })), top = fogged(new MeshStandardMaterial({ map: s.map, roughness: 0.8 })), bot = fogged(new MeshStandardMaterial({ map: s.back, roughness: 0.9 }));
  const box = new Mesh(new BoxGeometry(s.w, s.h, D), [side, side, side, side, top, bot]); box.position.z = D / 2; g.add(box);   // box faces: +x -x +y -y +z (the lid, up) -z (the bottom)
  return { group: g, mats: [side, top, bot], tex: [s.map, s.back], w: s.w, h: s.h };
}

/** Build one piece. `load` gives a prepared furniture model (Furnisher.piece), or the revolver's model by the name 'revolver'; `gunLive` is how many live rounds the revolver shows. */
export async function buildEvidence(e: Evidence, load: (name: string) => Promise<Object3D | null>, gunLive = 2): Promise<EvidenceObject> {
  await loadFonts(); const root = new Group(); root.name = `evidence:${e.id}`; const mats: Material[] = []; const tex: Texture[] = [];
  let w = 0.2, h = 0.2, rest: EvidenceObject['rest'] = 'flat';
  const sheet = (s: Sheet, gloss = false): void => { const p = paperSheet(s, 0.85, gloss); root.add(p.group); mats.push(...p.mats); tex.push(s.map, s.back, ...(s.alpha ? [s.alpha] : [])); w = s.w; h = s.h; };
  switch (e.kind) {
    case 'letter': sheet(await letter(e.face)); break;
    case 'invitation': sheet(await card(e.face, e.back ?? [])); break;
    case 'clipping': sheet(await clipping(e.face, e.back ?? [], { ...(e.dated ? { dated: e.dated } : {}), ...(e.portrait === false ? { portrait: false } : {}) })); break;
    case 'photo': sheet(await photo('couple.jpg', e.back ?? [], 0.42), true); break;
    case 'calendar': sheet(await calendar()); rest = 'wall'; break;
    case 'diary': {
      const s = await diaryPages(e.face); sheet(s);
      const cover = fogged(new MeshStandardMaterial({ color: new Color(0.20, 0.09, 0.06), roughness: 0.7 })); mats.push(cover);
      const c = new Mesh(new BoxGeometry(s.w + 0.012, s.h + 0.012, 0.004), cover); c.position.z = -0.003; root.add(c);
      const block = new Mesh(new BoxGeometry(s.w, s.h, 0.012), fogged(new MeshStandardMaterial({ color: new Color(0.86, 0.82, 0.72), roughness: 0.9 }))); block.position.z = -0.0075; root.add(block); break;
    }
    case 'necklace': { const n = necklace(e); root.add(n.group); mats.push(...n.mats); w = n.w; h = n.h; break; }
    case 'portrait': { const f = await framed(load); root.add(f.group); w = f.w; h = f.h; rest = 'stand'; break; }
    case 'phone': { const p = await phone(e); root.add(p.group); mats.push(...p.mats); tex.push(...p.tex); w = p.w; h = p.h; break; }
    case 'polaroid': sheet(await polaroid('porch.jpg', e.face), true); rest = 'down'; break;
    case 'check': sheet(await guestCheck(e.face, e.back ?? [])); break;
    case 'ledger': {
      const s = await ledger(e.face); sheet(s);
      const cover = fogged(new MeshStandardMaterial({ color: new Color(0.10, 0.16, 0.10), roughness: 0.75 })); mats.push(cover);   // green cloth boards, like the bound reservation books of the period
      const c = new Mesh(new BoxGeometry(s.w + 0.014, s.h + 0.014, 0.004), cover); c.position.z = -0.012; root.add(c);
      const block = new Mesh(new BoxGeometry(s.w, s.h, 0.018), fogged(new MeshStandardMaterial({ color: new Color(0.88, 0.85, 0.76), roughness: 0.9 }))); block.position.z = -0.0095; root.add(block); break;
    }
    case 'matchbook': {
      const s = await matchbook(e.face, e.back ?? []); sheet(s);
      const board = fogged(new MeshStandardMaterial({ color: new Color(0.30, 0.07, 0.07), roughness: 0.8 })); mats.push(board);
      const b = new Mesh(new BoxGeometry(s.w, s.h, 0.005), board); b.position.z = -0.0029; root.add(b); break;   // the folded board and the comb of matches inside
    }
    case 'revolver': { const r = await revolver(load, gunLive); root.add(r.group); mats.push(...r.mats); w = r.w; h = r.h; break; }
    case 'rounds': { const b = await roundsBox(e); root.add(b.group); mats.push(...b.mats); tex.push(...b.tex); w = b.w; h = b.h; break; }
  }
  root.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.receiveShadow = true; } });
  return { root, w, h, rest, dispose: () => { for (const m of mats) m.dispose(); for (const t of tex) t.dispose(); root.traverse((o) => (o as Mesh).geometry?.dispose()); } };
}
