/**
 * Phase 2 performance: the REAL play loop (fixed-step player, camera motion, hand/torch overlay pass, flashlight) in real time.
 * The player holds W (+Shift) down the sidewalk while a scripted mouse sweeps left/right and up/down (so the beam and lens move).
 * Each config is compared with the Phase 1 Lab auto-walk baseline measured in the same browser session.
 *   node tools/perf/play-perf.mjs --gpu dgpu|igpu [--repeats 3] [--secs 12] [--warm 5] [--prod] [--only name1,name2]
 * Writes perf-results/playperf_<gpu>.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const gpu = opt('--gpu', 'dgpu'), repeats = +opt('--repeats', 3), secs = +opt('--secs', 12), warm = +opt('--warm', 5), prod = a.includes('--prod'), only = opt('--only', '').split(',').filter(Boolean);
const ps = (s) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', s], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const onAC = () => ps('(Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus') === '2';
const CONFIGS = [
  ['lab_baseline_high', 'Phase 1 Lab auto-walk, High (no hand/torch)', { kind: 'lab', preset: 'high' }],
  ['play_walk_high', 'Play: walking, hand + torch, High', { kind: 'play', preset: 'high', sprint: false }],
  ['play_sprint_high', 'Play: sprinting (lens boost), High', { kind: 'play', preset: 'high', sprint: true }],
  ['play_sprint_bodycam_high', 'Play: sprinting, Bodycam 100 %, High', { kind: 'play', preset: 'high', sprint: true, cam: 'bodycam', intensity: 100 }],
  ['play_sprint_medium', 'Play: sprinting, Medium', { kind: 'play', preset: 'medium', sprint: true }],
  ['play_sprint_low', 'Play: sprinting, Low', { kind: 'play', preset: 'low', sprint: true }],
];
const results = []; let meta = {};
await withPage({ gpu, dev: !prod, uncapped: true, query: '?nogui&nohud&fresh', width: 1920, height: 1080 }, async (page, messages, m) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  meta = { gpu, build: prod ? 'production (vite build + preview)' : 'dev server (unminified)', onACStart: onAC(), renderer: await page.evaluate(() => window.__lab.gpu), browser: m.browserVersion };
  console.log(`GPU: ${meta.renderer} | ${m.browserVersion} | AC: ${meta.onACStart}`);
  for (const [name, desc, st] of CONFIGS) {
    if (only.length && !only.includes(name)) continue;
    const reps = [];
    for (let r = 0; r < repeats; r++) {
      await page.evaluate(async (s) => {
        const L = window.__lab, app = L.app, play = app.play;
        window.__stopSweep?.(); play.exit(); play.input.releaseAll();
        await L.setState({ preset: s.preset, cam: s.cam ?? 'documentary', intensity: s.intensity ?? 60, t: 12, mode: 'lab' });
        app.lab.frozenTime = null; app.resume();
        if (s.kind === 'lab') { app.path.on = true; return; }
        app.path.on = false; play.enter(); play.setPaused(false); play.player.teleport(4.4, 40, 0, 0.02); play.motion.reset(); play.loop.reset();
        play.input.injectKey('KeyW', true); play.input.injectKey('ShiftLeft', !!s.sprint);
        // scripted look: slow sweep so the beam, lens and view-model lag all work; yaw stays near 0 so the walk stays on the sidewalk
        let t0 = performance.now(), lastYaw = 0; const sens = play.player.cfg.mouseSensitivity;
        const id = setInterval(() => { const t = (performance.now() - t0) / 1000; const yaw = 0.35 * Math.sin(t * 0.9), pit = 0.05 + 0.08 * Math.sin(t * 0.55); const dyaw = yaw - lastYaw; lastYaw = yaw; play.input.injectMouse(-dyaw / sens, (play.player.pitch - pit) / sens * 0.2); }, 8);
        window.__stopSweep = () => clearInterval(id);
      }, st);
      await page.waitForTimeout(warm * 1000);
      await page.evaluate(() => window.__lab.perfReset());
      await page.waitForTimeout(secs * 1000);
      const snap = await page.evaluate(() => { const s = window.__lab.perf(); const p = window.__lab.app.play; s.playZ = p.active ? p.player.z : null; return s; });
      reps.push(snap);
    }
    await page.evaluate(() => { window.__stopSweep?.(); window.__lab.app.play.exit(); });
    const med = (f) => { const v = reps.map(f).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
    const row = { name, desc, state: st, fpsAvg: med((s) => s.fpsAvg), intervalAvg: med((s) => s.intervalMs.avg), p50: med((s) => s.intervalMs.p50), p95: med((s) => s.intervalMs.p95), p99: med((s) => s.intervalMs.p99), low1: med((s) => s.intervalMs.low1pct), gpuAvg: reps[0].gpuMs ? med((s) => s.gpuMs?.avg ?? 0) : null, cpuAvg: med((s) => s.cpuMs.avg), calls: med((s) => s.calls), tris: med((s) => s.triangles), spreadFps: [Math.min(...reps.map((s) => s.fpsAvg)), Math.max(...reps.map((s) => s.fpsAvg))], endZ: reps.map((s) => s.playZ), frames: reps.map((s) => s.frames) };
    results.push(row);
    console.log(`${name.padEnd(26)} fps ${row.fpsAvg.toFixed(0).padStart(4)} (${row.spreadFps.map((v) => v.toFixed(0)).join('-')}) | frame avg ${row.intervalAvg.toFixed(2)} p95 ${row.p95.toFixed(2)} p99 ${row.p99.toFixed(2)} ms | GPU ${row.gpuAvg == null ? 'n/a' : row.gpuAvg.toFixed(2)} | CPU ${row.cpuAvg.toFixed(2)} | calls ${row.calls} | tris ${(row.tris / 1000).toFixed(0)}k | endZ ${row.endZ.map((z) => z == null ? '-' : z.toFixed(0)).join('/')}`);
  }
  meta.onACEnd = onAC(); meta.messages = messages;
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
mkdirSync(resolve(root, 'perf-results'), { recursive: true });
const file = resolve(root, 'perf-results', `playperf_${gpu}${only.length ? '_partial' : ''}.json`);
writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), protocol: { repeats, secsPerRepeat: secs, warmSecs: warm, resolution: '1920x1080', headless: true, uncapped: true }, meta, results }, null, 2));
console.log('wrote', file, '| AC at end:', meta.onACEnd);
