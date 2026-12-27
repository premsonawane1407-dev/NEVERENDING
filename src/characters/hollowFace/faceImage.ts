/**
 * A face picture for the Hollow, chosen by the player (docs/CHARACTER_REALISM/HOLLOW_FACE.md): the pure parts. Which files are taken, how a picture is cut
 * and sized, and where the cardboard box that carries it sits over his skull. No DOM, no WebGL: tested in node.
 *
 * The picture is not laid on his skin (the owner, 2026-12-27: that "doesn't look good"): he wears a cardboard box over his head and the picture is a print
 * taped to its front. His skull (tools/characters/hollow-mesh.mjs, bind pose) runs from the chin at 2.29 m to the crown at 2.66 m, 0.16 m wide and 0.19 m
 * deep, rolled 8 degrees and set 3 cm off the neck; the box is cut to fit over it with room to spare.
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

/** The box over his head (model space of hollow.glb, bind pose, metres): a tall carton, for a tall skull. */
export const BOX = {
  /** the middle of the box: over the middle of the skull (it follows the skull's 3 cm offset) */
  centre: [-0.016, 2.478, -0.017] as const,
  /** the skull's roll (degrees): the box sits square on the skull, so it is rolled with it */
  roll: 8,
  /** outside size: width, height, depth */
  size: [0.29, 0.43, 0.28] as const,
  /** how far round its edges are (a carton's folded edges, a little softened: it reads at a distance as a box, not a block) */
  edge: 0.014,
  /** the print on its front (3:4, as FACE_ASPECT) and the white border round the photo */
  print: [0.21, 0.28] as const, border: 0.011,
  /** where the neck goes in through the bottom (box space, metres from its middle) and the hole's radius */
  neck: [0.039, 0.004] as const, hole: 0.045,
} as const;

/** The skull's extremes in the bind pose (measured from hollow.glb): the box must clear all of them. */
export const SKULL = { min: [-0.088, 2.289, -0.112] as const, max: [0.069, 2.663, 0.077] as const } as const;

/** A point in model space into the box's own frame (its middle at 0, rolled with the skull): for checks and for placing things in it. */
export function toBox(x: number, y: number, z: number): [number, number, number] {
  const c = BOX.centre, r = (BOX.roll * Math.PI) / 180, dx = x - c[0], dy = y - c[1];
  // the box is turned by -roll about z (its up leans toward +x as the skull does): undo that
  return [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r), z - c[2]];
}

/** Is a point inside the box with at least `gap` metres to its walls (top, sides, front, back; the bottom is open round the neck)? */
export function insideBox(x: number, y: number, z: number, gap = 0.01): boolean {
  const [bx, by, bz] = toBox(x, y, z), [w, h, d] = BOX.size;
  return Math.abs(bx) < w / 2 - gap && by < h / 2 - gap && by > -h / 2 && Math.abs(bz) < d / 2 - gap;
}
