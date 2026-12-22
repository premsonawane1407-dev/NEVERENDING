/**
 * Walk the real player controller through the streamed city and report where it ends up (collision / doorway checks).
 *   PERF_PORT=5191 node tools/city/walktest.mjs "name|x,z,yaw|keys|secs" ...      e.g. "door|258.5,-9,-1.396|W|8"
 */
import { root, withPage } from '../perf/browser.mjs';
void root; const cases = process.argv.slice(2).map((s) => { const [name, at, keys, secs] = s.split('|'); const [x, z, yaw] = at.split(',').map(Number); return { name, x, z, yaw, keys: keys.split(',').filter(Boolean), secs: +secs }; });
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const res = await page.evaluate((cases) => {
    const L = window.__lab, app = L.app, play = app.play; app.paused = true; const out = []; const map = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD', Shift: 'ShiftLeft' };
    play.enter(); play.setPaused(false);
    for (const c of cases) {
      app.lab.city.preload(c.x, c.z); play.player.teleport(c.x, c.z, c.yaw, 0); play.motion.reset(); play.loop.reset();
      for (const k of Object.values(map)) play.input.injectKey(k, false); for (const k of c.keys) play.input.injectKey(map[k], true);
      const trail = []; for (let i = 0; i < Math.round(c.secs * 60); i++) { play.update(1 / 60); app.lab.city.update(play.player.x, play.player.z, 50); if (i % 60 === 59) trail.push([+play.player.x.toFixed(1), +play.player.z.toFixed(1), +play.player.y.toFixed(2)]); }
      for (const k of Object.values(map)) play.input.injectKey(k, false);
      out.push({ name: c.name, end: [+play.player.x.toFixed(2), +play.player.z.toFixed(2), +play.player.y.toFixed(2)], trail });
    }
    return out;
  }, cases);
  for (const r of res) console.log(r.name, 'end', JSON.stringify(r.end), 'trail', JSON.stringify(r.trail)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
