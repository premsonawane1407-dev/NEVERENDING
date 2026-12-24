/**
 * The damaged photograph in the mailbox, drawn: a small colour print of this street at night with a lamp and, far off under it, a lone figure; yellowed, faded, creased, water-stained, one
 * corner torn away, a date stamp half lost in the stain, and a line of pencil on the border that cannot be read. Seeded: the same print every time. Canvas only (no files), shared by every photo.
 * The part of the print that hangs out of the mailbox is its lower 10 cm of 12: the street below the lamp and the border with the pencil line.
 */
import { CanvasTexture, SRGBColorSpace } from 'three';
import { mulberry32 } from '../audio/rng';

const W = 256, H = 324;
/** The outline of the print: a rectangle with a corner torn off at the bottom right and a nick out of the left edge. In canvas pixels. */
export function printOutline(seed = 11): Array<[number, number]> {
  const r = mulberry32(seed), j = (a: number): number => (r() - 0.5) * a;
  return [[0, 0], [W, 0], [W, H * 0.7], [W - 12 + j(5), H * 0.745 + j(6)], [W - 38 + j(7), H * 0.8 + j(7)], [W - 30 + j(5), H * 0.88 + j(5)], [W - 74 + j(8), H * 0.935 + j(5)], [W - 104 + j(6), H + j(2)],
    [0, H], [0, H * 0.86], [5 + j(2), H * 0.85 + j(3)], [8 + j(2), H * 0.82], [0, H * 0.8]];
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!]; }
function cutOut(g: CanvasRenderingContext2D, seed: number): void {
  g.globalCompositeOperation = 'destination-in'; g.beginPath(); printOutline(seed).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = '#000'; g.fill(); g.globalCompositeOperation = 'source-over';
}

