/**
 * Computes the SAME luma/saturation statistics (Rec.709 on sRGB-coded values, HSV saturation) for the owner's reference
 * images, so the Lab's captures can be compared like for like. Images are only READ; nothing is modified.
 *   node tools/perf/refstats.mjs  ->  captures/REFERENCE_STATS.md
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './browser.mjs';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.tools', 'playwright-browsers');
const { chromium } = await import('playwright');
const dir = resolve(root, 'image refs');
const files = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const rows = [];
for (const f of files) {
  const b64 = readFileSync(resolve(dir, f)).toString('base64');
  const mime = /png$/i.test(f) ? 'image/png' : 'image/jpeg';
  const s = await page.evaluate(async ({ b64, mime }) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bmp = await createImageBitmap(new Blob([bin], { type: mime }));
    const scale = Math.min(1, 1600 / bmp.width); const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data; const hist = new Uint32Array(256); let n = 0, sum = 0, sat = 0, cr = 0, cl = 0;
    for (let i = 0; i < w * h; i++) { const o = i * 4; const r = d[o], gg = d[o + 1], b = d[o + 2]; const y = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255; const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); sum += y; sat += mx > 0 ? (mx - mn) / mx : 0; n++; hist[Math.min(255, Math.round(y * 255))]++; if (y < 0.08) cr++; if (y > 0.95) cl++; }
    const q = (fr) => { let c = 0; const t = fr * n; for (let i = 0; i < 256; i++) { c += hist[i]; if (c >= t) return i / 255; } return 1; };
    return { w: bmp.width, h: bmp.height, meanLuma: sum / n, meanSat: sat / n, p5: q(0.05), p50: q(0.5), p95: q(0.95), crushedPct: 100 * cr / n, clippedPct: 100 * cl / n };
  }, { b64, mime });
  rows.push({ f, ...s });
}
await browser.close();
const fx = (v, d = 3) => v.toFixed(d);
mkdirSync(resolve(root, 'captures'), { recursive: true });
const street = rows.filter((r) => /^W\d/i.test(r.f) || /Background|Atmospheric|Rain|Volumetric/i.test(r.f));
const md = `# Reference image statistics (same formula as the Lab captures)\n\nRec.709 luma on sRGB-coded values, HSV saturation, images downscaled to ≤1600 px wide. Originals are never modified.\n\n| image | size | mean luma | mean sat | p5 | p50 | p95 | crushed % | clipped % |\n|---|---|---|---|---|---|---|---|---|\n` + rows.map((r) => `| ${r.f} | ${r.w}×${r.h} | ${fx(r.meanLuma)} | ${fx(r.meanSat)} | ${fx(r.p5)} | ${fx(r.p50)} | ${fx(r.p95)} | ${fx(r.crushedPct, 1)} | ${fx(r.clippedPct, 1)} |`).join('\n') + '\n';
writeFileSync(resolve(root, 'captures', 'REFERENCE_STATS.md'), md);
console.log(rows.map((r) => `${r.f.padEnd(40)} luma ${fx(r.meanLuma)} sat ${fx(r.meanSat)} p95 ${fx(r.p95)} crushed ${fx(r.crushedPct, 1)}%`).join('\n'));
console.log(`\n${street.length} street/atmosphere references; wrote captures/REFERENCE_STATS.md`);
