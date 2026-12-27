/**
 * The player's own picture for the Hollow (docs/CHARACTER_REALISM/HOLLOW_FACE.md). Presentation only.
 *
 * When the player gives him a face, he wears a cardboard box over his head, and their picture is a print taped to its front (the owner, 2026-12-27:
 * a picture laid on his skin "doesn't look good"; "add cartoon box over his head ... so it looks good and doesnt crash the vibe"). A crude covering over a
 * killer's head with a face put on it is one of horror's oldest pictures (the sack-head killers: The Town That Dreaded Sundown, Friday the 13th Part 2,
 * The Strangers' bag with a drawn smile, Resident Evil 4's sack-headed chainsaw men, Little Nightmares 2's Hunter), so the box reads as something he chose to
 * wear, not as a glitch. It is cartoonish in shape (a tall carton with soft folded edges and its flaps sprung open) and real in its light: the street's fog,
 * the torch, the lamps and shadows fall on it as on him, and it is shaded with his own character look, so it is no brighter or flatter than he is.
 *   - the box hangs from his head bone, so it goes where his head goes (the pause's roll, the tilts, the reach); his neck goes in through a hole in its bottom;
 *   - the cardboard, tape and print textures are drawn in code (no licence: nothing is downloaded);
 *   - one picture for every Hollow: choosing it in the studio puts the box on him everywhere at once;
 *   - the picture never leaves the browser (faceStore.ts).
 * With no picture he is as he was: no box.
 */
import { BufferGeometry, CanvasTexture, DataTexture, DoubleSide, Group, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Quaternion, RGBAFormat, Shape, ShapeGeometry, SRGBColorSpace, Texture, Vector3, type Bone, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { patchMaterial } from '../../world/materials';
import { applyCharacterLook } from '../CharacterLook';
import { BOX, checkFaceFile, cropRect, FACE_MIN_SIDE, FACE_PROBLEM, fitSize, type FaceProblem } from './faceImage';
import { clearFace, loadFace, saveFace, type FaceRecord } from './faceStore';

let picture: Texture | null = null, record: FaceRecord | null = null, loading: Promise<void> | null = null;
const listeners = new Set<() => void>(), boxes = new Set<Group>();
const changed = (): void => { for (const b of boxes) b.visible = !!picture; for (const f of listeners) f(); };

/** Is the box (with a picture) on him now? */
export const hasHollowFace = (): boolean => !!picture;
/** Called whenever the picture is put on or taken off (the studio redraws its buttons). */
export function onHollowFaceChange(f: () => void): () => void { listeners.add(f); return () => listeners.delete(f); }
/** For checks: whether the box is on, the kept picture's size, and how many boxes are in the scene now. */
export const hollowFaceState = (): { on: boolean; size: [number, number] | null; boxes: number } => ({ on: hasHollowFace(), size: record ? [record.w, record.h] : null, boxes: boxes.size });

// ------------------------------------------------------------------------------------------------ the box's materials (made once, shared)
let mats: { card: MeshStandardMaterial; inside: MeshStandardMaterial; tape: MeshStandardMaterial; paper: MeshStandardMaterial; photo: MeshStandardMaterial } | null = null;
const blank = new DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1, RGBAFormat); blank.colorSpace = SRGBColorSpace; blank.needsUpdate = true;

function canvas(w: number, h: number): { c: HTMLCanvasElement | OffscreenCanvas; g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null; if (!g) throw new Error('no 2d canvas');
  return { c, g };
}
const rnd = (() => { let s = 7; return (): number => ((s = (s * 16807) % 2147483647) / 2147483647); })();

