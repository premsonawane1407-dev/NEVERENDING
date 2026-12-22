/** Which world caches grow while exploring?  PERF_PORT=5191 node tools/city/memprobe.mjs [--len 800] [--step 10] */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? +a[i + 1] : d; }; const len = opt('--len', 800), step = opt('--step', 10);
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const res = await page.evaluate(([len, step]) => {
    const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn, w = city.world; app.paused = true;
    // approximate retained size of an object graph: typed arrays by byteLength, 8 B per number, 24 B per object/array slot, strings by length
    const size = (root, seen = new Set()) => { let n = 0; const st = [root]; while (st.length) { const o = st.pop(); if (o === null || typeof o !== 'object' || seen.has(o)) { if (typeof o === 'number') n += 8; continue; } seen.add(o);
      if (ArrayBuffer.isView(o)) { n += o.byteLength; continue; } if (o instanceof Map) { n += 40 * o.size; for (const [k, v] of o) { st.push(k); st.push(v); } continue; } if (o instanceof Set) { n += 24 * o.size; for (const v of o) st.push(v); continue; }
      if (o.isObject3D || o.isBufferGeometry || o.isMaterial || o.isTexture) continue; if (Array.isArray(o)) { n += 8 * o.length; for (const v of o) st.push(v); continue; } for (const k of Object.keys(o)) { n += 16; const v = o[k]; if (typeof v === 'number') n += 8; else if (typeof v === 'string') n += v.length; else if (v && typeof v === 'object') st.push(v); } } return n; };
    const parts = () => { const out = {}; const grab = (name, obj) => { if (obj) out[name] = +(size(obj) / 1048576).toFixed(1); };
      grab('world.ctxs', w.ctxs); grab('net.cells', w.net?.cells); grab('net.edgeCache', w.net?.edgeCache); grab('net.nodeCache', w.net?.nodeCache); grab('net.linkCache', w.net?.linkCache); grab('index.cells', w.index?.cells); grab('index.edges', w.index?.edges);
      grab('land.cache', w.land?.cache); grab('roads.edges', w.roads?.edges); grab('roads.nodes', w.roads?.nodes); grab('roads.heights', w.roads?.heights); grab('streamer.recs.colliders', [...city.recs.values()].map((r) => r.colliders)); return out; };
    const names = Object.keys(w); const before = parts(); const dx = -Math.sin(0.5), dz = -Math.cos(0.5); let x = sp.x, z = sp.z, t = 0;
    for (let i = 0; i < len / step; i++) { lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); for (let k = 0; k < 30; k++) lab.update(1 / 60, (t += 1 / 60)); x += dx * step; z += dz * step; }
    while (city.stats.queued > 0) city.update(x, z, 50); if (typeof gc === 'function') gc();
    return { fields: names, before, after: parts(), ctxs: w.ctxs?.size, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) : null };
  }, [len, step]);
  console.log(JSON.stringify(res, null, 1)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
