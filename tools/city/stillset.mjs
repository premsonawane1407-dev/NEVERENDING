/**
 * A fixed set of full-size first-person stills of the city (one PNG each) for before/after comparisons:
 *   PERF_NO_HMR=1 PERF_PORT=5192 node tools/city/stillset.mjs <outDir> [--bodycam] [--poses N]
 * Time is frozen and the frame is the deterministic one (app.still), so two runs of the same code give the same pixels.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), dir = resolve(root, a[0]); mkdirSync(dir, { recursive: true }); const bodycam = a.includes('--bodycam'), n = a.includes('--poses') ? +a[a.indexOf('--poses') + 1] : 8;
const POSES = [[0, 0, 0], [180, -60, 1.0], [-250, 140, 2.2], [330, 260, 0.4], [-120, -330, 3.6], [90, 410, 5.2], [-380, -40, 1.5], [450, -300, 4.1]].slice(0, n);
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh&world=city' + (a.includes('--nowarm') ? '&nowarm' : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  if (bodycam) await page.evaluate(() => window.__lab.setState({ cam: 'bodycam', intensity: 100 }));
  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.lab.flashlight.setOn(true); app.play.enter(); app.play.setPaused(false); });
  let i = 0; for (const [dx, dz, yaw] of POSES) {
    await page.evaluate(([dx, dz, yaw]) => { const L = window.__lab, app = L.app, play = app.play, sp = app.lab.spawn, x = sp.x + dx, z = sp.z + dz; app.lab.city.preload(x, z); for (const r of app.lab.city.recs.values()) r.unit.tick?.(x, z); play.player.teleport(x, z, yaw, 0.03); play.motion.reset(); play.loop.reset(); play.update(1 / 60); app.lab.frozenTime = 12; L.stats(); }, [dx, dz, yaw]);
    await page.waitForTimeout(500); writeFileSync(resolve(dir, `pose${i++}.png`), await page.screenshot());
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 4).join('\n  ') : 'console: clean');
});
console.log('wrote', POSES.length, 'stills to', dir);
