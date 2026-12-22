/** Heap snapshot histogram diff between lap 1 and lap 3 of a render-while-streaming walk.  PERF_PORT=5191 node tools/city/heapdiff.mjs */
import { createWriteStream, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withPage } from '../perf/browser.mjs';
const hist = (file) => { const j = JSON.parse(readFileSync(file, 'utf8')); const f = j.snapshot.meta.node_fields, n = f.length, ti = f.indexOf('type'), ni = f.indexOf('name'), si = f.indexOf('self_size'); const types = j.snapshot.meta.node_types[0]; const m = new Map(); const nodes = j.nodes, strs = j.strings;
  for (let i = 0; i < nodes.length; i += n) { const t = types[nodes[i + ti]]; let name = strs[nodes[i + ni]]; if (t === 'string' || t === 'concatenated string' || t === 'sliced string') name = '(' + t + ')'; else if (t === 'code' || t === 'hidden') name = `(${t}) ${String(name).slice(0, 30)}`; const k = `${t}:${String(name).slice(0, 60)}`; const e = m.get(k) ?? [0, 0]; e[0]++; e[1] += nodes[i + si]; m.set(k, e); } return m; };
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page);
  const lap = () => page.evaluate(() => { const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const dx = -Math.sin(0.5), dz = -Math.cos(0.5);
    for (let i = 0; i < 60; i++) { const k = i < 30 ? i : 59 - i; const x = sp.x + dx * 10 * k, z = sp.z + dz * 10 * k; lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); for (let u = 0; u < 12; u++) city.update(x, z, 5); if (i % 10 === 0) app.still(12); } while (city.stats.queued > 0) city.update(sp.x, sp.z, 50); });
  const snap = async (name) => { await page.evaluate(() => { gc(); gc(); }); const file = join(tmpdir(), name); const out = createWriteStream(file); cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => out.write(e.chunk)); await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); await new Promise((r) => out.end(r)); cdp.removeAllListeners('HeapProfiler.addHeapSnapshotChunk'); return file; };
  await lap(); const fa = await snap('heap_a.json'); await lap(); await lap(); const fb = await snap('heap_b.json');
  const A = hist(fa), B = hist(fb); const rows = []; for (const [k, [c, s]] of B) { const [c0, s0] = A.get(k) ?? [0, 0]; rows.push([k, c - c0, s - s0, s]); } rows.sort((x, y) => y[2] - x[2]);
  let tot = 0; for (const [, , d] of rows) tot += d; console.log(`total growth ${(tot / 1048576).toFixed(1)} MB; top growers (count delta, size delta KB, size now KB):`);
  for (const [k, dc, ds, s] of rows.slice(0, 22)) console.log(k.padEnd(66), String(dc).padStart(8), (ds / 1024).toFixed(0).padStart(9), (s / 1024).toFixed(0).padStart(9));
  unlinkSync(fa); unlinkSync(fb); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
