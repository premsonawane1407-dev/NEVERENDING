/**
 * The evidence as objects in the world (src/story/evidence.ts says what each is). Every object is built with its face toward its own +z
 * (so it can be held up to the eye by turning +z to the camera) and lies or hangs where StoryPlaces puts it.
 * Paper (letter, card, clipping, photograph, calendar) is two sheets back to back, a fraction of a millimetre apart, faces from paper.ts.
 * The framed photograph is the Poly Haven frame the houses already use with her portrait in it; the necklace a fine chain snapped in two
 * with an oval locket, its initials and the inscription inside cut into the metal (drawn as a bump map); the diary an open book.
 * Materials take the game's fog and the house's daylight like everything indoors (patchMaterial).
 */
import { BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, FrontSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, TubeGeometry, Vector3, type Material, type Object3D, type Texture } from 'three';
import { patchMaterial } from '../world/materials';
import { mulberry32 } from '../core/Rng';
import { calendar, card, clipping, diaryPages, letter, loadFonts, photo, storyTexture, type Sheet } from './paper';
import type { Evidence } from './evidence';

export interface EvidenceObject {
  root: Group;
  /** the size of its face (m): the examine view frames this */ w: number; h: number;
  /** lies on a surface (paper, jewellery), stands (the frame), or hangs on a wall (the calendar) */ rest: 'flat' | 'stand' | 'wall';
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
async function framed(load: (name: string) => Promise<Object3D | null>): Promise<{ group: Group; w: number; h: number }> {
  const g = new Group(), frame = await load('standing_picture_frame_01'), pic = await storyTexture('portrait.jpg');
  if (frame) { frame.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const mat = m.material as MeshStandardMaterial; if (mat.name?.includes('artwork')) { mat.map = pic; pic.flipY = false; mat.needsUpdate = true; } }); frame.rotation.y = 0; g.add(frame); }
  return { group: g, w: 0.17, h: 0.22 };
}

/** Build one piece. `load` gives a prepared furniture model (Furnisher.piece). */
export async function buildEvidence(e: Evidence, load: (name: string) => Promise<Object3D | null>): Promise<EvidenceObject> {
  await loadFonts(); const root = new Group(); root.name = `evidence:${e.id}`; const mats: Material[] = []; const tex: Texture[] = [];
  let w = 0.2, h = 0.2, rest: EvidenceObject['rest'] = 'flat';
  const sheet = (s: Sheet, gloss = false): void => { const p = paperSheet(s, 0.85, gloss); root.add(p.group); mats.push(...p.mats); tex.push(s.map, s.back, ...(s.alpha ? [s.alpha] : [])); w = s.w; h = s.h; };
  switch (e.kind) {
    case 'letter': sheet(await letter(e.face)); break;
    case 'invitation': sheet(await card(e.face, e.back ?? [])); break;
    case 'clipping': sheet(await clipping(e.face, e.back ?? [])); break;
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
  }
  root.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.receiveShadow = true; } });
  return { root, w, h, rest, dispose: () => { for (const m of mats) m.dispose(); for (const t of tex) t.dispose(); root.traverse((o) => (o as Mesh).geometry?.dispose()); } };
}
