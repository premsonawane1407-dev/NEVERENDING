/**
 * The player's own picture on the Hollow's face (docs/CHARACTER_REALISM/HOLLOW_FACE.md). Presentation only.
 *
 * How it becomes his skin and not a sticker (the way engines lay a decal on a surface without replacing it: Unreal's decal response "Color" applies
 * only the colour channel, so the surface keeps its own normals and roughness; Source's DecalModulate darkens and lightens with what is under it):
 *   - only the base colour changes: his baked normal map (bone under skin, the faint recess) and his dry roughness stay, so the torch, the street lamps
 *     and the fog light it exactly as they light the rest of him;
 *   - the picture is drawn through his skin's own shading: where the bake is darker (folds, the recess, dust) it is darker too;
 *   - its brightness is brought most of the way to his ash-grey (faceGain), a little of its colour is taken out, and it fades out at the edge of an oval;
 *   - it is wrapped round the front of the skull (faceImage.faceCoord), computed once per vertex from the bind pose, so it moves with his head like skin.
 * One picture for every Hollow in the game: the uniforms are shared, so choosing a picture in the studio changes him everywhere at once, with no recompile.
 * The picture never leaves the browser (faceStore.ts).
 */
import { DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, Texture, Vector3, type BufferAttribute, type Material, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import { checkFaceFile, cropRect, FACE_MIN_SIDE, FACE_PROBLEM, faceCoord, faceGain, faceLuminance, fitSize, toLinear, type FaceProblem } from './faceImage';
import { clearFace, loadFace, saveFace, type FaceRecord } from './faceStore';

const blank = new DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1, RGBAFormat); blank.needsUpdate = true;
/** shared by every Hollow material */
const U = {
  uHollowFaceOn: { value: 0 }, uHollowFaceMap: { value: blank as Texture }, uHollowFaceGain: { value: 1 }, uHollowFaceRef: { value: 0.2 },
  /** how much of the picture shows at its middle (1 = all of it), and how much of its colour is kept */ uHollowFaceStrength: { value: 0.94 }, uHollowFaceColour: { value: 0.8 },
};
let pictureMean = 0, skinRef = 0.2, record: FaceRecord | null = null, loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const changed = (): void => { for (const f of listeners) f(); };

/** Is a picture on him now? */
export const hasHollowFace = (): boolean => U.uHollowFaceOn.value > 0.5;
/** Called whenever the picture is put on or taken off (the studio redraws its buttons). */
export function onHollowFaceChange(f: () => void): () => void { listeners.add(f); return () => listeners.delete(f); }
/** The values the shader is using (for checks). */
export const hollowFaceState = (): { on: boolean; gain: number; ref: number; mean: number; size: [number, number] | null } => ({ on: hasHollowFace(), gain: U.uHollowFaceGain.value, ref: U.uHollowFaceRef.value, mean: pictureMean, size: record ? [record.w, record.h] : null });

function setPicture(bitmap: ImageBitmap | HTMLCanvasElement | OffscreenCanvas, mean: number): void {
  const t = new Texture(bitmap as unknown as HTMLImageElement); t.colorSpace = SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  const old = U.uHollowFaceMap.value; U.uHollowFaceMap.value = t; if (old !== blank) old.dispose();
  pictureMean = mean; U.uHollowFaceGain.value = faceGain(mean, skinRef); U.uHollowFaceOn.value = 1; changed();
}

/** The picture kept from an earlier visit, put on him once (every Hollow material asks; the first ask reads it). */
export function loadHollowFace(): Promise<void> {
  return (loading ??= (async () => {
    const r = await loadFace(); if (!r || hasHollowFace()) return;
    try { const bmp = await createImageBitmap(r.blob); record = r; setPicture(bmp, r.mean); } catch (e) { console.warn('[hollow face] the kept picture could not be read; it is removed', e); await clearFace(); }
  })());
}

function canvas(w: number, h: number): { c: HTMLCanvasElement | OffscreenCanvas; g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null; if (!g) throw new Error('no 2d canvas');
  return { c, g };
}
async function toBlob(c: HTMLCanvasElement | OffscreenCanvas, alpha: boolean): Promise<Blob> {
  const as = async (type: string, q?: number): Promise<Blob | null> => ('convertToBlob' in c ? c.convertToBlob({ type, quality: q }) : new Promise<Blob | null>((r) => (c as HTMLCanvasElement).toBlob(r, type, q)));
  const webp = await as('image/webp', 0.92); if (webp && webp.type === 'image/webp') return webp;   // (Safari cannot write WebP: it hands back a PNG)
  const b = alpha ? await as('image/png') : await as('image/jpeg', 0.92); if (!b) throw new Error('could not encode'); return b;
}

/**
 * Put a picture from the player's device on him. The file is checked, decoded (turned the right way up by its EXIF orientation), cut to 3:4 from the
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
    const out = canvas(size.w, size.h); out.g.imageSmoothingQuality = 'high'; out.g.drawImage(from, fx, fy, fw, fh, 0, 0, size.w, size.h);
    const probe = canvas(32, 32); probe.g.drawImage(out.c as CanvasImageSource, 0, 0, 32, 32);
    const px = probe.g.getImageData(0, 0, 32, 32).data, lum = faceLuminance(px, 32, 32);
    let alpha = false; for (let i = 3; i < px.length; i += 4) if (px[i]! < 250) { alpha = true; break; }
    const blob = await toBlob(out.c, alpha), bmp = await createImageBitmap(blob);
    record = { v: 1, blob, mean: lum.mean, w: size.w, h: size.h, at: Date.now() };
    setPicture(bmp, lum.mean);
    return { problem: null, kept: await saveFace(record) };
  } catch (e) { console.warn('[hollow face] could not use the picture', e); return { problem: 'unreadable', kept: false }; }
  finally { src.close(); }
}

/** Back to his own face; the kept copy is deleted. */
export async function removeHollowFace(): Promise<void> {
  const old = U.uHollowFaceMap.value; U.uHollowFaceMap.value = blank; if (old !== blank) old.dispose();
  U.uHollowFaceOn.value = 0; record = null; pictureMean = 0; changed(); await clearFace();
}
export const hollowFaceProblem = (p: FaceProblem): string => FACE_PROBLEM[p];