function front(seed: number): HTMLCanvasElement {
  const [c, g] = canvas(), r = mulberry32(seed);
  // paper, yellowed toward the edges
  const paper = g.createLinearGradient(0, 0, W, H); paper.addColorStop(0, '#ece4cf'); paper.addColorStop(1, '#d6c7a4'); g.fillStyle = paper; g.fillRect(0, 0, W, H);
  const PX = 16, PY = 16, PW = W - 32, PH = 264;   // the picture: 6 mm of border at the sides and top, 16 mm below
  // the picture: a night street, seen from the road: sky, roofs, two rows of lit and dark windows, the road coming toward us, a lamp with its pool of light, and a lone figure under it
  g.save(); g.beginPath(); g.rect(PX, PY, PW, PH); g.clip();
  const sky = g.createLinearGradient(0, PY, 0, PY + 120); sky.addColorStop(0, '#0f1626'); sky.addColorStop(1, '#2a2f44'); g.fillStyle = sky; g.fillRect(PX, PY, PW, 130);
  for (const [x0, x1, top, col] of [[PX, 96, 92, '#171a22'], [86, 150, 106, '#1d2029'], [150, PX + PW, 84, '#14171e']] as const) { g.fillStyle = col; g.fillRect(x0, top, x1 - x0, 80); g.beginPath(); g.moveTo(x0 - 6, top); g.lineTo((x0 + x1) / 2, top - 26); g.lineTo(x1 + 6, top); g.fill(); }
  for (let i = 0; i < 9; i++) { const lit = r() < 0.3; g.fillStyle = lit ? '#e8b866' : '#0d0f14'; g.fillRect(PX + 12 + i * 24 + (r() - 0.5) * 6, 114 + (i % 2) * 22, 9, 12); }
  const road = g.createLinearGradient(0, 168, 0, PY + PH); road.addColorStop(0, '#3a3c44'); road.addColorStop(1, '#17181d'); g.fillStyle = road; g.beginPath(); g.moveTo(PX, PY + PH); g.lineTo(122, 166); g.lineTo(138, 166); g.lineTo(PX + PW, PY + PH); g.closePath(); g.fill();
  g.fillStyle = '#26282e'; g.fillRect(PX, 168, 108, PY + PH - 168); g.fillRect(150, 168, PX + PW - 150, PY + PH - 168);   // the verges
  const pool = g.createRadialGradient(150, 190, 4, 150, 190, 90); pool.addColorStop(0, 'rgba(255,210,130,0.85)'); pool.addColorStop(1, 'rgba(255,190,100,0)'); g.fillStyle = pool; g.fillRect(PX, 120, PW, 160);
  g.strokeStyle = '#0a0a0c'; g.lineWidth = 4; g.beginPath(); g.moveTo(166, 176); g.lineTo(166, 96); g.lineTo(150, 90); g.stroke(); g.fillStyle = '#ffe3a0'; g.fillRect(142, 88, 14, 5);
  g.fillStyle = '#07070a'; g.fillRect(143, 176, 3.2, 12); g.beginPath(); g.arc(144.6, 174, 2.3, 0, Math.PI * 2); g.fill();    // the figure under the lamp: a pale street, a thin dark shape
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.moveTo(144.6, 188); g.lineTo(120, PY + PH); g.lineTo(170, PY + PH); g.closePath(); g.fill();   // its long shadow toward the camera
  g.restore();
  // fade: the colours have gone, the whole print has yellowed
  g.globalCompositeOperation = 'saturation'; g.fillStyle = 'hsl(30,22%,50%)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(214,190,140,0.55)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  // the date stamp in orange, in the corner of the picture, and the pencil line on the border: neither can be read
  g.font = 'bold 19px monospace'; g.fillStyle = 'rgba(255,128,36,0.78)'; g.fillText("'98  9 14", PX + PW - 112, PY + PH - 10);
  g.strokeStyle = 'rgba(64,60,56,0.8)'; g.lineWidth = 2.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(26, 306);
  for (let i = 0; i < 9; i++) { const x = 26 + i * 15; g.bezierCurveTo(x + 4, 292 + r() * 6, x + 9, 312 - r() * 5, x + 15, 303 + (r() - 0.5) * 4); } g.stroke();
  g.beginPath(); g.moveTo(24, 313); g.lineTo(168, 311); g.lineWidth = 1.2; g.stroke();
  // damage: a tide-marked water stain across the lower middle that takes the stamp and part of the figure, foxing, creases, scratches
  g.globalCompositeOperation = 'multiply';
  for (const [cx, cy, rx, ry, a] of [[150, 214, 78, 52, 0.55], [120, 240, 60, 40, 0.4], [172, 188, 38, 26, 0.35]] as const) {
    const st = g.createRadialGradient(cx, cy, 6, cx, cy, Math.max(rx, ry)); st.addColorStop(0, `rgba(150,110,60,${a * 0.5})`); st.addColorStop(0.8, `rgba(120,84,40,${a * 0.6})`); st.addColorStop(0.93, `rgba(80,52,22,${a})`); st.addColorStop(1, 'rgba(80,52,22,0)');
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy); g.fillStyle = st; g.beginPath(); g.arc(cx, cy, rx, 0, Math.PI * 2); g.fill(); g.restore();
  }
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(110,70,30,${0.12 + r() * 0.3})`; g.beginPath(); g.arc(r() * W, r() * H, 0.6 + r() * 2.2, 0, Math.PI * 2); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  for (const [x0, y0, x1, y1] of [[20, 60, 232, 150], [60, 20, 36, 290], [200, 130, 140, 322]] as const) {   // creases: a light line with a dark one beside it
    g.strokeStyle = 'rgba(255,250,235,0.5)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = 'rgba(60,40,20,0.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 1.6, y0 + 1.2); g.lineTo(x1 + 1.6, y1 + 1.2); g.stroke();
  }
  g.strokeStyle = 'rgba(255,245,225,0.55)'; g.lineWidth = 0.8; for (let i = 0; i < 14; i++) { const x = PX + r() * PW, y = PY + r() * PH, a = r() * Math.PI; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (6 + r() * 26), y + Math.sin(a) * (6 + r() * 26)); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.45)'; for (let i = 0; i < 36; i++) { g.beginPath(); g.arc(PX + r() * PW, PY + r() * PH, 0.5 + r() * 1.1, 0, Math.PI * 2); g.fill(); }   // the emulsion flaking
  // a dark fold along the top (inside the box) and a shadow of the creases are enough; now the outline
  cutOut(g, 11); return c;
}
function back(seed: number): HTMLCanvasElement {
  const [c, g] = canvas(), r = mulberry32(seed); g.fillStyle = '#d9cfb8'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'multiply'; const st = g.createRadialGradient(150, 220, 10, 150, 220, 100); st.addColorStop(0, 'rgba(160,120,70,0.25)'); st.addColorStop(0.85, 'rgba(110,74,34,0.4)'); st.addColorStop(1, 'rgba(110,74,34,0)'); g.fillStyle = st; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,70,30,${0.1 + r() * 0.25})`; g.beginPath(); g.arc(r() * W, r() * H, 0.6 + r() * 1.8, 0, Math.PI * 2); g.fill(); }
  g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(70,60,50,0.5)'; g.font = '14px monospace'; g.fillText('KODAK  PAPER', 40, 160); cutOut(g, 11); return c;
}

let FRONT: CanvasTexture | null = null, BACK: CanvasTexture | null = null;
export function photoTextures(): { front: CanvasTexture; back: CanvasTexture } {
  if (!FRONT || !BACK) { FRONT = new CanvasTexture(front(5)); BACK = new CanvasTexture(back(6)); for (const t of [FRONT, BACK]) { t.colorSpace = SRGBColorSpace; t.anisotropy = 8; } }
  return { front: FRONT, back: BACK };
}
