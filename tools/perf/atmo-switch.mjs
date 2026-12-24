/** Stress: cycle the atmosphere quality / environment / vol-debug repeatedly while rendering; fails on any exception or console error. */
import { withPage } from './browser.mjs';
let bad = 0;
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(async () => {
    const L = window.__lab, app = L.app, lab = app.lab, play = app.play; const out = [];
    play.enter(); play.setPaused(false); play.player.teleport(3.2, 16, 0, 0.02); app.paused = true;
    const seq = ['high', 'off', 'low', 'off', 'medium', 'high', 'off', 'high', 'low', 'medium', 'off'];
    for (let k = 0; k < 3; k++) for (const q of seq) {
      for (const env of ['dusk', 'day', 'night', 'blackout']) {
        lab.applyEnvironment(env); lab.atmosphere.setQuality(q); lab.flashlight.setVolumetric(q !== 'off');
        for (let i = 0; i < 3; i++) { play.update(1 / 60); lab.update(1 / 60, 12 + i / 60); }
        const s = L.stats(); out.push(`${q}/${env}: luma ${s.meanLuma.toFixed(2)} active=${lab.atmosphere.volumetricsActive}`);
        if (!(s.meanLuma > (env === 'blackout' ? 0.0001 : env === 'night' ? 0.004 : 0.02) && s.meanLuma < 0.95)) throw new Error(`implausible picture at ${q}/${env}: ${s.meanLuma}`);
      }
    }
    // resize while on, with the depth-texture target
    lab.applyEnvironment('dusk'); lab.atmosphere.setQuality('high');
    return { n: out.length, last: out.slice(-3), depthTex: !!app.renderer.sceneRT?.depthTexture };
  });
  console.log('cycled', r.n, 'configurations; last:', r.last.join(' | '), '| depth texture present at high:', r.depthTex);
  await page.setViewportSize({ width: 900, height: 700 }); await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1500, height: 800 }); await page.waitForTimeout(500);
  const s2 = await page.evaluate(() => window.__lab.stats()); console.log('after resizes: luma', s2.meanLuma.toFixed(3));
  if (messages.length) { bad = 1; console.log('console issues:\n  ' + messages.slice(0, 6).join('\n  ')); } else console.log('console: clean');
});
process.exit(bad);
