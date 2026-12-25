/**
 * The faces of the paper evidence, drawn at run time into canvases: real paper photographed (ambientCG Paper003 creased white, Paper006 aged
 * beige; CC0) under handwriting and print in real typefaces (Caveat for her hand, Great Vibes for his card, Old Standard TT for the newspaper;
 * OFL), so the words can change with the story without new art. Handwriting is set line by line with a little drift in slope, size and
 * baseline and uneven ink, as a hand writes; print is set in justified columns with a masthead, as a 1990s local paper.
 * Sizes are real: a letter is US Letter (8.5 x 11 in), the card 4 x 6 in, a photo print 4 x 6 in (with the white border prints had),
 * the clipping a single column about 5 cm wide.
 */
import { CanvasTexture, LinearFilter, SRGBColorSpace, Texture, TextureLoader, type Texture as T } from 'three';
import { mulberry32 } from '../core/Rng';
import { HER } from './evidence';

const BASE = import.meta.env.BASE_URL;
export interface Sheet { map: T; back: T; /** metres */ w: number; h: number; alpha?: T }

const FONTS: Array<[string, string, string]> = [['NE Hand', 'caveat-latin-400-normal', '400'], ['NE Script', 'great-vibes-latin-400-normal', '400'], ['NE News', 'old-standard-tt-latin-400-normal', '400'], ['NE News', 'old-standard-tt-latin-700-normal', '700'], ['NE Type', 'special-elite-latin-400-normal', '400']];
let fontsReady: Promise<void> | null = null;
export function loadFonts(): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return Promise.resolve();
  return (fontsReady ??= Promise.all(FONTS.map(async ([family, file, weight]) => { const f = new FontFace(family, `url(${BASE}assets/fonts/${file}.woff2)`, { weight }); await f.load(); document.fonts.add(f); })).then(() => undefined).catch((e) => { console.warn('evidence fonts unavailable', e); }));
}
const images = new Map<string, Promise<HTMLImageElement>>();
const image = (name: string): Promise<HTMLImageElement> => {
  let p = images.get(name); if (!p) { p = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = `${BASE}assets/textures/story/${name}`; }); images.set(name, p); } return p;
};
const loader = new TextureLoader();
export const storyTexture = (name: string): Promise<Texture> => loader.loadAsync(`${BASE}assets/textures/story/${name}`).then((t) => { t.colorSpace = SRGBColorSpace; return t; });

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; }
function tex(c: HTMLCanvasElement): CanvasTexture { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; t.minFilter = LinearFilter; return t; }
async function paperBg(g: CanvasRenderingContext2D, w: number, h: number, which: 'paper003' | 'paper006', tint: string | null, seed: number): Promise<void> {
  const img = await image(`${which}_color.jpg`), r = mulberry32(seed), ox = r() * img.width * 0.5, oy = r() * img.height * 0.5;
  for (let y = -oy; y < h; y += img.height) for (let x = -ox; x < w; x += img.width) g.drawImage(img, x, y);
  if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
  // age: a darker edge and a few foxing spots
  const e = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(70,50,20,0.22)'); g.fillStyle = e; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(120,80,30,${0.03 + r() * 0.06})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 10, 0, 7); g.fill(); }
}
/** Lines of handwriting: each with its own slope, size and start, letters inked unevenly. */
function hand(g: CanvasRenderingContext2D, lines: readonly string[], x: number, y: number, size: number, lead: number, ink: string, seed: number, family = 'NE Hand'): void {
  const r = mulberry32(seed);
  lines.forEach((line, i) => {
    const s = size * (0.96 + r() * 0.08); g.save(); g.translate(x + (r() - 0.5) * size * 0.3, y + i * lead + (r() - 0.5) * size * 0.08); g.rotate((r() - 0.5) * 0.022 - 0.006);
    g.font = `${s}px "${family}"`; g.fillStyle = ink; g.globalAlpha = 0.86 + r() * 0.12; g.fillText(line, 0, 0); g.globalAlpha = 0.25; g.fillText(line, 0.6, 0.4); g.restore();
  });
  g.globalAlpha = 1;
}
/** Justified print in a column. */
function column(g: CanvasRenderingContext2D, words: string, x: number, y: number, width: number, size: number, lead: number, weight = 400): number {
  g.font = `${weight} ${size}px "NE News"`; g.fillStyle = 'rgba(20,18,16,0.92)'; const ws = words.split(/\s+/); let line: string[] = [];
  const flush = (last: boolean): void => {
    if (!line.length) return; const total = line.reduce((s, w) => s + g.measureText(w).width, 0), gap = last || line.length === 1 ? g.measureText(' ').width : (width - total) / (line.length - 1);
    let cx = x; for (const w of line) { g.fillText(w, cx, y); cx += g.measureText(w).width + gap; } y += lead; line = [];
  };
  for (const w of ws) { const t = [...line, w].join(' '); if (g.measureText(t).width > width && line.length) flush(false); line.push(w); } flush(true); return y;
}