/** Kraft cardboard: warm brown, the flutes showing faintly through, scuffs, a water stain, darker worn edges and a dark outline (the cartoon's ink line). */
function cardboard(): { map: CanvasTexture; bump: CanvasTexture } {
  const S = 512, { c, g } = canvas(S, S), b = canvas(S, S);
  g.fillStyle = '#a27850'; g.fillRect(0, 0, S, S);   // (kraft: about a fifth of the light back in linear terms, as his ash skin's bake)
  for (let i = 0; i < 2600; i++) { const v = rnd(); g.fillStyle = v < 0.5 ? `rgba(70,45,20,${0.05 + 0.08 * rnd()})` : `rgba(205,170,120,${0.04 + 0.07 * rnd()})`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3); }
  b.g.fillStyle = '#808080'; b.g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 9) { g.fillStyle = 'rgba(60,38,16,0.07)'; g.fillRect(x, 0, 2, S); b.g.fillStyle = 'rgba(255,255,255,0.35)'; b.g.fillRect(x, 0, 4, S); }   // the flutes under the liner
  for (let i = 0; i < 5; i++) { const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 60, gr = g.createRadialGradient(x, y, r * 0.2, x, y, r); gr.addColorStop(0, 'rgba(60,38,18,0.18)'); gr.addColorStop(0.85, 'rgba(60,38,18,0.1)'); gr.addColorStop(1, 'rgba(60,38,18,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }   // damp
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(230,205,160,${0.15 + 0.2 * rnd()})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); const x = rnd() * S, y = rnd() * S; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 20); g.stroke(); }   // scuffs through to the paler fibre
  const edge = g.createLinearGradient(0, 0, S, 0); edge.addColorStop(0, 'rgba(40,25,10,0.55)'); edge.addColorStop(0.03, 'rgba(40,25,10,0)'); edge.addColorStop(0.97, 'rgba(40,25,10,0)'); edge.addColorStop(1, 'rgba(40,25,10,0.55)');
  g.fillStyle = edge; g.fillRect(0, 0, S, S); g.save(); g.translate(S, 0); g.rotate(Math.PI / 2); g.fillStyle = edge; g.fillRect(0, 0, S, S); g.restore();
  g.strokeStyle = 'rgba(25,15,6,0.85)'; g.lineWidth = 5; g.strokeRect(2.5, 2.5, S - 5, S - 5);   // the outline that makes it a cartoon carton
  const map = new CanvasTexture(c as HTMLCanvasElement), bump = new CanvasTexture(b.c as HTMLCanvasElement);
  map.colorSpace = SRGBColorSpace; for (const t of [map, bump]) { t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; }
  return { map, bump };
}
/** Brown packing tape, a little glossy, with its torn ends. */
function tapeTexture(): CanvasTexture {
  const { c, g } = canvas(128, 32); g.fillStyle = '#b8935a'; g.fillRect(0, 0, 128, 32);
  for (let x = 0; x < 128; x += 3) { g.fillStyle = `rgba(255,235,190,${0.05 + 0.08 * rnd()})`; g.fillRect(x, 0, 1, 32); }
  g.clearRect(0, 0, 3, 32); g.clearRect(125, 0, 3, 32); for (let y = 0; y < 32; y += 4) { g.clearRect(3, y, 2, 2); g.clearRect(123, y + 2, 2, 2); }
  const t = new CanvasTexture(c as HTMLCanvasElement); t.colorSpace = SRGBColorSpace; return t;
}

function materials(): NonNullable<typeof mats> {
  if (mats) return mats;
  const { map, bump } = cardboard();
  const card = new MeshStandardMaterial({ name: 'hollow-box', map, bumpMap: bump, bumpScale: 0.6, roughness: 0.93, metalness: 0 });
  const inside = new MeshStandardMaterial({ name: 'hollow-box-inside', map, color: 0x6a5a48, roughness: 0.95, side: DoubleSide });
  const tape = new MeshStandardMaterial({ name: 'hollow-box-tape', map: tapeTexture(), transparent: true, alphaTest: 0.5, roughness: 0.38, metalness: 0 });
  const paper = new MeshStandardMaterial({ name: 'hollow-box-paper', color: 0xe9e4d8, roughness: 0.8 });
  const photo = new MeshStandardMaterial({ name: 'hollow-box-photo', map: blank, roughness: 0.5 });   // (a glossy print: the torch catches it)
  // the street's fog first, then the character look the Hollow himself has (the torch cut, the shoulder, the cool fill): it sits in his light, not apart from it
  for (const m of [card, inside, tape, paper, photo]) { patchMaterial(m, { feature: 'none', fog: 'normal' }); applyCharacterLook(m, { wrap: 0, sweat: 0, skinRough: m.roughness, bloodRough: m.roughness, hairRough: m.roughness, hairShade: 1 }); }
  return (mats = { card, inside, tape, paper, photo });
}

