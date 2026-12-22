/** node tools/characters/rigview.mjs out.png model [--view front|side|back|top|persp] [--joints file.json] [--bones] [--weights Bone] [--pose '{"LeftArm":[0,0,40]}'] [--cx --cy --hh --yaw --pitch --dist --lod --w --h] */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0]); mkdirSync(dirname(out), { recursive: true }); const q = new URLSearchParams({ model: a[1] });
for (const k of ['view', 'joints', 'weights', 'pose', 'cx', 'cy', 'hh', 'yaw', 'pitch', 'dist', 'lod', 'fov', 'anim', 't', 'times', 'look', 'style', 'seed', 'cols', 'scenario', 'soft', 'hold', 'stopAt', 'gain', 'walk']) if (opt('--' + k, null) != null) q.set(k, opt('--' + k));
if (a.includes('--bones')) q.set('bones', '1'); if (a.includes('--grid')) q.set('grid', '1'); if (a.includes('--grip')) q.set('grip', '1');
await withPage({ gpu: 'dgpu', width: +opt('--w', 900), height: +opt('--h', 1000), query: '?nogui&nohud' }, async (page, messages) => {
  await page.goto(new URL('/tools/characters/rigview.html?' + q, page.url()).href); await page.waitForFunction(() => window.__done, null, { timeout: 40000 }).catch((e) => { console.log('FAILED', messages.join(' | ')); throw e; });
  console.log(a[1], JSON.stringify(await page.evaluate(() => window.__done)), JSON.stringify(await page.evaluate(() => window.__soft ?? null)), a.includes('--dbg') ? JSON.stringify(await page.evaluate(() => window.__dbg)) : '');
  if (a.includes('--jig')) { const j = await page.evaluate(() => window.__jig); console.log('t, bustL, bustR, armL, thighL (mm)'); for (let i = 0; i < j.length; i += 6) console.log(j[i].join('\t')); }
  if (a.includes('--corr')) console.log(JSON.stringify(await page.evaluate(() => window.__corr), null, 0)); await page.screenshot({ path: out }); if (messages.length) console.log('console:', messages.slice(0, 4).join(' | '));
});
