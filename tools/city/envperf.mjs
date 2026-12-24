/**
 * Full-frame GPU cost (render + gl.finish, mean / p95 of N frames) of the streamed city under each time of day, from the player's spawn, flashlight on and off.
 *   PERF_PORT=5203 PERF_NO_HMR=1 node tools/city/envperf.mjs [--envs dusk,night,blackout] [--frames 90] [--w 1600 --h 900]
 */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const envs = opt('--envs', 'dusk,night,blackout').split(','), N = +opt('--frames', 90), W = +opt('--w', 1600), H = +opt('--h', 900);
await withPage({ gpu: 'dgpu', width: W, height: H, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.play.enter(); app.play.setPaused(false); });
  await page.waitForTimeout(1500);
  for (const env of envs) for (const fl of [false, true]) {
    const r = await page.evaluate(({ env, fl, N }) => {
      const app = window.__lab.app, lab = app.lab, play = app.play, gl = document.querySelector('canvas').getContext('webgl2');
      lab.applyEnvironment(env); lab.flashlight.setOn(fl); const ts = [];
      for (let k = 0; k < N + 20; k++) { play.update(1 / 60); app.time += 1 / 60; lab.update(1 / 60, app.time); const t = performance.now(); app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.view); gl.finish(); if (k >= 20) ts.push(performance.now() - t); }
      ts.sort((p, q) => p - q); return { mean: ts.reduce((s, x) => s + x, 0) / ts.length, p95: ts[Math.floor(ts.length * 0.95)], vol: lab.atmosphere.volumetricsActive, sun: lab.atmosphere.stats.sunStrength, lights: lab.atmosphere.stats.liveLocal };
    }, { env, fl, N });
    console.log(`${env.padEnd(9)} flash ${fl ? 'on ' : 'off'}  mean ${r.mean.toFixed(1)} ms  p95 ${r.p95.toFixed(1)} ms  volumetrics ${r.vol}  moon shafts ${r.sun.toFixed(2)}  local lights ${r.lights}`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 5).join('\n  ') : 'console: clean');
});
