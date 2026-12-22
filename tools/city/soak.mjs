/**
 * Streaming soak + ground audit: fly a straight line across the city, building and releasing units with a per-frame budget, and every so often
 *  - compare the ground height the player stands on (surfaceAt) with the ground meshes actually drawn (ray cast straight down onto road / lawn / junction units),
 *  - record units alive, geometries / textures on the GPU, JS heap, colliders, the worst unit build time and one full render's draw calls and triangles.
 *   PERF_PORT=5191 node tools/city/soak.mjs [--len 1500] [--step 10] [--heading 0.5] [--every 100] [--seed 7001] [--budget 12] [--loops N]
 * --loops N walks N out-and-back laps over the same ground: counts must repeat and the heap must stay flat from lap to lap.
 * Every step is its own browser task (like real frames): memory measured inside one long task includes queued WebGL command data and looks like a leak.
 * Not a frame-time test (those need AC power). Exit code 1 if the ground audit finds holes or errors above 0.35 m, or counts / heap keep growing between laps.
 */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? +a[i + 1] : d; };
const o = { len: opt('--len', 1500), step: opt('--step', 10), heading: opt('--heading', 0.5), every: opt('--every', 100), budget: opt('--budget', 12), loops: Math.max(0, opt('--loops', 0)) };
let bad = false;
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city' + (a.includes('--seed') ? '&seed=' + a[a.indexOf('--seed') + 1] : ''), extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate((o) => {
    const L = window.__lab, app = L.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const gl = app.renderer.gl;
    const V3 = lab.camera.position.constructor, rc = lab.downRay, org = new V3(), dir = new V3(0, -1, 0), gs = { y: 0, surface: '' };
    const meshY = (px, pz) => { org.set(px, 300, pz); rc.set(org, dir); const hits = rc.intersectObjects(city.group.children.filter((c) => /^[enc]:/.test(c.name)), true); return hits.length ? hits[0].point.y : null; };
    const fx = -Math.sin(o.heading), fz = -Math.cos(o.heading); const half = Math.round(o.len / o.step), laps = Math.max(1, o.loops), steps = o.loops ? half * 2 * laps : half, per = Math.round(o.every / o.step);
    let x = sp.x, z = sp.z, seed = 12345, t = 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); const worst = []; const audit = { n: 0, holes: 0, sum: 0, over3: 0, over10: 0, over35: 0, max: 0 };
    window.__soak = {
      steps, audit, worst,
      step(i) {
        lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); lab.camera.rotation.set(0, o.heading, 0, 'YXZ');
        for (let k = 0; k < o.budget; k++) lab.update(1 / 60, (t += 1 / 60));
        let row = null;
        if (i % per === 0) {
          while (city.stats.queued > 0) city.update(x, z, 50); city.group.updateMatrixWorld(true);   // units built since the last render still have identity world matrices
          let n = 0; for (let k = 0; k < 60; k++) {
            const px = x + (rnd() - 0.5) * 90, pz = z + (rnd() - 0.5) * 90; lab.ground.sample(px, pz, gs); const m = meshY(px, pz); audit.n++; n++;
            if (m === null) { audit.holes++; if (worst.length < 10) worst.push([+px.toFixed(1), +pz.toFixed(1), 'HOLE', +gs.y.toFixed(2)]); continue; }
            const e = Math.abs(m - gs.y); audit.sum += e; if (e > 0.03) audit.over3++; if (e > 0.35) audit.over35++;
            if (e > 0.10) { audit.over10++; if (worst.length < 10) worst.push([+px.toFixed(1), +pz.toFixed(1), +e.toFixed(3), +gs.y.toFixed(2), +m.toFixed(2), gs.surface]); } if (e > audit.max) audit.max = e;
          }
          while (city.stats.queued > 0) city.update(x, z, 50); app.still(12);
          row = { at: Math.round(i * o.step), ...city.stats, colliders: lab.collision.all.length, geo: gl.info.memory.geometries, tex: gl.info.memory.textures, calls: gl.info.render.calls, tris: gl.info.render.triangles, ground: n };
        }
        const sgn = o.loops && (i % (half * 2)) >= half ? -1 : 1; x += sgn * fx * o.step; z += sgn * fz * o.step; return row;
      },
    };
  }, o);
  const steps = await page.evaluate(() => window.__soak.steps); const rows = [];
  for (let i = 0; i <= steps; i++) {
    const row = await page.evaluate((i) => window.__soak.step(i), i);
    if (row) { await page.waitForTimeout(120); row.heapMB = await page.evaluate(() => { gc(); gc(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(1); }); rows.push(row); }
  }
  const { audit: A, worst } = await page.evaluate(() => ({ audit: window.__soak.audit, worst: window.__soak.worst }));
  console.log('at(m)  edges lots junc chunks woods  colliders   geo  tex  calls   tris  heapMB worstBuild');
  for (const r of rows) console.log(`${String(r.at).padStart(5)}  ${String(r.edges).padStart(5)} ${String(r.lots).padStart(4)} ${String(r.junctions).padStart(4)} ${String(r.chunks).padStart(6)} ${String(r.woods).padStart(5)}  ${String(r.colliders).padStart(9)} ${String(r.geo).padStart(5)} ${String(r.tex).padStart(4)} ${String(r.calls).padStart(6)} ${String(r.tris).padStart(7)} ${String(r.heapMB).padStart(6)}  ${r.worstBuildMs.toFixed(0)} ms`);
  console.log(`ground audit: ${A.n} points, holes ${A.holes}, mean err ${(A.sum / Math.max(1, A.n - A.holes)).toFixed(4)} m, >3 cm ${A.over3}, >10 cm ${A.over10}, >35 cm ${A.over35}, max ${A.max.toFixed(3)} m`);
  if (worst.length) console.log('worst', JSON.stringify(worst));
  let grew = false; if (o.loops > 1) {
    const lapRows = rows.length / o.loops; const at = (lap, k) => rows[Math.round(lap * lapRows) + k]; const from = o.loops > 2 ? 1 : 0;   // first-time texture uploads (models first seen on lap 1) are not growth: compare from the second lap when there are three
    const first = at(from, Math.floor(lapRows / 2)), last = at(o.loops - 1, Math.floor(lapRows / 2));
    grew = !!first && !!last && (last.heapMB > first.heapMB + 25 || last.tex > first.tex + 3 || Math.abs(last.geo - first.geo) > first.geo * 0.15);
    console.log(`lap ${from + 1} vs lap ${o.loops} at the far point: heap ${first?.heapMB} -> ${last?.heapMB} MB, textures ${first?.tex} -> ${last?.tex}, geometries ${first?.geo} -> ${last?.geo}`);
  }
  if (A.holes > 0 || A.over35 > 0 || grew) bad = true; console.log(grew ? 'GROWTH between laps' : 'counts and heap bounded'); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
process.exit(bad ? 1 : 0);
