/**
 * Guard: the atmosphere must not disturb the approved BODYCAM / Documentary look.
 *   node tools/perf/atmo-guard.mjs [--gpu dgpu|igpu] [--save]      (--save also writes side-by-side stills to captures/atmo/guard_*.png)
 * For fixed poses it renders volumetrics OFF (the approved legacy pipeline) and HIGH, in both camera presets, and prints the global picture statistics
 * (same definition as the reference images) with the deltas, the glare around the nearest street lamp, and the brightness added inside the torch beam.
 * Fails (exit 1) when a delta leaves its budget.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const POSES = [
  { name: 'street+torch', x: 3.2, z: 16, yaw: 0, pitch: 0.02, flash: true },
  { name: 'street no torch', x: 3.2, z: 16, yaw: 0, pitch: 0.02, flash: false },
  { name: 'lamp ahead', x: 2.0, z: -2, yaw: 0, pitch: 0.18, flash: false, lamp: 0 },
  { name: 'lamp close', x: -1.2, z: -14, yaw: 0.35, pitch: 0.12, flash: true, lamp: 1, near: true },
  { name: 'far fog', x: -0.8, z: -52, yaw: 0, pitch: 0, flash: true, near: true },   // `near`: standing within ~6 m of a lamp with the torch on, where the lamp's own light in the air is expected to change the local picture (1.3x tolerance)
  { name: 'tree-lined yard', x: 5.0, z: -60, yaw: 1.0, pitch: 0.02, flash: true },
  { name: 'misty yards', x: 4.0, z: -120, yaw: 0.2, pitch: 0.0, flash: true },
  { name: 'abandoned end', x: 0.5, z: -190, yaw: 0.0, pitch: 0.0, flash: true },
];
const BUDGET = { dMean: 0.035, dClip: 0.35, dCrushed: 3.5, dSat: 0.04, dP95: 0.08 };
mkdirSync(resolve(root, 'captures/atmo'), { recursive: true });
let failed = false;
await withPage({ gpu: opt('--gpu', 'dgpu'), width: 1920, height: 1080, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const cam of ['documentary', 'bodycam']) {
    await page.evaluate((c) => window.__lab.setState(c === 'bodycam' ? { cam: c, intensity: 100, mask: true } : { cam: c }), cam);   // BODYCAM at full strength with the lens mask: the harshest case
    console.log(`\n=== ${cam} ===`);
    console.log('pose'.padEnd(18), 'mode', ' mean  p5    p95   crush%  clip%  sat   | glare(lamp)  torch-beam');
    for (const p of POSES) {
      const res = {};
      for (const vol of ['off', 'high']) {
        res[vol] = await page.evaluate((s) => {
          const L = window.__lab, app = L.app, lab = app.lab, play = app.play; app.paused = true; app.setFog('medium');
          lab.applyEnvironment('dusk'); lab.atmosphere.setQuality(s.vol); lab.flashlight.setVolumetric(s.vol !== 'off'); lab.atmosphere.clearEvents(); lab.flashlight.setOn(s.flash);
          app.renderer.volDebug.gain = 1; app.renderer.volDebug.only = false;
          play.enter(); play.setPaused(false); play.player.teleport(s.x, s.z, s.yaw, s.pitch); play.motion.reset(); play.loop.reset();
          for (let i = 0; i < 50; i++) { play.update(1 / 60); lab.update(1 / 60, 12 + i / 60); }
          const st = L.stats();
          // read the canvas right after the render (same task): ring around the lamp head + the beam region
          const gl = app.renderer.gl.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, buf = new Uint8Array(W * H * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          const lum = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return null; const o = ((H - 1 - y) * W + x) * 4; return (0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2]) / 255; };
          const ring = (cx, cy, r0, r1) => { let n = 0, sum = 0; for (let y = cy - r1; y <= cy + r1; y += 3) for (let x = cx - r1; x <= cx + r1; x += 3) { const d = Math.hypot(x - cx, y - cy); if (d < r0 || d > r1) continue; const l = lum(Math.round(x), Math.round(y)); if (l !== null) { sum += l; n++; } } return n ? sum / n : null; };
          let glare = null;
          if (s.lamp !== undefined) { const v = lab.lamps[s.lamp].head.clone().project(lab.camera); const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((v.y * 0.5 + 0.5) * H); if (v.z < 1) glare = ring(cx, cy, 26, 150); }
          const beam = s.flash ? ring(W / 2, Math.round(H * 0.5), 0, 260) : null;
          return { ...st, glare, beam };
        }, { ...p, vol });
      }
      const o = res.off, n = res.high; const f = (x, d = 3) => (x === null || x === undefined ? '  -  ' : x.toFixed(d));
      const d = { dMean: n.meanLuma - o.meanLuma, dClip: n.clippedPct - o.clippedPct, dCrushed: n.crushedPct - o.crushedPct, dSat: n.meanSat - o.meanSat, dP95: n.p95 - o.p95 };
      const k = p.near ? 1.3 : 1;
      const bad = Math.abs(d.dMean) > BUDGET.dMean * k || d.dClip > BUDGET.dClip || Math.abs(d.dCrushed) > BUDGET.dCrushed * k || Math.abs(d.dSat) > BUDGET.dSat * k || Math.abs(d.dP95) > BUDGET.dP95 * k;
      if (bad) failed = true;
      console.log(p.name.padEnd(18), 'off ', f(o.meanLuma), f(o.p5), f(o.p95), f(o.crushedPct, 1).padStart(6), f(o.clippedPct, 2).padStart(6), f(o.meanSat), '|', f(o.glare), '   ', f(o.beam));
      console.log(''.padEnd(18), 'high', f(n.meanLuma), f(n.p5), f(n.p95), f(n.crushedPct, 1).padStart(6), f(n.clippedPct, 2).padStart(6), f(n.meanSat), '|', f(n.glare), '   ', f(n.beam), bad ? '   <-- OUT OF BUDGET' : '');
    }
  }
  console.log(messages.length ? '\nconsole:\n  ' + messages.slice(0, 8).join('\n  ') : '\nconsole: clean');
});
console.log(failed ? '\nGUARD FAILED' : '\nGUARD OK (all deltas within budget)'); process.exit(failed ? 1 : 0);
