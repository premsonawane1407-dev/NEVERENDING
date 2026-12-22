/** Sweep light parameters and report both the global lift and the local glare:  node tools/perf/atmo-sweep.mjs  (edit VARIANTS). */
import { withPage } from './browser.mjs';
const POSES = [
  { n: 'far fog', x: -0.8, z: -52, yaw: 0, pitch: 0, flash: false },
  { n: 'abandoned', x: 0.5, z: -190, yaw: 0, pitch: 0, flash: false },
  { n: 'lamp ahead', x: 2.0, z: -2, yaw: 0, pitch: 0.18, flash: false, lamp: 0 },
  { n: 'lamp close', x: -1.2, z: -14, yaw: 0.35, pitch: 0.12, flash: false, lamp: 1 },
];
const S = (scatter, g, b, toe = 0.03, ceil = 0.26) => `app.renderer.volDebug.toe=${toe}; app.renderer.volDebug.ceil=${ceil}; for (const l of lab.atmosphere.lights) if (l.tag==='street') { l.scatter=${scatter}; l.phaseG=${g}; l.backFill=${b}; }`;
const VARIANTS = { 'off': `lab.atmosphere.setQuality('off'); lab.flashlight.setVolumetric(false);`,
  'g.28 b.5 s6 (was)': S(6, 0.28, 0.5), 'g.72 b0 s6': S(6, 0.72, 0), 'g.72 b0 s10': S(10, 0.72, 0), 'g.72 b0 s16': S(16, 0.72, 0), 'g.8 b0 s16': S(16, 0.8, 0), 'g.8 b0 s24': S(24, 0.8, 0) };
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  if (process.argv.includes('--bodycam')) await page.evaluate(() => window.__lab.setState({ cam: 'bodycam' }));
  for (const p of POSES) {
    console.log(`\n${p.n}`);
    for (const [name, js] of Object.entries(VARIANTS)) {
      const r = await page.evaluate(({ p, js }) => {
        const L = window.__lab, app = L.app, lab = app.lab, play = app.play; app.paused = true; app.setFog('medium');
        lab.applyEnvironment('dusk'); lab.atmosphere.setQuality('high'); lab.flashlight.setVolumetric(true); lab.atmosphere.clearEvents(); lab.flashlight.setOn(p.flash);
        app.renderer.volDebug.gain = 1; app.renderer.volDebug.only = false;
        play.enter(); play.setPaused(false); play.player.teleport(p.x, p.z, p.yaw, p.pitch); play.motion.reset(); play.loop.reset();
        new Function('L', 'lab', 'app', js)(L, lab, app);
        for (let i = 0; i < 50; i++) { play.update(1 / 60); lab.update(1 / 60, 12 + i / 60); }
        const st = L.stats();
        const gl = app.renderer.gl.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, buf = new Uint8Array(W * H * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const lum = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return null; const o = ((H - 1 - y) * W + x) * 4; return (0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2]) / 255; };
        const ring = (cx, cy, r0, r1) => { let n = 0, s = 0; for (let y = cy - r1; y <= cy + r1; y += 3) for (let x = cx - r1; x <= cx + r1; x += 3) { const d = Math.hypot(x - cx, y - cy); if (d < r0 || d > r1) continue; const l = lum(Math.round(x), Math.round(y)); if (l !== null) { s += l; n++; } } return n ? s / n : null; };
        let near = null, mid = null;
        if (p.lamp !== undefined) { const v = lab.lamps[p.lamp].head.clone().project(lab.camera); const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((v.y * 0.5 + 0.5) * H); if (v.z < 1) { near = ring(cx, cy, 60, 200); mid = ring(cx, cy, 300, 520); } }
        return { m: st.meanLuma, p5: st.p5, cr: st.crushedPct, near, mid };
      }, { p, js });
      const f = (x) => (x == null ? '  -  ' : x.toFixed(3));
      console.log('  ' + name.padEnd(20), `mean ${f(r.m)} p5 ${f(r.p5)} crush ${r.cr.toFixed(1)}%  | glow near ${f(r.near)} far ${f(r.mid)}`);
    }
  }
});
