/**
 * Day / dusk / night comparison stills of the streamed city from the player's spawn (and from one more street), one browser session, merged into a contact sheet.
 *   PERF_PORT=5203 PERF_NO_HMR=1 node tools/city/nightshots.mjs captures/night/sheet.jpg [--envs dusk,night] [--flash on,off] [--w 800 --h 450] [--views spawn,left,porch]
 * Env names are src/atmosphere/Presets.ts (`dusk`, `day`, `night`, `blackout`) or `cycle:0.5` (the dusk <-> night blend at 0.5).
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const pos = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--') && a[i - 1] !== '--hold'));
const out = resolve(root, pos[0] ?? 'captures/night/sheet.jpg'); mkdirSync(dirname(out), { recursive: true });
const envs = opt('--envs', 'dusk,night').split(','), flashes = opt('--flash', 'off,on').split(','), views = opt('--views', 'spawn,left').split(','), W = +opt('--w', 800), H = +opt('--h', 450), query = opt('--query', '');
const frames = [];
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?nogui&nohud&fresh&world=city${query}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.play.enter(); app.play.setPaused(false); });
  await page.waitForTimeout(1500);
  const base = await page.evaluate(() => { const p = window.__lab.app.play.player; return { x: p.x, z: p.z, yaw: p.yaw }; });
  console.log('spawn', JSON.stringify(base));
  for (const env of envs) for (const fl of flashes) for (const v of views) {
    await page.evaluate(async ({ env, fl, v, base }) => { const app = window.__lab.app, play = app.play; if (env.startsWith('cycle:')) { const { cyclePreset } = await import('/src/atmosphere/DayCycle.ts'); app.lab.applyPreset(cyclePreset(+env.slice(6)), false); } else app.lab.applyEnvironment(env); app.lab.flashlight.setOn(fl === 'on'); const yaw = base.yaw + (v === 'left' ? 1.05 : v === 'back' ? Math.PI : v === 'porch' ? -1.05 : 0); play.player.teleport(base.x, base.z, yaw, 0.03); play.motion.reset(); play.loop.reset(); for (let k = 0; k < 90; k++) { play.update(1 / 60); app.time += 1 / 60; app.lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } app.lab.city.preload(base.x, base.z); window.__lab.stats(); }, { env, fl, v, base });
    await page.waitForTimeout(500); frames.push({ name: `${env} / flash ${fl} / ${v}`, buf: await page.screenshot() });
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
const cols = views.length, rows = Math.ceil(frames.length / cols);
const tiles = await Promise.all(frames.map(async (f, i) => { const img = await sharp(f.buf).resize(W, H).toBuffer(); const label = Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="black" fill-opacity="0.55"/><text x="8" y="16" font-family="Arial" font-size="14" fill="white">${f.name}</text></svg>`); return { input: await sharp(img).composite([{ input: label, left: 0, top: 0 }]).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H }; }));
await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(out); console.log('saved', out);
