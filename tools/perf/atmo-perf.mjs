/**
 * Cost of the atmospheric lighting: the SAME protocol as play-perf.mjs (real play loop, sprint down the sidewalk, scripted look sweep, uncapped),
 * High graphics preset + Bodycam 100 %, changing ONLY the atmosphere quality (off = approved legacy look).
 *   node tools/perf/atmo-perf.mjs --gpu dgpu|igpu [--repeats 3] [--secs 10] [--warm 5] [--env dusk|night]
 * Only valid on AC power without other heavy work running; prints the power state at start/end. Writes perf-results/atmoperf_<gpu>.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const gpu = opt('--gpu', 'dgpu'), repeats = +opt('--repeats', 3), secs = +opt('--secs', 10), warm = +opt('--warm', 5), env = opt('--env', 'dusk');
const ps = (s) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', s], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const onAC = () => ps('(Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus') === '2';
// [label, quality, js run after the setup]. The ablations isolate where the cost is: the ray-march pass, the density field inside every world material, the depth-texture path.
const ALL = [['off', 'off', ''], ['low', 'low', ''], ['medium', 'medium', ''], ['high', 'high', ''],
  ['high: pass skipped', 'high', "Object.defineProperty(app.lab.atmosphere, 'volumetricsActive', { get: () => false, configurable: true });"],
  ['high: no density field', 'high', "app.lab.atmosphere.zones.regions.length = 0; app.lab.atmosphere.zones.base.noise = 0;"]];
const CONFIGS = opt('--only', '') ? ALL.filter((c) => opt('--only', '').split(',').includes(c[0])) : ALL.slice(0, 4);
const results = []; let meta = {};
await withPage({ gpu, dev: true, uncapped: true, query: '?nogui&nohud&fresh', width: 1920, height: 1080 }, async (page, messages, m) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  meta = { gpu, build: 'dev server (unminified)', onACStart: onAC(), renderer: await page.evaluate(() => window.__lab.gpu), browser: m.browserVersion, env };
  console.log(`GPU: ${meta.renderer} | ${m.browserVersion} | AC: ${meta.onACStart}`);
  for (const [label, q, extra] of CONFIGS) {
    const reps = [];
    for (let r = 0; r < repeats; r++) {
      await page.evaluate(async ({ q, env, extra }) => {
        const L = window.__lab, app = L.app, play = app.play;
        window.__stopSweep?.(); play.exit(); play.input.releaseAll();
        await L.setState({ preset: 'high', cam: 'bodycam', intensity: 100, t: 12, mode: 'lab' });
        app.lab.applyEnvironment(env); app.lab.atmosphere.setQuality(q); app.lab.flashlight.setVolumetric(q !== 'off'); if (extra) new Function('app', extra)(app);
        app.lab.frozenTime = null; app.resume();
        app.path.on = false; play.enter(); play.setPaused(false); play.player.teleport(4.4, 40, 0, 0.02); play.motion.reset(); play.loop.reset();
        play.input.injectKey('KeyW', true); play.input.injectKey('ShiftLeft', true);
        let t0 = performance.now(), lastYaw = 0; const sens = play.player.cfg.mouseSensitivity;
        const id = setInterval(() => { const t = (performance.now() - t0) / 1000; const yaw = 0.35 * Math.sin(t * 0.9), pit = 0.05 + 0.08 * Math.sin(t * 0.55); const dyaw = yaw - lastYaw; lastYaw = yaw; play.input.injectMouse(-dyaw / sens, (play.player.pitch - pit) / sens * 0.2); }, 8);
        window.__stopSweep = () => clearInterval(id);
      }, { q, env, extra });
      await page.waitForTimeout(warm * 1000);
      await page.evaluate(() => window.__lab.perfReset());
      await page.waitForTimeout(secs * 1000);
      reps.push(await page.evaluate(() => { const s = window.__lab.perf(); s.vol = window.__lab.app.lab.atmosphere.stats; return s; }));
    }
    await page.evaluate(() => { window.__stopSweep?.(); window.__lab.app.play.exit(); });
    const med = (f) => { const v = reps.map(f).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
    const row = { quality: label, fpsAvg: med((s) => s.fpsAvg), intervalAvg: med((s) => s.intervalMs.avg), p95: med((s) => s.intervalMs.p95), p99: med((s) => s.intervalMs.p99), low1: med((s) => s.intervalMs.low1pct), gpuAvg: reps[0].gpuMs ? med((s) => s.gpuMs?.avg ?? 0) : null, cpuAvg: med((s) => s.cpuMs.avg), calls: med((s) => s.calls), tris: med((s) => s.triangles), spreadFps: [Math.min(...reps.map((s) => s.fpsAvg)), Math.max(...reps.map((s) => s.fpsAvg))], lastVol: reps[reps.length - 1].vol };
    results.push(row);
    console.log(`${label.padEnd(24)} fps ${row.fpsAvg.toFixed(0).padStart(4)} (${row.spreadFps.map((v) => v.toFixed(0)).join('-')}) | frame avg ${row.intervalAvg.toFixed(2)} p95 ${row.p95.toFixed(2)} p99 ${row.p99.toFixed(2)} ms | GPU ${row.gpuAvg == null ? 'n/a' : row.gpuAvg.toFixed(2) + ' ms'} | CPU ${row.cpuAvg.toFixed(2)} ms | calls ${row.calls} | live local lights ${row.lastVol?.liveLocal}`);
  }
  meta.onACEnd = onAC(); meta.messages = messages;
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
mkdirSync(resolve(root, 'perf-results'), { recursive: true });
const file = resolve(root, 'perf-results', `atmoperf_${gpu}.json`);
writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), protocol: { repeats, secsPerRepeat: secs, warmSecs: warm, resolution: '1920x1080', headless: true, uncapped: true, preset: 'high', camera: 'bodycam 100 %' }, meta, results }, null, 2));
console.log('wrote', file, '| AC at end:', meta.onACEnd);
