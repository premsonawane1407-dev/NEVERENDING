/**
 * Performance capture for the Camera Lab. MEASURED numbers only; each config runs an auto-walk along the street.
 * Per config: warm-up (shader compile + texture upload excluded), then N repeats of a fixed-length capture.
 * Metrics per repeat: frame-interval avg/p50/p95/p99 and 1%-low FPS, GPU ms (EXT_disjoint_timer_query_webgl2), CPU JS ms,
 * draw calls and triangles (scene incl. shadow pass; whole frame incl. post), geometries/textures, JS heap start->end.
 *   node tools/perf/capture.mjs --gpu dgpu|igpu [--repeats 3] [--secs 15] [--warm 6] [--only name,name] [--headed]
 * Uncapped: Chromium is launched with --disable-frame-rate-limit --disable-gpu-vsync so frame times are not pinned to 16.7 ms.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const gpu = opt('--gpu', 'dgpu'); const repeats = +opt('--repeats', 3); const secs = +opt('--secs', 15); const warm = +opt('--warm', 6);
const only = opt('--only', null)?.split(',');
const prod = a.includes('--prod');
/** Power + GPU clock context. Results taken on battery or at throttled clocks are NOT Tier A/B numbers; this makes that visible in the data. */
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const ps = (script) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const power = () => { const b = ps('$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { "$($b.BatteryStatus),$($b.EstimatedChargeRemaining)" }'); const plan = ps('(powercfg /getactivescheme)'); const [st, ch] = (b ?? ',').split(','); return { onAC: st === '2', batteryStatus: st ? Number(st) : null, chargePct: ch ? Number(ch) : null, plan: plan ? plan.replace(/^.*\\((.*)\\).*$/, '$1') : null }; };
const smi = () => { const o = sh('"C:\\Windows\\System32\\nvidia-smi.exe" --query-gpu=clocks.gr,clocks.max.gr,power.draw,temperature.gpu,clocks_throttle_reasons.active --format=csv,noheader,nounits'); if (!o) return null; const [gr, max, pw, t, th] = o.split(',').map((x) => x.trim()); return { clockMHz: +gr, maxClockMHz: +max, powerW: +pw, tempC: +t, throttleMask: th }; };
const CONFIGS = [
  ['raw_high', 'Raw render (no post), High scene', { mode: 'raw', preset: 'high' }],
  ['lab_fxoff_high', 'Lab chain, lens FX off (tonemap+exposure only), High', { preset: 'high', cam: 'documentary', intensity: 0 }],
  ['lab_doc60_high', 'Lab chain, Documentary 60% (default look), High', { preset: 'high', cam: 'documentary', intensity: 60 }],
  ['lab_doc100_high', 'Lab chain, Documentary 100%, High', { preset: 'high', cam: 'documentary', intensity: 100 }],
  ['lab_body100_high', 'Lab chain, Bodycam 100% (largest overscan), High', { preset: 'high', cam: 'bodycam', intensity: 100 }],
  ['lab_doc60_noAA', 'Documentary 60%, High but anti-aliasing OFF', { preset: 'high', cam: 'documentary', intensity: 60, aa: 'off' }],
  ['lab_doc60_noAE', 'Documentary 60%, High but auto-exposure OFF', { preset: 'high', cam: 'documentary', intensity: 60, fx: { autoExposure: false } }],
  ['lab_doc60_medium', 'Lab chain, Documentary 60%, Medium preset', { preset: 'medium', cam: 'documentary', intensity: 60 }],
  ['lab_doc60_low', 'Lab chain, Documentary 60%, Low preset', { preset: 'low', cam: 'documentary', intensity: 60 }],
];
const results = [];
let meta = {};
await withPage({ gpu, dev: !prod, uncapped: true, query: '?nogui&nohud&fresh', width: 1920, height: 1080 }, async (page, messages, m) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  meta = { gpu, build: prod ? 'production (vite build + preview)' : 'dev server (unminified)', powerStart: power(), renderer: await page.evaluate(() => window.__lab.gpu), browser: m.browserVersion, scene: await page.evaluate(() => window.__lab.info()) };
  console.log(`GPU: ${meta.renderer} | ${m.browserVersion}`);
  for (const [name, desc, st] of CONFIGS) {
    if (only && !only.includes(name)) continue;
    const reps = [];
    for (let r = 0; r < repeats; r++) {
      await page.evaluate(async (s) => {
        const L = window.__lab, app = L.app;
        await L.setState({ ...s, t: 12 });
        if (s.aa) { app.settings.graphics.antialiasing = s.aa; app.applyAll(); }
        app.lab.frozenTime = null; app.resume(); app.path.on = true;
      }, { ...st });
      await page.waitForTimeout(warm * 1000);
      await page.evaluate(() => { window.__lab.perfReset(); window.__h0 = window.__lab.perf().heapMB; });
      await page.waitForTimeout(secs * 1000);
      const snap = await page.evaluate(() => window.__lab.perf());
      snap.smi = gpu === 'dgpu' ? smi() : null; reps.push(snap);
    }
    const med = (f) => { const v = reps.map(f).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
    const row = {
      name, desc, state: st,
      fpsAvg: med((s) => s.fpsAvg), intervalAvg: med((s) => s.intervalMs.avg), p50: med((s) => s.intervalMs.p50), p95: med((s) => s.intervalMs.p95), p99: med((s) => s.intervalMs.p99), low1: med((s) => s.intervalMs.low1pct),
      over16_7: med((s) => s.intervalMs.over16_7 / Math.max(1, s.frames)) * 100, over33_3: med((s) => s.intervalMs.over33_3 / Math.max(1, s.frames)) * 100,
      cpuAvg: med((s) => s.cpuMs.avg), cpuP95: med((s) => s.cpuMs.p95),
      gpuAvg: reps[0].gpuMs ? med((s) => s.gpuMs?.avg ?? 0) : null, gpuP95: reps[0].gpuMs ? med((s) => s.gpuMs?.p95 ?? 0) : null,
      calls: med((s) => s.calls), tris: med((s) => s.triangles), sceneCalls: med((s) => s.sceneCalls), sceneTris: med((s) => s.sceneTriangles), geometries: med((s) => s.geometries), textures: med((s) => s.textures), programs: med((s) => s.programs),
      smiClockMHz: reps.map((s) => s.smi?.clockMHz ?? null), heapMB: reps.map((s) => s.heapMB), frames: reps.map((s) => s.frames), repeats: reps.length, spreadFps: [Math.min(...reps.map((s) => s.fpsAvg)), Math.max(...reps.map((s) => s.fpsAvg))],
    };
    results.push(row);
    console.log(`${name.padEnd(20)} clk ${row.smiClockMHz.join('/')} MHz | fps ${row.fpsAvg.toFixed(0).padStart(4)} (${row.spreadFps.map((v) => v.toFixed(0)).join('-')}) | frame avg ${row.intervalAvg.toFixed(2)} p95 ${row.p95.toFixed(2)} p99 ${row.p99.toFixed(2)} ms | GPU ${row.gpuAvg == null ? 'n/a' : row.gpuAvg.toFixed(2)} ms | CPU ${row.cpuAvg.toFixed(2)} ms | calls ${row.calls} (scene ${row.sceneCalls}) | tris ${(row.sceneTris / 1000).toFixed(0)}k`);
  }
  meta.powerEnd = power(); meta.messages = messages;
  if (messages.length) console.log('console:\n  ' + messages.slice(0, 8).join('\n  ')); else console.log('console: clean');
});
mkdirSync(resolve(root, 'perf-results'), { recursive: true });
const file = resolve(root, 'perf-results', `perf_${gpu}.json`);
writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), protocol: { repeats, secsPerRepeat: secs, warmSecs: warm, resolution: '1920x1080', dpr: 1, headless: true, uncapped: true, path: 'auto-walk 3.2 m/s along the street' }, meta, results }, null, 2));
console.log('wrote', file);