const PX = 1600;   // pixels per metre-ish scale for paper: a letter is 0.216 m wide -> ~1400 px
export async function letter(lines: readonly string[]): Promise<Sheet> {
  await loadFonts(); const W = 1400, H = Math.round(W * 11 / 8.5); const [c, g] = canvas(W, H); await paperBg(g, W, H, 'paper003', '#f3efe4', 11);
  // the fold lines of a letter folded in three
  for (const f of [H / 3, (2 * H) / 3]) { g.fillStyle = 'rgba(60,50,40,0.08)'; g.fillRect(0, f - 1, W, 2); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, f + 1, W, 2); }
  hand(g, lines, 120, 230, 64, 86, '#1d2440', 23);
  const [cb, gb] = canvas(W, H); await paperBg(gb, W, H, 'paper003', '#f3efe4', 12);
  return { map: tex(c), back: tex(cb), w: 0.216, h: 0.279 };
}
export async function card(face: readonly string[], back: readonly string[]): Promise<Sheet> {
  await loadFonts(); const W = 1200, H = 800; const [c, g] = canvas(W, H); await paperBg(g, W, H, 'paper003', '#efe6d2', 31);
  g.strokeStyle = 'rgba(90,60,40,0.5)'; g.lineWidth = 3; g.strokeRect(36, 36, W - 72, H - 72);
  hand(g, face, 110, 200, 92, 140, '#2a1712', 37, 'NE Script');
  const [cb, gb] = canvas(W, H); await paperBg(gb, W, H, 'paper003', '#efe6d2', 32); hand(gb, back, 120, 330, 80, 120, '#2a1712', 39, 'NE Script');
  return { map: tex(c), back: tex(cb), w: 0.152, h: 0.102 };
}
export async function clipping(face: readonly string[], back: readonly string[]): Promise<Sheet> {
  await loadFonts(); const W = 700, H = 1100; const [c, g] = canvas(W, H); await paperBg(g, W, H, 'paper006', '#e8dcc0', 41);
  g.font = '700 46px "NE News"'; g.fillStyle = '#141210'; g.textAlign = 'center'; g.fillText(face[0] ?? '', W / 2, 80); g.fillRect(40, 100, W - 80, 4); g.font = '400 20px "NE News"'; g.fillText(`Saturday, October 22, ${HER.year}`, W / 2, 130); g.fillRect(40, 145, W - 80, 1.5);
  g.font = '700 64px "NE News"'; g.fillText(face[1] ?? '', W / 2, 230); g.textAlign = 'left';
  // the photograph the paper printed with the story: her portrait in halftone grey
  const p = await image('portrait.jpg'); const ph = 300, pw = 225; g.filter = 'grayscale(1) contrast(1.1)'; g.drawImage(p, 40, 270, pw, ph); g.filter = 'none';
  for (let yy = 270; yy < 270 + ph; yy += 4) { g.fillStyle = 'rgba(232,220,192,0.18)'; g.fillRect(40, yy, pw, 1.5); }
  g.font = '400 18px "NE News"'; g.fillStyle = '#141210'; g.fillText(`${HER.first} ${HER.last}`, 40, 270 + ph + 24);
  let y = column(g, face.slice(2).join(' '), 285, 290, W - 325, 25, 31);
  y = Math.max(y, 270 + ph + 60); column(g, 'Anyone with information is asked to call the Ferris County Sheriff\u2019s Office. The family has asked for privacy while the search continues along Route 9 and the lake.', 40, y + 10, W - 80, 25, 31);
  // cut out with scissors: a slightly wavy, skewed outline
  const alpha = cutOut(W, H, 47);
  const [cb, gb] = canvas(W, H); await paperBg(gb, W, H, 'paper006', '#e8dcc0', 42); gb.font = '700 34px "NE News"'; gb.fillStyle = '#141210'; gb.fillText(back[0] ?? '', 40, 90);
  column(gb, back.slice(1).join(' ') + ' disappearance of a nurse from Ashgrove General in the spring. Police have not said whether the cases are connected. Classifieds continue on page 14. Used Ford pick-up, good runner, $900 or best offer.', 40, 150, W - 80, 25, 31);
  return { map: tex(c), back: tex(cb), w: 0.055, h: 0.086, alpha };
}
function cutOut(W: number, H: number, seed: number): CanvasTexture {
  const [c, g] = canvas(W, H), r = mulberry32(seed); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.beginPath();
  const m = 14, j = (): number => (r() - 0.5) * 8; g.moveTo(m + j(), m + j()); for (let x = m; x <= W - m; x += 40) g.lineTo(x, m + j()); for (let y = m; y <= H - m; y += 40) g.lineTo(W - m + j(), y); for (let x = W - m; x >= m; x -= 40) g.lineTo(x, H - m + j()); for (let y = H - m; y >= m; y -= 40) g.lineTo(m + j(), y);
  g.fill(); const t = new CanvasTexture(c); t.minFilter = LinearFilter; return t;
}
/** A 4 x 6 in print with a white border; `tear` (0..1) tears it from the right edge at that fraction, along a ragged line. */
export async function photo(img: string, back: readonly string[], tear = 0): Promise<Sheet> {
  await loadFonts(); const W = 1200, H = 800, b = 40; const [c, g] = canvas(W, H); g.fillStyle = '#f2efe8'; g.fillRect(0, 0, W, H);
  const p = await image(img); g.drawImage(p, b, b, W - 2 * b, H - 2 * b);
  const gloss = g.createLinearGradient(0, 0, W, H); gloss.addColorStop(0, 'rgba(255,255,255,0.05)'); gloss.addColorStop(1, 'rgba(0,0,0,0.06)'); g.fillStyle = gloss; g.fillRect(0, 0, W, H);
  const [cb, gb] = canvas(W, H); gb.fillStyle = '#ece8df'; gb.fillRect(0, 0, W, H); gb.font = '18px "NE Type"'; gb.fillStyle = 'rgba(120,120,130,0.35)';
  for (let y = 40; y < H; y += 70) for (let x = (y / 70) % 2 ? 0 : 120; x < W; x += 260) gb.fillText('PHOTOGRAPHIC PAPER', x, y);
  hand(gb, back, W - 700, 330, 74, 96, '#2b2f55', 53);           // the back is seen turned over: writing sits where the kept half is
  let alpha: CanvasTexture | undefined, w = 0.152;
  if (tear > 0) {
    const [ca, ga] = canvas(W, H), r = mulberry32(61), x0 = W * (1 - tear); ga.fillStyle = '#fff'; ga.beginPath(); ga.moveTo(0, 0); ga.lineTo(x0, 0);
    for (let y = 0; y <= H; y += 14) ga.lineTo(x0 + (r() - 0.5) * 36 + Math.sin(y * 0.02) * 20, y); ga.lineTo(0, H); ga.fill();
    // the torn edge shows the paper's white core
    const [ce, gc] = canvas(W, H); gc.drawImage(c, 0, 0); gc.strokeStyle = 'rgba(245,242,236,0.95)'; gc.lineWidth = 7; gc.beginPath(); const r2 = mulberry32(61); for (let y = 0; y <= H; y += 14) { const x = x0 + (r2() - 0.5) * 36 + Math.sin(y * 0.02) * 20; if (y === 0) gc.moveTo(x, y); else gc.lineTo(x, y); } gc.stroke(); g.drawImage(ce, 0, 0);
    alpha = new CanvasTexture(ca); alpha.minFilter = LinearFilter; w = 0.152;
  }
  return { map: tex(c), back: tex(cb), w, h: 0.102, alpha };
}
/** A wall calendar: October of the year, Friday the 14th ringed in red with her note. */
export async function calendar(): Promise<Sheet> {
  await loadFonts(); const W = 1000, H = 1500; const [c, g] = canvas(W, H); await paperBg(g, W, H, 'paper006', '#f1ead8', 71);
  // the month's picture: an autumn lake, printed in the muted colours of a free calendar from the bank
  { const r = mulberry32(77), sky = g.createLinearGradient(0, 0, 0, 330); sky.addColorStop(0, '#9fb1bd'); sky.addColorStop(1, '#e6d9bf'); g.fillStyle = sky; g.fillRect(0, 0, W, 640);
    for (let i = 0; i < 260; i++) { const x = r() * W, y = 300 + r() * 60, h = 40 + r() * 90; g.fillStyle = ['#8a4b22', '#b5702c', '#5d4a22', '#a2381e', '#6b5a2a'][Math.floor(r() * 5)]!; g.beginPath(); g.ellipse(x, y - h / 2, 18 + r() * 26, h / 2, 0, 0, 7); g.fill(); }
    const w = g.createLinearGradient(0, 360, 0, 640); w.addColorStop(0, '#7d8a8c'); w.addColorStop(1, '#3f4b50'); g.fillStyle = w; g.fillRect(0, 360, W, 280);
    for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(230,190,120,${0.05 + r() * 0.1})`; g.fillRect(r() * W, 370 + r() * 260, 20 + r() * 80, 2); }
    g.filter = 'blur(1px) saturate(0.75)'; g.drawImage(c, 0, 0, W, 640, 0, 0, W, 640); g.filter = 'none'; }
  g.fillStyle = '#7a2a1a'; g.fillRect(0, 640, W, 110); g.font = '700 78px "NE News"'; g.fillStyle = '#f4ecdc'; g.textAlign = 'center'; g.fillText(`OCTOBER ${HER.year}`, W / 2, 725);
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], cw = (W - 60) / 7, top = 790, rh = 112; g.font = '400 26px "NE News"'; g.fillStyle = '#3a2a20';
  days.forEach((d, i) => g.fillText(d, 30 + cw * i + cw / 2, top));
  const first = new Date(HER.year, 9, 1).getDay(); g.textAlign = 'left'; g.strokeStyle = 'rgba(60,40,30,0.35)'; g.lineWidth = 1.5;
  for (let d = 1; d <= 31; d++) { const k = first + d - 1, col = k % 7, row = Math.floor(k / 7), x = 30 + col * cw, y = top + 20 + row * rh; g.strokeRect(x, y, cw, rh); g.font = '700 34px "NE News"'; g.fillStyle = '#2a1e18'; g.fillText(String(d), x + 10, y + 40);
    if (d === 14) { g.strokeStyle = '#b01818'; g.lineWidth = 6; g.beginPath(); g.ellipse(x + cw / 2, y + rh / 2, cw * 0.48, rh * 0.42, -0.08, 0.3, Math.PI * 2 + 0.6); g.stroke(); g.strokeStyle = 'rgba(60,40,30,0.35)'; g.lineWidth = 1.5; hand(g, [`${HER.place} 8`], x + 8, y + 88, 30, 30, '#8d1414', 73); }
    if (d === 3 || d === 7) hand(g, [d === 3 ? 'dentist' : 'Ellie b-day'], x + 8, y + 88, 26, 26, '#1d2440', 75 + d); }
  const [cb, gb] = canvas(W, H); await paperBg(gb, W, H, 'paper006', '#f1ead8', 72);
  return { map: tex(c), back: tex(cb), w: 0.28, h: 0.42 };
}
/** An open diary: two pages side by side. */
export async function diaryPages(lines: readonly string[]): Promise<Sheet> {
  await loadFonts(); const W = 1600, H = 1100; const [c, g] = canvas(W, H); await paperBg(g, W, H, 'paper003', '#efe6cf', 81);
  g.fillStyle = 'rgba(90,110,160,0.22)'; for (let y = 160; y < H - 40; y += 62) { g.fillRect(60, y, W / 2 - 110, 2); g.fillRect(W / 2 + 50, y, W / 2 - 110, 2); }
  const gut = g.createLinearGradient(W / 2 - 70, 0, W / 2 + 70, 0); gut.addColorStop(0, 'rgba(0,0,0,0)'); gut.addColorStop(0.5, 'rgba(40,30,20,0.35)'); gut.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gut; g.fillRect(W / 2 - 70, 0, 140, H);
  const half = Math.ceil(lines.length / 2); hand(g, lines.slice(0, half), 70, 150, 54, 62, '#1d2440', 83); hand(g, lines.slice(half), W / 2 + 60, 150, 54, 62, '#1d2440', 85);
  const [cb, gb] = canvas(W, H); gb.fillStyle = '#3b1f17'; gb.fillRect(0, 0, W, H);
  return { map: tex(c), back: tex(cb), w: 0.30, h: 0.205 };
}
export { PX };

/**
 * An instant photograph (integral film of the period: 88 x 107 mm overall, a 79 x 79 mm picture, white borders 4.5 mm at the sides, 6 mm at
 * the top and 22 mm at the bottom, where people wrote on it). `img` is the picture; `strip` is written on the bottom border in his hand (the
 * card's). The back is the film pack's black backing with the faint batch print.
 */
export async function polaroid(img: string, strip: readonly string[]): Promise<Sheet> {
  await loadFonts(); const S = 12, W = 88 * S, H = 107 * S; const [c, g] = canvas(W, H);
  g.fillStyle = '#efece3'; g.fillRect(0, 0, W, H);
  const r = mulberry32(91); for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '120,110,90'},${r() * 0.05})`; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }   // the plastic frame's texture and dirt
  const p = await image(img), x0 = 4.5 * S, y0 = 6 * S, side = 79 * S; g.drawImage(p, x0, y0, side, side);
  g.strokeStyle = 'rgba(40,35,30,0.35)'; g.lineWidth = 2; g.strokeRect(x0, y0, side, side);                                   // the edge of the picture under the frame
  const dirt = g.createRadialGradient(W * 0.7, H * 0.85, 10, W * 0.7, H * 0.85, W * 0.7); dirt.addColorStop(0, 'rgba(90,80,60,0.10)'); dirt.addColorStop(1, 'rgba(90,80,60,0)'); g.fillStyle = dirt; g.fillRect(0, 0, W, H);   // a wet stain from the pavement
  hand(g, strip, 14 * S, 98 * S, 9 * S, 9 * S, '#1c1d2e', 97, 'NE Hand');
  const [cb, gb] = canvas(W, H); gb.fillStyle = '#141312'; gb.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { gb.fillStyle = `rgba(255,255,255,${r() * 0.035})`; gb.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  gb.font = `${3 * S}px "NE Type"`; gb.fillStyle = 'rgba(200,200,200,0.22)'; gb.fillText('INSTANT FILM   0294 4L', 10 * S, 100 * S);
  return { map: tex(c), back: tex(cb), w: 0.088, h: 0.107 };
}

/** The phone's faces as textures: its keypad (printed keys), its cracked display, and the label on the battery (the back). */
export async function phoneFaces(back: readonly string[]): Promise<{ keys: CanvasTexture; screen: CanvasTexture; label: CanvasTexture }> {
  await loadFonts(); const r = mulberry32(131);
  const [ck, gk] = canvas(512, 768); gk.fillStyle = '#26282a'; gk.fillRect(0, 0, 512, 768);
  const labels = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'], sub = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PRS', 'TUV', 'WXY', '', 'OPER', ''];
  labels.forEach((t, i) => { const cx = 96 + (i % 3) * 160, cy = 260 + Math.floor(i / 3) * 128; gk.fillStyle = '#4a4d50'; gk.beginPath(); gk.ellipse(cx, cy, 58, 40, 0, 0, 7); gk.fill(); gk.fillStyle = '#e8e6df'; gk.font = '700 46px Arial, sans-serif'; gk.textAlign = 'center'; gk.fillText(t, cx, cy + 10); gk.font = '400 18px Arial, sans-serif'; gk.fillStyle = '#c8c2b0'; gk.fillText(sub[i]!, cx, cy + 32); });
  [['SND', '#3d8a4a'], ['CLR', '#d4d0c4'], ['END', '#b03a32']].forEach(([t, col], i) => { const cx = 96 + i * 160, cy = 120; gk.fillStyle = '#4a4d50'; gk.beginPath(); gk.ellipse(cx, cy, 58, 36, 0, 0, 7); gk.fill(); gk.fillStyle = col!; gk.font = '700 30px Arial, sans-serif'; gk.textAlign = 'center'; gk.fillText(t!, cx, cy + 10); });
  for (let i = 0; i < 2500; i++) { gk.fillStyle = `rgba(255,255,255,${r() * 0.04})`; gk.fillRect(r() * 512, r() * 768, 1, 1); }      // wear on the plastic
  // the display, still lit (the period's yellow-green LED backlight behind dark segments): what it was dialling when it fell
  const [cs, gs] = canvas(512, 256); const bl = gs.createRadialGradient(256, 128, 20, 256, 128, 300); bl.addColorStop(0, '#a9c46a'); bl.addColorStop(1, '#6f8a3c'); gs.fillStyle = bl; gs.fillRect(0, 0, 512, 256);
  gs.font = '400 96px "NE Type"'; gs.fillStyle = 'rgba(22,32,14,0.92)'; gs.fillText('9 1', 250, 175); gs.fillRect(400, 160, 40, 10);
  gs.strokeStyle = 'rgba(25,30,20,0.7)'; gs.lineWidth = 3;                                                                          // the crack: from one impact point, branching
  const ox = 140, oy = 90; for (let k = 0; k < 9; k++) { let x = ox, y = oy, a = r() * Math.PI * 2; gs.beginPath(); gs.moveTo(x, y); for (let j = 0; j < 7; j++) { a += (r() - 0.5) * 0.9; const l = 20 + r() * 50; x += Math.cos(a) * l; y += Math.sin(a) * l; gs.lineTo(x, y); } gs.stroke(); }
  const [cl, gl] = canvas(512, 256); gl.fillStyle = '#d9d4c3'; gl.fillRect(0, 0, 512, 256); gl.fillStyle = '#1b1b1b'; gl.fillRect(0, 0, 512, 10); gl.fillRect(0, 246, 512, 10);
  gl.font = '400 34px "NE Type"'; gl.fillStyle = '#1b1b1b'; back.forEach((t, i) => gl.fillText(t, 26, 92 + i * 64));                  // a label printed on a label maker, stuck on the battery
  for (let i = 0; i < 600; i++) { gl.fillStyle = `rgba(80,70,50,${r() * 0.06})`; gl.fillRect(r() * 512, r() * 256, 2 + r() * 6, 1 + r() * 2); }
  const t = (c: HTMLCanvasElement): CanvasTexture => tex(c); return { keys: t(ck), screen: t(cs), label: t(cl) };
}
