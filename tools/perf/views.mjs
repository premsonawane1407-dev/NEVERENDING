/**
 * Review stills from arbitrary first-person positions (play mode, hand optional), for checking geometry/materials.
 *   node tools/perf/views.mjs <outDir> name=camX,camZ,lookX,lookZ[,pitchDeg] ... [--fog light|medium|heavy] [--cam documentary|bodycam] [--intensity 60]
 *        [--w 1280 --h 720] [--flash on|off] [--hand off] [--mask on] [--lb on]
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const flags = new Set(['--mask', '--lb', '--fog', '--cam', '--intensity', '--w', '--h', '--flash', '--hand', '--gpu', '--pre']);
const pos = []; for (let i = 0; i < a.length; i++) { if (flags.has(a[i])) { i++; continue; } pos.push(a[i]); }
const outDir = resolve(root, pos[0] ?? 'perf-results/views'); mkdirSync(outDir, { recursive: true });
const views = pos.slice(1).map((s) => { const [name, rest] = s.split('='); const n = rest.split(',').map(Number); return { name, cx: n[0], cz: n[1], lx: n[2], lz: n[3], pitch: (n[4] ?? 0) * Math.PI / 180 }; });
const W = +opt('--w', 1280), H = +opt('--h', 720);
await withPage({ gpu: opt('--gpu', 'dgpu'), width: W, height: H, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const v of views) {
    await page.evaluate(({ v, o }) => {
      const L = window.__lab, app = L.app, play = app.play; app.paused = true;
      app.settings.camera.preset = o.cam; app.settings.camera.intensity = +o.intensity; app.settings.camera.circularMask = o.mask === 'on'; app.settings.camera.letterbox = o.lb === 'on'; app.applyAll();
      play.enter(); play.setPaused(false);
      const yaw = Math.atan2(-(v.lx - v.cx), -(v.lz - v.cz));
      play.player.teleport(v.cx, v.cz, yaw, v.pitch); play.motion.reset(); play.loop.reset();
      app.setFog(o.fog); app.lab.flashlight.setOn(o.flash === 'on');
      if (o.hand === 'off') play.view.scene.visible = false;
      if (o.pre) new Function('app', 'play', o.pre)(app, play);
      for (let i = 0; i < 40; i++) play.update(1 / 60); L.stats();
    }, { v, o: { cam: opt('--cam', 'documentary'), intensity: opt('--intensity', '60'), fog: opt('--fog', 'light'), flash: opt('--flash', 'off'), hand: opt('--hand', 'off'), mask: opt('--mask', 'off'), lb: opt('--lb', 'off'), pre: opt('--pre', null) } });
    await page.waitForTimeout(350);
    await page.screenshot({ path: resolve(outDir, v.name + '.png') });
    console.log('saved', v.name);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
