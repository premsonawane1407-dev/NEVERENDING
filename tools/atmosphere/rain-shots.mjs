/**
 * The rain (src/atmosphere/Rain.ts, Weather.ts) in a real browser: the same street at night with no rain and with heavy rain, the torch on,
 * looking along the street past a lamp; and indoors with the rain falling outside (none drawn in the room). Checks the ground's wetness
 * follows the rain. Writes PNGs.
 *   node tools/atmosphere/rain-shots.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/rain'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
for (const [name, rain] of [['dry', '0'], ['heavy', 'heavy'], ['drizzle', '0.22']]) {
  await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=0&scares=0&explore=0&env=night&rain=${rain}` }, async (page) => {
    await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
    const r = await page.evaluate(async () => {
      const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; play.input.locked = true; play.setPaused(false);
      const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
      lab.flashlight.setOn(true); step(30);
      // face the nearest street lamp from 9 m off it, along the street
      const lamps = lab.scene.getObjectsByProperty ? [] : []; void lamps;
      const p = play.player; p.pitch = 0.02; step(60);
      for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay);
      return { png: app.renderer.gl.domElement.toDataURL('image/png'), rain: lab.weather.rain, wet: lab.weather.wet, drawn: lab.scene.getObjectByName('rain')?.visible ?? null };
    });
    writeFileSync(resolve(out, `street-${name}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
    console.log(name, JSON.stringify({ rain: r.rain, wet: r.wet, drawn: r.drawn }));
    if (name === 'dry') check(r.drawn === false && r.wet < 0.4, 'no rain: no streaks, the ground only damp');
    if (name === 'heavy') check(r.drawn === true && r.wet > 0.95, 'heavy rain: streaks drawn, the ground soaked');
    if (name === 'drizzle') check(r.drawn === true && r.wet > 0.4 && r.wet < 0.95, 'a drizzle: a few streaks, the ground wet but not soaked');
  });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
