/** Contact sheet of GLBs (3/4 view + side view each). node tools/dev/glb-sheet.mjs <out.png> file1.glb[::nodeName] ... (paths relative to project root; files under public/ are served from /) */
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
const [out, ...files] = process.argv.slice(2);
const tiles = [];
await withPage({ gpu: 'dgpu', width: 640, height: 400, query: 'tools/dev/glb-preview.html' }, async (page, messages) => {
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  for (const spec of files) {
    const [f, node] = spec.split('::');
    const info = await page.evaluate(([u, n]) => window.loadGlb(u, n), ['/' + encodeURI(f).replace(/#/g, '%23'), node]);
    console.log(f, JSON.stringify(info));
    const views = process.env.CLOSE ? [[0.5, 0.05, 0.16, 1.4], [2.4, 0.2, 0.28, 2.6]] : [[0.7, 0.35, 1, null], [-1.0, 0.12, 1, null]];
    for (const v of views) { await page.evaluate((a) => window.view(...a), v); await page.waitForTimeout(150); tiles.push({ f, buf: await page.screenshot() }); }
  }
  if (messages.length) console.log(messages.slice(0, 5).join('\n'));
});
const W = 640, H = 400; const cols = 2, rows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: W * cols, height: H * rows, channels: 3, background: '#2a2d33' } }).composite(tiles.map((t, i) => ({ input: t.buf, left: (i % cols) * W, top: Math.floor(i / cols) * H }))).png().toFile(resolve(root, out));
console.log('saved', out);