/** The mean linear luminance of his baked skin where the picture lies (sampled from the base colour map at the face's vertices); null if it cannot be read. */
function skinUnderFace(mat: MeshStandardMaterial, uv: BufferAttribute | undefined, face: Float32Array): number | null {
  const img = mat.map?.image as CanvasImageSource & { width?: number; height?: number } | undefined; if (!img || !uv || typeof document === 'undefined') return null;
  try {
    const S = 256, { g } = canvas(S, S); g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data, flip = mat.map!.flipY;
    let s = 0, n = 0;
    for (let i = 0; i < uv.count; i++) {
      if (face[i * 3 + 2]! < 0.9 || face[i * 3]! < 0.15 || face[i * 3]! > 0.85 || face[i * 3 + 1]! < 0.15 || face[i * 3 + 1]! > 0.85) continue;
      const x = Math.min(S - 1, Math.max(0, Math.floor(uv.getX(i) * S))), yy = flip ? 1 - uv.getY(i) : uv.getY(i), y = Math.min(S - 1, Math.max(0, Math.floor(yy * S))), k = (y * S + x) * 4;
      s += 0.2126 * toLinear(d[k]!) + 0.7152 * toLinear(d[k + 1]!) + 0.0722 * toLinear(d[k + 2]!); n++;
    }
    return n > 20 ? s / n : null;
  } catch { return null; }
}

/**
 * Give one Hollow (all his LODs, his one material) the face picture: a per-vertex place on the picture from the bind pose, and the shader patch.
 * Called by CharacterModel for his material while the bones are still in the bind pose; chained after the street and character-look patches.
 */
export function applyHollowFace(material: MeshStandardMaterial, meshes: SkinnedMesh[], root: { updateMatrixWorld(force?: boolean): void }): void {
  const mat = material as Material & { userData: Record<string, unknown> };
  if (mat.userData['hollowFace']) return; mat.userData['hollowFace'] = true;
  root.updateMatrixWorld(true);
  const v = new Vector3(), at: [number, number, number] = [0, 0, 0];
  for (const m of meshes) {
    const g = m.geometry, pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'); if (!pos || !si || !sw || !m.skeleton) continue;
    const heads = new Set(m.skeleton.bones.flatMap((b, i) => (/^(Head|HeadTop)(_end)?$/.test(b.name) ? [i] : [])));
    m.skeleton.bones.forEach((b) => b.updateMatrixWorld(true));
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      let w = 0; for (let k = 0; k < 4; k++) if (heads.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      if (w < 0.05) { out[i * 3] = -1; out[i * 3 + 1] = -1; continue; }
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);   // the skinned bind pose, in the character's own space (the model is not placed yet)
      faceCoord(v.x, v.y, v.z, w, at); out.set(at, i * 3);
    }
    g.setAttribute('hollowFace', new Float32BufferAttribute(out, 3));
    if (m === meshes[0]) { const ref = skinUnderFace(material, g.getAttribute('uv') as BufferAttribute | undefined, out); if (ref) { skinRef = ref; U.uHollowFaceRef.value = ref; if (pictureMean > 0) U.uHollowFaceGain.value = faceGain(pictureMean, ref); } }
  }
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.vertexShader = `attribute vec3 hollowFace;\nvarying vec3 vHollowFace;\n${shader.vertexShader.replace('void main() {', 'void main() {\n\tvHollowFace = hollowFace;')}`;
    const f = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <emissivemap_fragment>', `${BLEND}\n#include <emissivemap_fragment>`);
    if (!f.includes('vHollowFace.xy')) throw new Error('HollowFace: three changed the standard material chunks, update the patch');
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `${key()}-hollowFace`; material.needsUpdate = true;
  void loadHollowFace();
}

const PARS = /* glsl */ `
uniform float uHollowFaceOn, uHollowFaceGain, uHollowFaceRef, uHollowFaceStrength, uHollowFaceColour; uniform sampler2D uHollowFaceMap; varying vec3 vHollowFace;`;
// after the base colour, the skin classification, the sweat and the maps (so before the lights): only diffuseColor changes
const BLEND = /* glsl */ `
if ( uHollowFaceOn > 0.5 ) {
  vec2 fuv = vHollowFace.xy;
  vec4 pic = texture2D( uHollowFaceMap, vec2( fuv.x, 1.0 - fuv.y ) );                 // (the picture's first row is its top: v = 1 is the brow)
  float r = length( ( fuv - 0.5 ) * 2.0 );
  float a = smoothstep( 0.55, 0.95, vHollowFace.z ) * ( 1.0 - smoothstep( 0.78, 1.0, r ) ) * pic.a * uHollowFaceStrength;
  if ( a > 0.0 ) {
    float skinL = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
    float shade = clamp( skinL / max( uHollowFaceRef, 1e-3 ), 0.45, 1.35 );            // his folds, recess and dust darken it as they darken him
    vec3 c = pic.rgb * uHollowFaceGain; float cl = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = mix( vec3( cl ), c, uHollowFaceColour ) * shade;
    diffuseColor.rgb = mix( diffuseColor.rgb, c, a );
  }
}`;
