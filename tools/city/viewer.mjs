/** node tools/city/viewer.mjs out.png model [--scale 1 --yaw 30 --pitch 25 --dist N --cut Y --top --eye 1.6 --at x,z --fov 70] */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0]); mkdirSync(dirname(out), { recursive: true }); const model = a[1];
const q = new URLSearchParams({ model }); for (const k of ['scale', 'yaw', 'pitch', 'dist', 'cut', 'eye', 'at', 'fov']) if (opt('--' + k, null) != null) q.set(k, opt('--' + k)); if (a.includes('--top')) q.set('top', '1'); if (a.includes('--front')) q.set('front', '1');
await withPage({ gpu: 'dgpu', width: +opt('--w', 1280), height: +opt('--h', 720), query: '?nogui&nohud' }, async (page, messages) => {
  await page.goto(new URL('/tools/city/viewer.html?' + q, page.url()).href); await page.waitForFunction(() => window.__done, null, { timeout: 120000 });
  console.log(model, JSON.stringify(await page.evaluate(() => window.__done))); await page.screenshot({ path: out }); if (messages.length) console.log('console:', messages.slice(0, 4).join(' | '));
});