/** The box itself, in its own frame (its middle at 0, +z its front, +y up). */
function buildBox(): Group {
  const m = materials(), [w, h, d] = BOX.size, g = new Group(); g.name = 'hollow-face-box';
  const add = (geo: BufferGeometry, mat: MeshStandardMaterial, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): Mesh => { const k = new Mesh(geo, mat); k.position.set(x, y, z); k.rotation.set(rx, ry, rz); k.castShadow = true; k.receiveShadow = true; g.add(k); return k; };
  add(new RoundedBoxGeometry(w, h, d, 3, BOX.edge), m.card);
  // the bottom, seen from under him: dark card with the hole his neck comes through
  const s = new Shape(); s.moveTo(-w / 2 + 0.004, -d / 2 + 0.004); s.lineTo(w / 2 - 0.004, -d / 2 + 0.004); s.lineTo(w / 2 - 0.004, d / 2 - 0.004); s.lineTo(-w / 2 + 0.004, d / 2 - 0.004); s.closePath();
  const hole = new Path(); hole.absarc(BOX.neck[0], BOX.neck[1], BOX.hole, 0, Math.PI * 2, true); s.holes.push(hole);
  add(new ShapeGeometry(s, 24), m.inside, 0, -h / 2 - 0.001, 0, Math.PI / 2, 0, 0);
  // the flaps, sprung open at uneven angles (a box that has been opened and pulled down over a head)
  const flapT = 0.004, fl = (fw: number, fd: number): BufferGeometry => new RoundedBoxGeometry(fw, flapT, fd, 1, 0.0015);
  const front = add(fl(w * 0.98, d * 0.48), m.card); front.geometry.translate(0, 0, d * 0.24); front.position.set(0, h / 2, d / 2); front.rotation.x = -1.2;
  const back = add(fl(w * 0.98, d * 0.48), m.card); back.geometry.translate(0, 0, -d * 0.24); back.position.set(0, h / 2, -d / 2); back.rotation.x = 1.3;
  const left = add(fl(w * 0.48, d * 0.96), m.card); left.geometry.translate(-w * 0.24, 0, 0); left.position.set(-w / 2, h / 2, 0); left.rotation.z = -1.15;
  const right = add(fl(w * 0.48, d * 0.96), m.card); right.geometry.translate(w * 0.24, 0, 0); right.position.set(w / 2, h / 2, 0); right.rotation.z = 0.35;   // (this one has sprung out sideways)
  // the print on the front: a photo with a white border, a little crooked, held by four pieces of tape
  const [pw, ph] = BOX.print, B = BOX.border, zf = d / 2 + 0.0012, tilt = -0.045, y0 = 0.01;
  add(new PlaneGeometry(pw + 2 * B, ph + 2 * B), m.paper, 0, y0, zf, 0, 0, tilt);
  add(new PlaneGeometry(pw, ph), m.photo, 0, y0, zf + 0.0006, 0, 0, tilt).name = 'hollow-face-photo';
  const tape = new PlaneGeometry(0.075, 0.019);
  for (const [sx, sy, a] of [[-1, 1, 0.7], [1, 1, -0.75], [-1, -1, -0.6], [1, -1, 0.8]] as const) {
    const cx = (sx * (pw / 2 + B * 0.4)), cy = (sy * (ph / 2 + B * 0.4)), c = Math.cos(tilt), sn = Math.sin(tilt);
    add(tape, m.tape, cx * c - cy * sn, y0 + cx * sn + cy * c, zf + 0.0012, 0, 0, tilt + a);
  }
  return g;
}

/**
 * Give one Hollow the box: built once per model, hung from his head bone (placed from the bind pose, so call this before anything moves a bone), shown only
 * while there is a picture. Called by CharacterModel for his material.
 */
export function applyHollowFace(root: Object3D): void {
  if (root.userData['hollowFace']) return; root.userData['hollowFace'] = true;
  let head: Bone | null = null; root.traverse((o) => { if (!head && (o as Bone).isBone && o.name === 'Head') head = o as Bone; });
  if (!head) { console.warn('[hollow face] no Head bone: no box'); return; }
  const bone = head as Bone;
  root.updateMatrixWorld(true);
  const box = buildBox(), toModel = new Matrix4().copy(root.matrixWorld).invert();
  // the box's place in the model (over the skull, rolled with it), then into the head bone's frame
  const want = new Matrix4().compose(new Vector3(...BOX.centre), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (-BOX.roll * Math.PI) / 180), new Vector3(1, 1, 1));
  const boneInModel = new Matrix4().multiplyMatrices(toModel, bone.matrixWorld), local = new Matrix4().copy(boneInModel).invert().multiply(want);
  local.decompose(box.position, box.quaternion, box.scale);
  box.visible = !!picture; bone.add(box); boxes.add(box);
  box.addEventListener('removed', () => boxes.delete(box));
  void loadHollowFace();
}

