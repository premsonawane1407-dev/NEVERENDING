/**
 * Contact sheet of hand grips: PERF_PORT=5192 node tools/perf/handsheet.mjs out.png "psi,phi,z,dir[,depth]" ... [--cols 4]
 * Each variant is shown as the player sees it (bottom-right quarter of the screen) and from the side (inspection camera).
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2), out = resolve(root, a[0]); mkdirSync(dirname(out), { recursive: true });
const cols = +(a[a.indexOf('--cols') + 1] || 4), variants = a.slice(1).filter((x) => /^-?[\d.]+,/.test(x)).map((s) => { const [psi, phi, z, dir, depth] = s.split(',').map(Number); return { label: s, psi, phi, z, dir: dir ?? 1, depth: depth ?? 0 }; });
const W = 1280, H = 720, tiles = [];
await withPage({ gpu: 'dgpu', width: W, height: H, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  await page.evaluate(() => { const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(true); const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60); });
  for (const v of variants) {
    for (const side of [false, true]) {
      await page.evaluate(({ v, side }) => { const play = window.__lab.app.play, vm = play.view, G = vm.constructor.GRIP; G.main = { ...G.main, psi: v.psi, phi: v.phi, z: v.z, dir: v.dir, depth: v.depth }; vm.buildHands(); play.update(1 / 60);
        if (side) { vm.camera.position.set(0.30, 0.10, 0.02); vm.camera.lookAt(vm.rig.position.x, vm.rig.position.y, vm.rig.position.z); vm.camera.updateMatrixWorld(true); } else { vm.camera.position.set(0, 0, 0); vm.camera.rotation.set(0, 0, 0); } vm.camera.updateMatrixWorld(true); window.__lab.stats(); }, { v, side });
      await page.waitForTimeout(350);
      tiles.push({ label: `${v.label}${side ? ' side' : ''}`, buf: await page.screenshot({ clip: { x: side ? 340 : W / 2, y: side ? 120 : H / 2, width: side ? 600 : W / 2, height: side ? 460 : H / 2 } }) });
    }
  }
  const stats = await page.evaluate(() => window.__lab.app.play.view.hands[0].stats); console.log('last grip stats', JSON.stringify(stats)); if (messages.length) console.log(messages.slice(0, 3));
});
const tw = 480, th = 300, rows = Math.ceil(tiles.length / cols);
const comp = await Promise.all(tiles.map(async (t, i) => ({ input: await sharp(t.buf).resize(tw, th, { fit: 'contain', background: '#000' }).composite([{ input: Buffer.from(`<svg width="${tw}" height="20"><rect width="${tw}" height="20" fill="#000" fill-opacity="0.6"/><text x="6" y="14" font-size="12" fill="#fff" font-family="monospace">${t.label}</text></svg>`), top: 0, left: 0 }]).png().toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th })));
await sharp({ create: { width: cols * tw, height: rows * th, channels: 3, background: '#000' } }).composite(comp).png().toFile(out); console.log('saved', out);
