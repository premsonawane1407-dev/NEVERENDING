/**
 * Hand/flashlight grip tuning sheet: 2x2 contact sheet = player POV + three inspection cameras around the rig.
 *   node tools/perf/gripshot.mjs <out.png> [--grip '{"main":{"psi":60,"pose":{"curl":{"index":[1,1,1]}}}}'] [--single] [--one]
 * --grip is deep-merged over ViewModel.GRIP (degrees / metres / radians as in the source), then the hands are rebuilt.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0] ?? 'perf-results/grip.png'); mkdirSync(dirname(out), { recursive: true });
const grip = JSON.parse(opt('--grip', '{}')); const hands = opt('--hands', '2');
const W = 960, H = 540;
const SETS = {
  pov: [['POV', null], ['top', [0.02, 0.30, 0.10]], ['right', [0.30, 0.04, 0.12]], ['left/under', [-0.26, -0.10, 0.14]]],
  axial: [['from tail (looking toward lens)', [0, 0.0, 0.32]], ['from lens (looking toward tail)', [0, 0.0, -0.34]], ['above', [0, 0.32, 0.0]], ['below', [0, -0.32, 0.0]]],
};
const VIEWS = SETS[opt('--set', 'pov')];
const noSleeve = a.includes('--nosleeve');
const tiles = [];
await withPage({ gpu: 'dgpu', width: W, height: H, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const [name, off] of VIEWS) {
    await page.evaluate(({ grip, off, hands, noSleeve }) => {
      const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.setFog('medium'); app.lab.flashlight.setOn(true);
      play.enter(); play.setPaused(false); play.player.teleport(4.4, 16, 0, 0.02); play.motion.reset(); play.loop.reset();
      const v = play.view; const merge = (t, s) => { for (const k of Object.keys(s)) { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) merge(t[k] ??= {}, s[k]); else t[k] = s[k]; } };
      const G = v.constructor.GRIP; merge(G, grip); v.twoHands = hands === '2'; v.buildHands(); if (noSleeve) for (const s of v.sleeves) s.visible = false;
      play.update(1 / 60);
      if (off) { const r = v.rig.position; v.camera.position.set(r.x + off[0], r.y + off[1], r.z + off[2]); v.camera.up.set(0, off[1] !== 0 && off[0] === 0 && off[2] === 0 ? 0 : 1, off[1] !== 0 && off[0] === 0 && off[2] === 0 ? -1 : 0).normalize(); v.camera.lookAt(r.x, r.y, r.z - 0.01); v.camera.updateMatrixWorld(true); }
      L.stats();
    }, { grip, off, hands, noSleeve });
    await page.waitForTimeout(350);
    tiles.push({ name, input: await page.screenshot() });
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
const comp = await sharp({ create: { width: W * 2, height: H * 2, channels: 3, background: '#000' } }).composite(tiles.map((t, i) => ({ input: t.input, left: (i % 2) * W, top: Math.floor(i / 2) * H }))).png().toBuffer();
await sharp(comp).resize(1800).toFile(out);
console.log('saved', out);
