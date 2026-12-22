/** Is the heap growth real or collector lag?  3 laps with forced renders; measure immediately and after letting the collector settle.  PERF_PORT=5191 node tools/city/leakprobe2.mjs */
import { withPage } from '../perf/browser.mjs';
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const MODE = process.argv[2] ?? 'city'; const lap = () => page.evaluate((MODE) => { const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const dx = -Math.sin(0.5), dz = -Math.cos(0.5);
    for (let i = 0; i < 60; i++) { const k = i < 30 ? i : 59 - i; const x = sp.x + dx * 10 * k, z = sp.z + dz * 10 * k; lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); for (let u = 0; u < 12; u++) { if (MODE === 'lab') lab.update(1 / 60, (window.__t = (window.__t ?? 0) + 1 / 60)); else city.update(x, z, 5); } if (i % 10 === 0) app.still(12); } while (city.stats.queued > 0) city.update(sp.x, sp.z, 50); }, MODE);
  const mem = (settle) => page.evaluate(async (settle) => { const g = () => { gc(); gc(); }; g(); const a = performance.memory.usedJSHeapSize; if (!settle) return [+(a / 1048576).toFixed(1)]; for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 700)); g(); } return [+(a / 1048576).toFixed(1), +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)]; }, settle);
  const rows = []; for (let l = 1; l <= 4; l++) { await lap(); const quick = await mem(false); const settled = await mem(true); rows.push(`lap ${l}: ${quick[0]} MB right after, ${settled[1]} MB after settling`); }
  console.log(rows.join('\n')); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
