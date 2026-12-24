/**
 * Look-dev contact sheets of a character in the real streamed street, torch on / off, at several distances, with optional character-look overrides.
 *   node tools/characters/litshots.mjs [--model huntress_hunter] [--dists 1.6,2.5,4,9] [--torch both|on|off] [--set fill=0.9,knee=0.55 | --set base] [--vol off|low|medium|high] [--out captures/char/lit/sheet.jpg] [--t 1.2]
 * Several variants side by side:  --variants "base;fill=0.9;fill=0.5,rim=0.2"   (each variant is a row of the sheet; `base` = the look neutralised)
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const model = opt('--model', 'huntress_hunter'), dists = opt('--dists', '1.6,2.5,4,9').split(',').map(Number), torch = opt('--torch', 'both'), t = +opt('--t', 1.2), out = resolve(root, opt('--out', 'captures/char/lit/sheet.jpg'));
const variants = (opt('--variants', null) ?? opt('--set', '')).split(';');
mkdirSync(dirname(out), { recursive: true }); const sharp = (await import('sharp')).default;
const BASE = { torch: 1, fill: 0, rim: 0, knee: 99, room: 100, wrap: 0, skinRough: 0.78, bloodRough: 0.78, hairRough: 0.78 };
const parse = (v) => Object.assign({}, ...v.split(',').filter((t) => t && t !== 'default').map((t) => t === 'base' ? BASE : { [t.split('=')[0]]: +t.split('=')[1] }));
const tiles = [];
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: '?nogui&nohud&fresh&world=city' + (opt('--vol', null) ? '&vol=' + opt('--vol') : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const v of variants) { const row = [];
    for (const d of dists) for (const on of (torch === 'both' ? [true, false] : [torch === 'on'])) {
      await page.evaluate(async (o) => { const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(o.on);
        await app.showCharacter(o.model, o.d); const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
        const m = app.stage.current; if (o.albedo != null) m.material.color.setScalar(o.albedo); if (m.look) { m.look.orig ??= { ...m.look.params }; Object.assign(m.look.params, m.look.orig, o.params); m.look.sync(); } app.stage.advanceTo(app.lab.camera, o.t); L.stats(); }, { model, d, on, params: parse(v), t, albedo: parse(v).albedo ?? null });
      await page.waitForTimeout(140);
      row.push(await sharp(await page.screenshot({ clip: { x: 430, y: 40, width: 740, height: 820 } })).resize({ height: 520, kernel: 'lanczos3' }).toBuffer()); }
    tiles.push(row); }
  if (messages.length) console.log('console:', messages.slice(0, 3).join(' | '));
});
const w = (await sharp(tiles[0][0]).metadata()).width, cols = tiles[0].length;
await sharp({ create: { width: w * cols, height: 520 * tiles.length, channels: 3, background: '#000' } }).composite(tiles.flatMap((row, r) => row.map((b, c) => ({ input: b, left: c * w, top: r * 520 })))).jpeg({ quality: 90 }).toFile(out); console.log('saved', out, `${cols} columns x ${tiles.length} rows; columns = ${dists.join(', ')} m ${torch === 'both' ? '(torch on, off)' : ''}`);
