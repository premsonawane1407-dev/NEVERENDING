/** The production build (dist/) opens in the streamed city by default and streams without errors.  npm run build && PERF_PORT=4190 node tools/city/prodcheck.mjs */
import { withPage } from '../perf/browser.mjs';
await withPage({ dev: false, gpu: 'dgpu', query: '?nogui&nohud&fresh&world=', width: 1280, height: 720 }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const r = await page.evaluate(() => { const app = window.__lab.app, lab = app.lab, city = lab.city; if (!city) return { city: false }; const sp = lab.spawn; app.paused = true; city.preload(sp.x, sp.z); app.play.enter(); app.play.setPaused(false); app.play.player.teleport(sp.x, sp.z, sp.yaw, 0);
    for (let i = 0; i < 600; i++) { app.play.update(1 / 60); city.update(app.play.player.x, app.play.player.z, 5); } app.still(12); const i = app.renderer.gl.info; return { city: true, stats: { ...city.stats }, calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, textures: i.memory.textures }; });
  console.log(JSON.stringify(r)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean'); process.exitCode = r.city && !messages.length ? 0 : 1;
});
