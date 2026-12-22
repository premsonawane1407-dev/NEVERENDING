/** Per-frame intervals while sprinting (same setup as atmo-perf): node tools/perf/atmo-frames.mjs [--q high] [--gpu dgpu] -> prints spike positions */
import { withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
await withPage({ gpu: opt('--gpu', 'dgpu'), dev: true, uncapped: true, query: '?nogui&nohud&fresh', width: 1920, height: 1080 }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(async (q) => {
    const L = window.__lab, app = L.app, play = app.play;
    await L.setState({ preset: 'high', cam: 'bodycam', intensity: 100, t: 12, mode: 'lab' });
    app.lab.applyEnvironment('dusk'); app.lab.atmosphere.setQuality(q); app.lab.flashlight.setVolumetric(q !== 'off');
    app.lab.frozenTime = null; app.resume(); app.path.on = false; play.enter(); play.setPaused(false); play.player.teleport(4.4, 40, 0, 0.02); play.motion.reset(); play.loop.reset();
    play.input.injectKey('KeyW', true); play.input.injectKey('ShiftLeft', true);
    const t0 = performance.now(), sens = play.player.cfg.mouseSensitivity; let lastYaw = 0;
    const id = setInterval(() => { const t = (performance.now() - t0) / 1000; const yaw = 0.35 * Math.sin(t * 0.9), pit = 0.05 + 0.08 * Math.sin(t * 0.55); const dyaw = yaw - lastYaw; lastYaw = yaw; play.input.injectMouse(-dyaw / sens, (play.player.pitch - pit) / sens * 0.2); }, 8);
    await new Promise((r) => setTimeout(r, 4000));
    const d = []; let last = performance.now(); const zs = [];
    await new Promise((res) => { const f = () => { const n = performance.now(); d.push(n - last); zs.push(play.player.z); last = n; if (d.length < 900) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    clearInterval(id); play.exit();
    return { d, zs, vol: app.lab.atmosphere.stats };
  }, opt('--q', 'high'));
  const s = [...r.d].sort((x, y) => x - y); console.log('frames', r.d.length, 'p50', s[450].toFixed(1), 'p95', s[855].toFixed(1), 'p99', s[891].toFixed(1), 'max', s[899].toFixed(1));
  const spikes = []; r.d.forEach((v, i) => { if (v > 18) spikes.push(`#${i} ${v.toFixed(0)}ms z=${r.zs[i].toFixed(1)}`); }); console.log('spikes >18 ms:', spikes.length, spikes.slice(0, 40).join(' | '));
});
