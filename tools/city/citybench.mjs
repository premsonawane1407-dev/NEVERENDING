/**
 * Real-time frame times of the streamed city (the real play loop: player, camera, hand + torch, flashlight, atmosphere, streaming) while the player
 * walks / sprints along the sidewalks of consecutive streets. Only valid on AC power with nothing else running.
 *   node tools/city/citybench.mjs --gpu dgpu|igpu [--secs 40] [--warm 6] [--preset high] [--runs walk,sprint] [--seed 7001] [--tag name]
 * Writes perf-results/citybench_<gpu>[_tag].json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const gpu = opt('--gpu', 'dgpu'), secs = +opt('--secs', 40), warm = +opt('--warm', 6), preset = opt('--preset', 'high'), runs = opt('--runs', 'walk,sprint').split(','), tag = opt('--tag', ''), seed = opt('--seed', null), hide = opt('--hide', ''), cpuprof = a.includes('--cpuprof'), hitches = a.includes('--hitches'), flash = opt('--flash', 'on'), noshadow = a.includes('--noshadow'), noprog = a.includes('--noprog'), hidenames = opt('--hidenames', '');   // --hidenames tree,pine,coll,g-,pack : switch instanced meshes with these name prefixes off (measuring only)   // --flash off / --noshadow are for measuring only (they change the picture)   // --hide w,l,f : switch whole unit kinds off (w woods, l lots, f furniture, e streets, n junctions, c lawns) to measure what they cost
const ps = (s) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', s], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const onAC = () => ps('(Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus') === '2';
const results = []; let meta = {};
await withPage({ gpu, uncapped: true, query: '?nogui&nohud&fresh&world=city' + (seed ? '&seed=' + seed : '') + (a.includes('--nowarm') ? '&nowarm' : ''), width: 1920, height: 1080 }, async (page, messages, m) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  meta = { gpu, preset, secs, warm, onACStart: onAC(), renderer: await page.evaluate(() => window.__lab.gpu), browser: m.browserVersion, resolution: '1920x1080' };
  console.log(`GPU: ${meta.renderer} | ${m.browserVersion} | AC: ${meta.onACStart} | preset ${preset}`);
  await page.evaluate(async ({ preset, hide, hitches, flash, noshadow, hidenames, noprog }) => {
    const L = window.__lab, app = L.app, lab = app.lab, city = lab.city, world = city.world ?? lab.cityWorld;
    await L.setState({ preset, cam: 'documentary', intensity: 60, t: 12, mode: 'lab' }); app.lab.frozenTime = null; app.resume(); app.lab.flashlight.setOn(flash === 'on'); if (noshadow) app.renderer.gl.shadowMap.enabled = false; if (noprog) lab.city.progressive = false;
    // ---- route: sidewalk of consecutive streets, always taking the straightest continuation at a junction
    const sp = lab.spawn, edges = world.ensure(sp.x - 700, sp.z - 700, sp.x + 700, sp.z + 700); let best = null, bd = 1e9;
    for (const e of edges) for (let k = 0; k < e.n; k += 4) { const d = Math.hypot(e.xs[k] - sp.x, e.zs[k] - sp.z); if (d < bd) { bd = d; best = { e, k }; } }
    const pts = []; let e = best.e, fwd = true, used = 0; const lat = 4.6;
    while (used < 1400 && e) {
      const idx = fwd ? [...Array(e.n).keys()] : [...Array(e.n).keys()].reverse();
      for (const k of idx) { const tx = fwd ? e.tx[k] : -e.tx[k], tz = fwd ? e.tz[k] : -e.tz[k]; pts.push([e.xs[k] + -tz * lat, e.zs[k] + tx * lat, Math.atan2(-tx, -tz)]); }
      used += e.len; const node = fwd ? e.b : e.a; const heading = Math.atan2(fwd ? e.tz[e.n - 1] : -e.tz[0], fwd ? e.tx[e.n - 1] : -e.tx[0]);
      let nextArm = null, bt = 1e9; for (const arm of node.arms) { if (arm.edge === e) continue; let d = Math.abs(((arm.heading - heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (d < bt) { bt = d; nextArm = arm; } }
      if (!nextArm) break; e = nextArm.edge; fwd = nextArm.atStart;
    }
    const seg = []; let acc = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); acc += d; seg.push(acc); }
    window.__route = { pts, seg, total: acc };
    // ---- walker: moves the player along the route every frame (the real update, camera, hand and streaming follow)
    const play = app.play; play.enter(); play.setPaused(false); if (!play.__wrapped) { play.__wrapped = true; const orig = play.update.bind(play);
      play.update = (dt) => { const w = window.__walk; if (w && w.on) { w.s = Math.min(w.s + w.speed * dt, window.__route.total - 1); let lo = 0, hi = seg.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (seg[mid] < w.s) lo = mid + 1; else hi = mid; } const p = pts[lo + 1] ?? pts[lo]; play.player.teleport(p[0], p[1], p[2] + 0.35 * Math.sin(performance.now() / 1400), 0.03 + 0.06 * Math.sin(performance.now() / 900)); const now = performance.now(); if (w.last) w.iv.push(now - w.last); w.last = now; } orig(dt); }; }
    if (hitches) {   // per-frame phase timing, kept only for the slow frames
      const T = { city: 0, plan: 0, build: 0, render: 0, lab: 0, play: 0, builds: [] }; window.__slow = []; let frameStart = 0; const reset = () => { for (const k of Object.keys(T)) if (k !== 'builds') T[k] = 0; T.builds = []; };
      const wrap = (obj, name, key, extra) => { const o = obj[name].bind(obj); obj[name] = (...a) => { const t = performance.now(); const r = o(...a); const d = performance.now() - t; T[key] += d; if (extra) extra(d, a); return r; }; };
      wrap(city, 'update', 'city'); wrap(city, 'plan', 'plan'); wrap(city, 'finish', 'build', (d, a) => T.builds.push([a[0]?.key ?? '?', +d.toFixed(1)])); wrap(app.renderer, 'render', 'render'); wrap(lab, 'update', 'lab'); wrap(play, 'update', 'play');
      const bf = app.renderer.perf.beginFrame.bind(app.renderer.perf); app.renderer.perf.beginFrame = (now) => { if (frameStart && window.__walk?.on && window.__recordSlow) { const iv = now - frameStart; if (iv > 28) window.__slow.push({ iv: +iv.toFixed(1), at: +(window.__walk.s).toFixed(0), city: +T.city.toFixed(1), tick: +Math.max(0, T.city - T.plan - T.build).toFixed(1), plan: +T.plan.toFixed(1), build: +T.build.toFixed(1), builds: T.builds.slice(0, 3), render: +T.render.toFixed(1), lab: +T.lab.toFixed(1), play: +T.play.toFixed(1) }); } frameStart = now; reset(); bf(now); };
    }
    if (hidenames) { const pre = hidenames.split(','); setInterval(() => lab.city.group.traverse((o) => { if (o.isInstancedMesh && o.name && pre.some((q) => o.name.startsWith(q))) o.visible = false; }), 150); }
    if (hide) { const kinds = hide.split(','); setInterval(() => { for (const c of lab.city.group.children) c.visible = !kinds.includes((c.name || '')[0]) || !/^[elfncw]:/.test(c.name || ''); }, 200); }
  }, { preset, hide, hitches, flash, noshadow, hidenames, noprog });
  console.log('route length', Math.round(await page.evaluate(() => window.__route.total)), 'm');
  for (const kind of runs) {
    await page.evaluate((kind) => { const play = window.__lab.app.play; window.__walk = { on: true, s: 0, speed: kind === 'sprint' ? play.player.sprintSpeed : play.player.cfg.walkSpeed, iv: [], last: 0 }; play.motion.reset(); }, kind);
    await page.waitForTimeout(warm * 1000);
    await page.evaluate(() => { window.__recordSlow = true; window.__slow = []; window.__lab.perfReset(); window.__walk.iv = []; window.__walk.last = 0; window.__lab.app.lab.city.stats.worstBuildMs = 0; window.__lab.app.lab.city.stats.worstSliceMs = 0; window.__samples = []; window.__sampler = setInterval(() => { const c = window.__lab.app.renderer.perf.sceneCounts?.(); const st = window.__lab.app.lab.city.stats; window.__samples.push({ progs: window.__lab.app.renderer.gl.info.programs?.length ?? null, calls: c?.calls ?? null, tris: c?.triangles ?? null, queued: st.queued, units: st.edges + st.lots + st.junctions + st.chunks + st.woods }); }, 500); });
    let cdp = null; if (cpuprof) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 400 }); await cdp.send('Profiler.start'); }
    await page.waitForTimeout(secs * 1000);
    if (cdp) { const { profile } = await cdp.send('Profiler.stop'); const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n])); const dt = profile.timeDeltas; let total = 0;
      profile.samples.forEach((id, i) => { const n = byId.get(id), t = (dt[i] ?? 0) / 1000; total += t; const cf = n.callFrame, file = (cf.url || '').replace(/^.*\/(node_modules\/[^/]+|src\/[^?]*|tools\/[^?]*).*$/, '$1') || '(native)', key = (cf.functionName || '(anon)') + '  ' + file + ':' + cf.lineNumber; self.set(key, (self.get(key) ?? 0) + t); });
      const bucket = new Map(); for (const [k, v] of self) { const b = /node_modules\/three/.test(k) ? 'three.js' : /src\//.test(k) ? 'our src' : /\(idle\)/.test(k) ? 'idle' : /\(program\)|\(garbage/.test(k) ? 'program/gc' : 'other/native'; bucket.set(b, (bucket.get(b) ?? 0) + v); }
      console.log('\nCPU profile over ' + secs + ' s (self time, ms per second of walking):'); for (const [b, v] of [...bucket].sort((x, y) => y[1] - x[1])) console.log('  ' + b.padEnd(14) + (v / secs).toFixed(0).padStart(6) + ' ms/s');
      for (const [k, v] of [...self].sort((x, y) => y[1] - x[1]).slice(0, 32)) console.log('  ' + (v / secs).toFixed(1).padStart(7) + ' ms/s  ' + k.slice(0, 120)); }
    const snap = await page.evaluate(() => { clearInterval(window.__sampler); const s = window.__lab.perf(), w = window.__walk; const iv = w.iv.slice().sort((x, y) => x - y); const pct = (p) => iv[Math.min(iv.length - 1, Math.floor(iv.length * p))] ?? 0;
      s.walk = { meters: Math.round(w.s), frames: iv.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: iv[iv.length - 1] ?? 0, over50: iv.filter((v) => v > 50).length, over100: iv.filter((v) => v > 100).length };
      s.samples = window.__samples; s.worstBuildMs = window.__lab.app.lab.city.stats.worstBuildMs; s.worstSliceMs = window.__lab.app.lab.city.stats.worstSliceMs; s.worstSliceKey = window.__lab.app.lab.city.stats.worstSliceKey; w.on = false; return s; });
    if (hitches) { const slow = await page.evaluate(() => { window.__recordSlow = false; return window.__slow; }); console.log(`slow frames (> 28 ms): ${slow.length}`); for (const f of slow.sort((x, y) => y.iv - x.iv).slice(0, 14)) console.log('  ' + JSON.stringify(f)); }
    const callsAvg = snap.samples.filter((x) => x.calls != null).reduce((q, x, _, arr) => q + x.calls / arr.length, 0), trisAvg = snap.samples.filter((x) => x.tris != null).reduce((q, x, _, arr) => q + x.tris / arr.length, 0);
    const pr = snap.samples.map((x) => x.progs).filter((x) => x != null); const row = { kind, ...snap, callsAvg, trisAvg, programs: { first: pr[0], last: pr[pr.length - 1] } }; delete row.samples; results.push(row);
    console.log(`${(kind + (hide ? ' -' + hide : '')).padEnd(12)} ${snap.walk.meters} m | fps ${snap.fpsAvg.toFixed(0)} | frame avg ${snap.intervalMs.avg.toFixed(2)} p95 ${snap.intervalMs.p95.toFixed(2)} p99 ${snap.intervalMs.p99.toFixed(2)} ms, >16.7: ${snap.intervalMs.over16_7}, >33: ${snap.intervalMs.over33_3}, >50: ${snap.walk.over50}, max ${snap.walk.max.toFixed(0)} | CPU(JS) avg ${snap.cpuMs.avg.toFixed(2)} p95 ${snap.cpuMs.p95.toFixed(2)} | GPU ${snap.gpuMs ? snap.gpuMs.avg.toFixed(2) + " (p95 " + snap.gpuMs.p95.toFixed(2) + ", max " + snap.gpuMs.max.toFixed(0) + ")" : "n/a"} | calls ${callsAvg.toFixed(0)} tris ${(trisAvg / 1e6).toFixed(2)} M | worst build slice ${snap.worstSliceMs.toFixed(0)} ms [${snap.worstSliceKey}] (whole unit ${snap.worstBuildMs.toFixed(0)}) | programs ${row.programs.first} -> ${row.programs.last}`);
  }
  meta.onACEnd = onAC(); meta.messages = messages; console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
mkdirSync(resolve(root, 'perf-results'), { recursive: true });
const file = resolve(root, 'perf-results', `citybench_${gpu}${tag ? '_' + tag : ''}.json`); writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), meta, results }, null, 2)); console.log('wrote', file, '| AC at end:', meta.onACEnd);
