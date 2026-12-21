/**
 * Objective check of "the final render must not be blurrier or darker than raw" (PHASE1_PLAN §7).
 * Computes, for chosen captures, (a) mean luma and (b) mean absolute luma gradient ("edge energy") on the central 70 % of
 * the frame (corners excluded: barrel distortion and vignette change them by design). Grain adds high-frequency energy
 * and so can mask softening; therefore the no-grain variant is compared too.   node tools/perf/sharpness.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './browser.mjs';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.tools', 'playwright-browsers');
const { chromium } = await import('playwright');
const names = ['01_raw', '02_final', '03_fx_off', '04_fx_on', 'only_no_grain', 'ladder_body_100'];
const files = { '01_raw': '01_raw', '02_final': '02_final', '03_fx_off': '03_fx_off', '04_fx_on': '04_fx_on', 'only_no_grain': 'only_no_grain', 'ladder_body_100': 'ladder_body_100' };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const rows = [];
for (const n of names) {
  const b64 = readFileSync(resolve(root, 'captures', files[n] + '.png')).toString('base64');
  const r = await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bmp = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const W = bmp.width, H = bmp.height; const x0 = Math.floor(W * 0.15), x1 = Math.floor(W * 0.85), y0 = Math.floor(H * 0.15), y1 = Math.floor(H * 0.85);
    const d = g.getImageData(0, 0, W, H).data; const L = (x, y) => { const o = (y * W + x) * 4; return (0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]) / 255; };
    let e = 0, s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const l = L(x, y); e += Math.abs(L(x + 1, y) - l) + Math.abs(L(x, y + 1) - l); s += l; n++; }
    return { edge: e / n, luma: s / n };
  }, b64);
  rows.push({ n, ...r });
}
await browser.close();
const raw = rows[0];
const out = rows.map((r) => `| ${r.n} | ${r.luma.toFixed(3)} | ${(r.luma / raw.luma * 100).toFixed(1)} % | ${(r.edge * 1000).toFixed(2)} | ${(r.edge / raw.edge * 100).toFixed(1)} % |`).join('\n');
const md = `# Sharpness / brightness vs raw (central 70 %)\n\n| capture | mean luma (centre) | vs raw | edge energy ×1000 | vs raw |\n|---|---|---|---|---|\n${out}\n`;
writeFileSync(resolve(root, 'captures', 'SHARPNESS.md'), md);
console.log(md);
