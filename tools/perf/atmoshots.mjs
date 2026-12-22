/**
 * Atmosphere stills in ONE browser session: node tools/perf/atmoshots.mjs <set> [--only name1,name2] [--bodycam] [--gpu dgpu|igpu] [--w 1920 --h 1080]
 * Each shot: { name, x, z, yaw, pitch, env, vol, flash, js, bodycam }.  `js` runs in the page with (L = window.__lab, lab = app.lab, app).
 * Writes captures/atmo/<name>.png and prints luma stats + console issues.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const setName = a[0]; const only = (opt('--only', '') || '').split(',').filter(Boolean);
const D = { x: 3.2, z: 16, yaw: 0, pitch: 0.02, env: 'dusk', vol: 'high', flash: true, js: '', bodycam: false };
const SETS = {
  tune: [
    { name: 't01_street_flash', x: 3.2, z: 16 },
    { name: 't02_street_noflash', x: 3.2, z: 16, flash: false },
    { name: 't03_street_off', x: 3.2, z: 16, vol: 'off' },
    { name: 't04_lamp_close', x: -1.2, z: -14, yaw: 0.35, pitch: 0.12, flash: false },
    { name: 't05_looking_at_lamp', x: 2.0, z: -2, yaw: 0, pitch: 0.18, flash: false },
  ],
};
const shots = (SETS[setName] ?? JSON.parse(setName)).map((s) => ({ ...D, ...s })).filter((s) => !only.length || only.includes(s.name));
mkdirSync(resolve(root, 'captures/atmo'), { recursive: true });
await withPage({ gpu: opt('--gpu', 'dgpu'), width: +opt('--w', 1920), height: +opt('--h', 1080), query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  if (a.includes('--bodycam')) await page.evaluate(() => window.__lab.setState({ cam: 'bodycam', intensity: 100, mask: true }));   // full-strength BODYCAM with the lens mask
  for (const s of shots) {
    const st = await page.evaluate((s) => {
      const L = window.__lab, app = L.app, lab = app.lab, play = app.play; app.paused = true; app.setFog('medium');
      lab.applyEnvironment(s.env); lab.atmosphere.setQuality(s.vol); lab.flashlight.setVolumetric(s.vol !== 'off'); lab.atmosphere.clearEvents(); lab.flashlight.setOn(s.flash);
      app.renderer.volDebug.gain = 1; app.renderer.volDebug.only = false;
      play.enter(); play.setPaused(false); play.player.teleport(s.x, s.z, s.yaw, s.pitch); play.motion.reset(); play.loop.reset();
      if (s.js) new Function('L', 'lab', 'app', s.js)(L, lab, app);
      for (let i = 0; i < 50; i++) { play.update(1 / 60); lab.update(1 / 60, 12 + i / 60); }
      return L.stats();
    }, s);
    await page.waitForTimeout(400); await page.screenshot({ path: resolve(root, 'captures/atmo', s.name + '.png') });
    console.log(s.name.padEnd(28), `luma ${st.meanLuma.toFixed(3)} p95 ${st.p95.toFixed(3)} clip ${st.clippedPct.toFixed(2)}%`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
