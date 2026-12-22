/**
 * Which activity makes the JS heap grow when walking out and back over the same ground?  Each variant does 3 laps (300 m out, 300 m back) and
 * prints the heap (after gc) at the end of each lap; a leak shows as growth lap over lap.    PERF_PORT=5191 node tools/city/leakprobe.mjs [A,B,C,D]
 *   A = lab.update only   B = city.update only + a forced render every 100 m   C = lab.update + render   D = city.update only
 */
import { withPage } from '../perf/browser.mjs';
const variants = (process.argv[2] ?? 'D,A,B,C').split(',');
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  for (const v of variants) {
    const res = await page.evaluate((v) => {
      const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const mb = () => { gc(); gc(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(1); };
      const dx = -Math.sin(0.5), dz = -Math.cos(0.5); let t = 0; const laps = []; const start = mb();
      for (let lap = 0; lap < 3; lap++) {
        for (let i = 0; i < 60; i++) { const k = i < 30 ? i : 59 - i; const x = sp.x + dx * 10 * k, z = sp.z + dz * 10 * k; lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z);
          if (v === 'A' || v === 'C') for (let u = 0; u < 12; u++) lab.update(1 / 60, (t += 1 / 60)); else for (let u = 0; u < 12; u++) city.update(x, z, 5);
          if ((v === 'B' || v === 'C') && i % 10 === 0) app.still(12); }
        while (city.stats.queued > 0) city.update(sp.x, sp.z, 50); laps.push(mb());
      } return { start, laps };
    }, v);
    console.log(`variant ${v}: start ${res.start} MB, after laps ${res.laps.join(' -> ')} MB`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
