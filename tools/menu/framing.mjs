/**
 * Preview the menu composition from the scouted places: the real street, filmed from the menu eye height with the aim turned left of the road axis by a
 * few different amounts, under a mock of the menu column (scrim + title + items), as one contact sheet.
 *   PERF_PORT=5231 PERF_NO_HMR=1 node tools/menu/framing.mjs --pick 40,30,7,12 --yaw 0,0.16,0.28 [--shift 0,6,12] [--out captures/menu/framing] [--from captures/menu/scout/candidates.json]
 * With --shift the columns are metres moved along the view direction (and --yaw must then be a single value).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const picks = opt('--pick', '40').split(',').map(Number), shifts = opt('--shift', '').split(',').filter(Boolean).map(Number);
const yaws = shifts.length ? shifts : opt('--yaw', '0,0.16,0.28').split(',').map(Number), YAW = shifts.length ? +opt('--yaw', '0.2') : 0;
const OUT = resolve(root, opt('--out', 'captures/menu/framing')), FROM = resolve(root, opt('--from', 'captures/menu/scout/candidates.json'));
const cands = JSON.parse(readFileSync(FROM, 'utf8')); mkdirSync(OUT, { recursive: true });
const W = 960, H = 540;

const mock = (w, h) => Buffer.from(`<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#04060a" stop-opacity="0.66"/><stop offset="0.55" stop-color="#04060a" stop-opacity="0.18"/><stop offset="1" stop-color="#04060a" stop-opacity="0"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <g font-family="Georgia, serif" fill="#e6e1d6">
    <text x="${w * 0.07}" y="${h * 0.12}" font-family="Arial" font-size="${h * 0.02}" letter-spacing="3" fill="#b9b4a8">A PSYCHOLOGICAL HORROR EXPERIENCE</text>
    <text x="${w * 0.07}" y="${h * 0.36}" font-size="${h * 0.052}" letter-spacing="6" fill="#cfc9bd">THE</text>
    <text x="${w * 0.07}" y="${h * 0.455}" font-size="${h * 0.092}" letter-spacing="5">NEVERENDING</text>
    <text x="${w * 0.07}" y="${h * 0.51}" font-family="Arial" font-size="${h * 0.02}" letter-spacing="3" fill="#b9b4a8">SOME STREETS NEVER LET YOU LEAVE.</text>
    <g font-family="Arial" font-size="${h * 0.03}" letter-spacing="5">
      <text x="${w * 0.07}" y="${h * 0.62}">NEW GAME</text><text x="${w * 0.07}" y="${h * 0.69}" fill="#8d897f">CONTINUE</text><text x="${w * 0.07}" y="${h * 0.76}">SETTINGS</text><text x="${w * 0.07}" y="${h * 0.83}">CREDITS</text><text x="${w * 0.07}" y="${h * 0.90}">EXIT</text>
    </g>
  </g></svg>`);

const shots = [];
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh&world=city&seed=7001' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 240000 });
  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.lab.flashlight.setOn(false); app.setFog('medium'); app.play.enter(); app.play.setPaused(false); app.play.view.scene.visible = false; app.play.player.cfg.eyeHeight = 1.515; });
  for (const i of picks) for (const dy of yaws) {
    const c = cands[i];
    await page.evaluate(({ c, dy, yaw0, shifts }) => {
      const app = window.__lab.app, lab = app.lab, play = app.play; lab.city.preload(c.x, c.z); for (const r of lab.city.recs.values()) r.unit.tick?.(c.x, c.z);
      const sh = shifts, yw = c.yaw + (sh.length ? yaw0 : dy), off = sh.length ? dy : 0; play.player.teleport(c.x + -Math.sin(c.yaw) * off, c.z + -Math.cos(c.yaw) * off, yw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60); window.__lab.stats();
    }, { c, dy, yaw0: YAW, shifts });
    await page.waitForTimeout(350); shots.push({ i, dy, buf: await page.screenshot() });
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
const tiles = await Promise.all(shots.map(async (s, k) => {
  const base = await sharp(s.buf).resize(W, H).toBuffer();
  const label = Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="black" fill-opacity="0.65"/><text x="8" y="16" font-family="Arial" font-size="14" fill="white">#${s.i}  ${shifts.length ? 'shift ' + s.dy + ' m, yaw ' + YAW : 'yaw offset ' + s.dy}</text></svg>`);
  const img = await sharp(base).composite([{ input: mock(W, H), left: 0, top: 0 }, { input: label, left: 0, top: H - 22 }]).toBuffer();
  await sharp(img).jpeg({ quality: 90 }).toFile(resolve(OUT, `p${s.i}_${shifts.length ? 'shift' : 'yaw'}${s.dy}.jpg`));
  return { input: img, left: (k % yaws.length) * W, top: Math.floor(k / yaws.length) * H };
}));
const file = resolve(OUT, 'framing_sheet.jpg');
await sharp({ create: { width: yaws.length * W, height: picks.length * H, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(file); console.log('saved', file);