function setPicture(src: ImageBitmap): void {
  const t = new Texture(src as unknown as HTMLImageElement); t.colorSpace = SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  const old = picture; picture = t; const m = materials(); m.photo.map = t; m.photo.needsUpdate = false; old?.dispose(); changed();
}

/** The picture kept from an earlier visit, put on him once (every Hollow asks; the first ask reads it). */
export function loadHollowFace(): Promise<void> {
  return (loading ??= (async () => {
    const r = await loadFace(); if (!r || picture) return;
    try { const bmp = await createImageBitmap(r.blob, { imageOrientation: 'flipY' }); record = r; setPicture(bmp); } catch (e) { console.warn('[hollow face] the kept picture could not be read; it is removed', e); await clearFace(); }
  })());
}

async function toBlob(c: HTMLCanvasElement | OffscreenCanvas, alpha: boolean): Promise<Blob> {
  const as = async (type: string, q?: number): Promise<Blob | null> => ('convertToBlob' in c ? c.convertToBlob({ type, quality: q }) : new Promise<Blob | null>((r) => (c as HTMLCanvasElement).toBlob(r, type, q)));
  const webp = await as('image/webp', 0.92); if (webp && webp.type === 'image/webp') return webp;   // (Safari cannot write WebP: it hands back a PNG)
  const b = alpha ? await as('image/png') : await as('image/jpeg', 0.92); if (!b) throw new Error('could not encode'); return b;
}

/**
 * Put a picture from the player's device on his box. The file is checked, decoded (turned the right way up by its EXIF orientation), cut to 3:4 from the
 * middle, scaled down to at most 768 x 1024, re-encoded (so whatever odd format or metadata it had is not kept: only pixels) and kept in this browser.
 * Resolves to the reason it was refused (null: it is on him; FACE_PROBLEM has the words) and whether this browser kept it for next time.
 */
export async function chooseHollowFace(file: File): Promise<{ problem: FaceProblem | null; kept: boolean }> {
  const bad = checkFaceFile(file); if (bad) return { problem: bad, kept: false };
  let src: ImageBitmap;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return { problem: 'unreadable', kept: false }; }
  try {
    if (Math.min(src.width, src.height) < FACE_MIN_SIDE) return { problem: 'small', kept: false };
    const crop = cropRect(src.width, src.height), size = fitSize(crop.w, crop.h);
    // a big downscale in one step aliases: halve it until it is within twice the size, then the last step
    let from: CanvasImageSource = src, fw = crop.w, fh = crop.h, fx = crop.x, fy = crop.y;
    while (fw > size.w * 2.2) { const w = Math.round(fw / 2), h = Math.round(fh / 2), s = canvas(w, h); s.g.imageSmoothingQuality = 'high'; s.g.drawImage(from, fx, fy, fw, fh, 0, 0, w, h); from = s.c as CanvasImageSource; fw = w; fh = h; fx = 0; fy = 0; }
    const out = canvas(size.w, size.h); out.g.fillStyle = '#ffffff'; out.g.fillRect(0, 0, size.w, size.h);   // a print has no clear parts: transparency prints as white paper
    out.g.imageSmoothingQuality = 'high'; out.g.drawImage(from, fx, fy, fw, fh, 0, 0, size.w, size.h);
    const blob = await toBlob(out.c, false), bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });   // (an ImageBitmap texture is not flipped on upload: flip it here)
    record = { v: 1, blob, mean: 0, w: size.w, h: size.h, at: Date.now() };
    setPicture(bmp);
    return { problem: null, kept: await saveFace(record) };
  } catch (e) { console.warn('[hollow face] could not use the picture', e); return { problem: 'unreadable', kept: false }; }
  finally { src.close(); }
}

/** Back to his own face: the box comes off and the kept copy is deleted. */
export async function removeHollowFace(): Promise<void> {
  const old = picture; picture = null; if (mats) mats.photo.map = blank; old?.dispose(); record = null; changed(); await clearFace();
}
export const hollowFaceProblem = (p: FaceProblem): string => FACE_PROBLEM[p];
