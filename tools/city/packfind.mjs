/** Where the downloaded prop pieces and cars landed: PERF_PORT=5192 node tools/city/packfind.mjs [--radius 300] [--only dumpster,hoop,car:wreck] [--n 6] */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const radius = +opt('--radius', 300), only = opt('--only', '').split(',').filter(Boolean), n = +opt('--n', 6);
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const res = await page.evaluate(({ radius }) => {
    const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const out = {}; const seen = new Set();
    for (let gx = -radius; gx <= radius; gx += 90) for (let gz = -radius; gz <= radius; gz += 90) {
      city.preload(sp.x + gx, sp.z + gz); city.group.updateMatrixWorld(true);
      city.group.traverse((o) => { if (!o.isInstancedMesh || !/^(pack|car|pine|coll|g-[a-z_]+):/.test(o.name)) return; const m = new o.matrix.constructor(), v = new (o.position.constructor)(); const root = o.parent;
        for (let i = 0; i < o.instanceMatrix.count; i++) { o.getMatrixAt(i, m); v.setFromMatrixPosition(m); v.add(root.position); const key = o.name + '|' + v.x.toFixed(1) + '|' + v.z.toFixed(1); if (seen.has(key)) continue; seen.add(key); (out[o.name] ??= []).push([+v.x.toFixed(1), +v.z.toFixed(1)]); } });
    }
    return { sp: [sp.x, sp.z], out };
  }, { radius });
  const names = Object.keys(res.out).filter((k) => !only.length || only.some((o) => k.includes(o))).sort();
  for (const k of names) { const l = res.out[k].map((p) => ({ p, d: Math.hypot(p[0] - res.sp[0], p[1] - res.sp[1]) })).sort((x, y) => x.d - y.d); console.log(k.padEnd(18), String(l.length).padStart(4), 'nearest', l.slice(0, n).map((e) => `(${e.p[0]},${e.p[1]})`).join(' ')); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
