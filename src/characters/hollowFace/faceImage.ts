/**
 * A face picture for the Hollow, chosen by the player (docs/CHARACTER_REALISM/HOLLOW_FACE.md): the pure parts. Which files are taken, how a picture is cut
 * and sized, where on his skull it lies, and how bright it is drawn so that it reads as his skin and not as a sticker. No DOM, no WebGL: tested in node.
 *
 * Where it lies: his skull is a tall faceless shell (tools/characters/hollow-mesh.mjs: 2.29 to 2.66 m in the bind pose, the front at z ~0.077, the whole
 * skull rolled 8 degrees and set 3 cm off the neck). The picture is wrapped round the front of it the way face photo templates are (a cylinder about the
 * skull's own upright axis, flat from chin to brow), so it does not smear at the sides as a flat projection would.
 */

/** The picture's shape: portrait 3:4, as a head-and-shoulders photo is (WWE 2K's face photos are square, and it says to fit them by the brows and mouth). */
export const FACE_ASPECT = 3 / 4;
/** Stored at most this size (pixels): his face is ~0.17 x 0.24 m, so 768 x 1024 is ~4 texels to a millimetre, more than the screen ever shows. */
export const FACE_MAX = { w: 768, h: 1024 } as const;
/** Smaller than this on its short side it would show as a blur on him. */
export const FACE_MIN_SIDE = 64;
/** Bigger files are refused before they are read (a phone photo is 2 to 12 MB; this leaves room for big PNGs). */
export const FACE_MAX_BYTES = 40 * 1024 * 1024;
/** What the browser can decode everywhere (GIFs give their first frame). HEIC (iPhone) is not on the list: most browsers cannot decode it. */
export const FACE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'] as const;

export type FaceProblem = 'type' | 'big' | 'empty' | 'unreadable' | 'small';
/** What the studio says for each refusal. */
export const FACE_PROBLEM: Record<FaceProblem, string> = {
  type: 'That file is not a picture this browser can open. Use a JPEG, PNG or WebP.',
  big: 'That file is too big (over 40 MB).',
  empty: 'That file is empty.',
  unreadable: 'That picture could not be read. Try saving it again as a JPEG or PNG.',
  small: `That picture is too small. Use one at least ${64} pixels across.`,
};

/** Can this file be tried? (Its bytes are only decoded after this.) An empty type is let through: some systems leave it blank, decoding decides. */
export function checkFaceFile(f: { type: string; size: number; name?: string }): FaceProblem | null {
  if (f.size <= 0) return 'empty';
  if (f.size > FACE_MAX_BYTES) return 'big';
  const t = f.type.toLowerCase();
  if (t && !(FACE_TYPES as readonly string[]).includes(t)) return 'type';
  if (!t && f.name && /\.(heic|heif|tiff?|svg|pdf|psd|raw|cr2|nef)$/i.test(f.name)) return 'type';
  return null;
}

/** The middle of the picture at `aspect` (w / h): the part that is kept. */
export function cropRect(w: number, h: number, aspect = FACE_ASPECT): { x: number; y: number; w: number; h: number } {
  if (w / h > aspect) { const cw = Math.round(h * aspect); return { x: Math.round((w - cw) / 2), y: 0, w: cw, h }; }
  const ch = Math.round(w / aspect); return { x: 0, y: Math.round((h - ch) / 2), w, h: ch };
}

/** The stored size: the crop, scaled down (never up) to fit FACE_MAX. */
export function fitSize(w: number, h: number, max: { w: number; h: number } = FACE_MAX): { w: number; h: number } {
  const k = Math.min(1, max.w / w, max.h / h); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** sRGB byte to linear light */
export const toLinear = (b: number): number => { const c = b / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/**
 * How bright the picture is where it will show (inside the oval), as linear luminance weighted by its alpha; `rgba` is a small copy of it (w x h, 4 bytes a pixel).
 * Returns the mean luminance and how much of the oval is covered at all (a cut-out face on a clear background covers less).
 */
export function faceLuminance(rgba: ArrayLike<number>, w: number, h: number): { mean: number; cover: number } {
  let sum = 0, wsum = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ex = ((x + 0.5) / w - 0.5) * 2, ey = ((y + 0.5) / h - 0.5) * 2; if (ex * ex + ey * ey > 1) continue; n++;
    const i = (y * w + x) * 4, a = rgba[i + 3]! / 255; if (a <= 0) continue;
    sum += a * (0.2126 * toLinear(rgba[i]!) + 0.7152 * toLinear(rgba[i + 1]!) + 0.0722 * toLinear(rgba[i + 2]!)); wsum += a;
  }
  return { mean: wsum > 0 ? sum / wsum : 0, cover: n ? wsum / n : 0 };
}

/**
 * The gain on the picture so that its brightness comes most of the way to his skin's (`skin`, linear): a bright selfie on him would glow in the dark street
 * and a dark one would vanish. Most of the way, not all: a pale face should still read paler than a dark one.
 */
export function faceGain(pictureMean: number, skin: number): number {
  if (!(pictureMean > 1e-4) || !(skin > 0)) return 1;
  return Math.min(2.5, Math.max(0.3, (skin / pictureMean) ** 0.8));
}

/** The frame on his skull the picture is wrapped round (model space of hollow.glb, bind pose, metres). */
export const FACE_FRAME = {
  /** a point on the skull's upright axis, at the height of the middle of the picture (it is 3 cm left of the body's centre line, like the skull) */
  centre: [-0.016, 2.445, -0.012] as const,
  /** the skull's roll (degrees, built 8 degrees over: tools/characters/hollow-mesh.mjs skullTurn) */
  roll: 8,
  /** how far round the skull the picture reaches, side to side (degrees), and how tall it is (metres: chin to brow, below the crown's turn) */
  span: 118, height: 0.245,
} as const;

const ROLL = (FACE_FRAME.roll * Math.PI) / 180, R = [Math.cos(ROLL), -Math.sin(ROLL)] as const, U = [Math.sin(ROLL), Math.cos(ROLL)] as const, SPAN = (FACE_FRAME.span * Math.PI) / 180;

/**
 * Where a point of his skin (bind pose) is on the picture: u (0 left .. 1 right as you look at him), v (0 chin .. 1 brow) and how much of the head it is
 * (`head`: the head bone's skin weight, faded to nothing round the back so no triangle at the back of the skull can pick up the picture).
 */
export function faceCoord(x: number, y: number, z: number, head: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const c = FACE_FRAME.centre, dx = x - c[0], dy = y - c[1], dz = z - c[2];
  const side = dx * R[0] + dy * R[1], up = dx * U[0] + dy * U[1];
  const a = Math.atan2(side, dz), front = Math.max(0, Math.min(1, (Math.cos(a) - Math.cos(SPAN * 0.62)) / (Math.cos(SPAN * 0.5) - Math.cos(SPAN * 0.62))));
  out[0] = Math.max(-0.5, Math.min(1.5, a / SPAN + 0.5)); out[1] = up / FACE_FRAME.height + 0.5; out[2] = Math.max(0, Math.min(1, head)) * front;
  return out;
}

/** The oval the picture is seen through (the shader does the same per pixel): 1 inside, fading to 0 over the last `feather` of the way to the edge. */
export function faceOval(u: number, v: number, feather = 0.22): number {
  const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2); const t = Math.max(0, Math.min(1, (r - (1 - feather)) / feather)); return 1 - t * t * (3 - 2 * t);
}
