/**
 * Deterministic still from the Camera Lab.
 *   node tools/perf/labshot.mjs <out.png> [--pose 0] [--fog medium] [--mode lab|raw] [--cam documentary|bodycam] [--intensity 60]
 *        [--preset low|medium|high] [--creature 40] [--fx off] [--gpu dgpu|igpu] [--w 1920 --h 1080] [--t 12]
 * Prints luma/saturation stats of the frame and any console errors.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0] ?? 'perf-results/lab.png');
mkdirSync(dirname(out), { recursive: true });
const pre = opt('--pre', null);
const o = { pose: +opt('--pose', 0), fog: opt('--fog', 'medium'), mode: opt('--mode', 'lab'), cam: opt('--cam', 'documentary'), intensity: +opt('--intensity', 60), preset: opt('--preset', 'high'), creature: opt('--creature', null), fx: opt('--fx', 'on'), t: +opt('--t', 12), flash: opt('--flash', 'on'), pre };

const res = await withPage({ gpu: opt('--gpu', 'dgpu'), width: +opt('--w', 1920), height: +opt('--h', 1080), query: `?nogui&nohud&fresh&preset=${o.preset}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate((o) => {
    const L = window.__lab, app = L.app;
    app.settings.camera.preset = o.cam; app.settings.camera.intensity = o.intensity;
    if (o.fx === 'off') app.settings.camera.intensity = 0;
    app.mode = o.mode; app.setFog(o.fog); app.setPose(o.pose);
    app.lab.flashlight.setOn(o.flash === 'on');
    if (o.creature) { app.lab.standIn.group.visible = true; app.lab.standIn.place(0.6, app.lab.camera.position.z - Number(o.creature)); }
    app.applyAll();
    if (o.pre) { try { new Function('app', 'L', o.pre)(app, L); } catch (e) { console.error('pre failed', e); } }
    return { stats: L.stats(), gpu: L.gpu, info: L.info() };
  }, o);
  await page.waitForTimeout(600);
  await page.screenshot({ path: out });
  return { ...r, messages };
});
const s = res.stats;
console.log(`GPU: ${res.gpu}`);
console.log(`saved ${out}`);
console.log(`stats: meanLuma ${s.meanLuma.toFixed(3)} · sat ${s.meanSat.toFixed(3)} · p5 ${s.p5.toFixed(3)} · p50 ${s.p50.toFixed(3)} · p95 ${s.p95.toFixed(3)} · crushed(<8%) ${s.crushedPct.toFixed(1)}% · clipped(>95%) ${s.clippedPct.toFixed(1)}%`);
console.log(`scene: ${JSON.stringify(res.info)}`);
console.log(res.messages.length ? 'console:\n  ' + res.messages.slice(0, 12).join('\n  ') : 'console: clean');
