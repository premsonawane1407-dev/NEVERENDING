/**
 * Makes a clean render look like a colour print from the 1990s that has sat in a frame or a drawer for years (used by bake-photos.mjs):
 * a little soft (a consumer lens, slightly out of focus), colours faded warm (dyes fade unevenly: cyan goes first, so prints shift towards
 * yellow-red), blacks lifted and highlights rolled off (paper never reaches pure black or white), film grain, a gentle vignette.
 * References: Wilhelm & Brower, "The Permanence and Care of Color Photographs" (1993), on dark-fading of chromogenic prints toward yellow;
 * the look is checked against period snapshots by eye.
 */
import sharp from 'sharp';
import { mulberry32 } from './rng.mjs';

export async function agePrint(input, outPath, { seed = 1, quality = 86 } = {}) {
  const img = sharp(input).removeAlpha(), meta = await img.metadata(), W = meta.width, H = meta.height;
  const { data } = await img.clone().blur(0.9).raw().toBuffer({ resolveWithObject: true });
  const rnd = mulberry32(seed), out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, u = x / W - 0.5, v = y / H - 0.5, vig = 1 - 0.55 * Math.pow(Math.min(1, Math.hypot(u * 1.1, v) * 1.5), 2.2);
    let r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const l = 0.3 * r + 0.59 * g + 0.11 * b; r = l + (r - l) * 0.78; g = l + (g - l) * 0.78; b = l + (b - l) * 0.70;       // faded dyes
    r = r * 1.04 + 0.025; g = g * 0.99 + 0.02; b = b * 0.86 + 0.03;                                                           // cyan dye gone first: toward warm
    const n = (rnd() + rnd() + rnd() - 1.5) * 0.06;                                                                             // grain
    const tone = (c) => { c = c * vig + n; c = 0.06 + 0.86 * c; return Math.max(0, Math.min(1, c / (1 + 0.15 * c) * 1.15)); };  // lifted blacks, soft highlights
    out[i] = tone(r) * 255; out[i + 1] = tone(g) * 255; out[i + 2] = tone(b) * 255;
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality, mozjpeg: true }).toFile(outPath);
}

/**
 * Instant film of the 1990s (integral peel-free film), shot at night without flash from far off: soft (a plastic lens, slight shake), low
 * contrast with crushed-up blacks that never reach black, the shadows cool cyan-green and the lights warm (the dyes' known cast), strong
 * grain, a vignette, cropped square. References: Polaroid 600 film's characteristic look as described in the Polaroid Corporation's own
 * film data and in conservators' notes (Library of Congress, "Care, Handling, and Storage of Photographs"), checked by eye against period prints.
 */
export async function agePolaroid(input, outPath, { seed = 1, quality = 88 } = {}) {
  const meta = await sharp(input).metadata(), side = Math.min(meta.width, meta.height);
  const { data } = await sharp(input).removeAlpha().extract({ left: Math.floor((meta.width - side) / 2), top: Math.floor((meta.height - side) / 2), width: side, height: side }).resize(900, 900).blur(1.3).raw().toBuffer({ resolveWithObject: true });
  const W = 900, H = 900, rnd = mulberry32(seed), out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, u = x / W - 0.5, v = y / H - 0.5, vig = 1 - 0.6 * Math.pow(Math.min(1, Math.hypot(u, v) * 1.45), 2.0);
    let r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255; const l = 0.3 * r + 0.59 * g + 0.11 * b;
    r = l + (r - l) * 0.8; g = l + (g - l) * 0.8; b = l + (b - l) * 0.8;
    const sh = Math.max(0, 1 - l * 3);                                    // shadows lean cyan-green, the lights warm
    r = r * 1.08 - 0.01 * sh; g = g * 1.0 + 0.018 * sh; b = b * 0.9 + 0.03 * sh;
    const n = (rnd() + rnd() + rnd() - 1.5) * 0.09;
    const tone = (c) => { c = c * vig * 1.25 + n; c = 0.075 + 0.8 * c; return Math.max(0, Math.min(1, c)); };
    out[i] = tone(r) * 255; out[i + 1] = tone(g) * 255; out[i + 2] = tone(b) * 255;
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality, mozjpeg: true }).toFile(outPath);
}
