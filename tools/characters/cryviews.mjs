/**
 * Crying look-dev stills from the real game renderer (streamed city): front / side / game views at several moments of the sob cycle.
 *   node tools/characters/cryviews.mjs [--views front,side,game] [--times 0,0.5,1,2] [--flash] [--out captures/char/cry]
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const views = opt('--views', 'front,side,game').split(','), times = opt('--times', '0,0.5,1,2').split(',').map(Number), outDir = resolve(root, opt('--out', 'captures/char/cry')), flash = a.includes('--flash');
mkdirSync(outDir, { recursive: true }); const sharp = (await import('sharp')).default;
const VIEW = { front: { d: 3.0, yaw: 0, clip: { x: 520, y: 80, width: 560, height: 740 } }, side: { d: 3.0, yaw: Math.PI / 2, clip: { x: 520, y: 80, width: 560, height: 740 } }, game: { d: 7, yaw: 0.35, clip: { x: 560, y: 260, width: 480, height: 580 } }, close: { d: 1.6, yaw: 0, clip: { x: 420, y: 0, width: 760, height: 520 } } };
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: '?nogui&nohud&fresh&world=city' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const view of views) { const V = VIEW[view], tiles = [];
    for (const t of times) {
      await page.evaluate(async (o) => { const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(o.flash);
        await app.showCharacter('huntress_crying', o.d); const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
        const st = app.stage; st.anchor.rotation.y = o.yaw; st.anchor.updateMatrixWorld(true); st.advanceTo(app.lab.camera, o.t); L.stats(); }, { d: V.d, yaw: V.yaw, t, flash });
      await page.waitForTimeout(150); tiles.push(await sharp(await page.screenshot({ clip: V.clip })).resize({ height: 560, kernel: 'lanczos3' }).toBuffer()); }
    const ws = await Promise.all(tiles.map(async (b) => (await sharp(b).metadata()).width)); let x = 0;
    await sharp({ create: { width: ws.reduce((p, q) => p + q, 0), height: 560, channels: 3, background: '#000' } }).composite(tiles.map((b, i) => { const o = { input: b, left: x, top: 0 }; x += ws[i]; return o; })).jpeg({ quality: 90 }).toFile(`${outDir}/crying_${view}${flash ? '_torch' : ''}.jpg`); console.log('saved', `${outDir}/crying_${view}${flash ? '_torch' : ''}.jpg`); }
});
