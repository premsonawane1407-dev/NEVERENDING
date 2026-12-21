/**
 * End-to-end checks of the Camera Lab in a real browser (Edge). Exit code 1 if any check fails.
 *   node tools/perf/e2e.mjs [--gpu dgpu|igpu]
 * Checks: boot + clean console · determinism of stills · every lens effect changes pixels · raw vs lab differ ·
 * auto-exposure adapts gradually (not instantly) · settings persist across reload · render scale applies ·
 * stand-in LOD switching respects distance and the LOD-distance setting · no WebGL errors.
 */
import { withPage } from './browser.mjs';

const gpu = process.argv.includes('--igpu') ? 'igpu' : (process.argv[process.argv.indexOf('--gpu') + 1] ?? 'dgpu');
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

await withPage({ gpu, query: '?nogui&nohud&fresh', width: 1280, height: 720 }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  // In-page helpers: render a deterministic still and hash the actual framebuffer pixels (same task as the render).
  await page.evaluate(() => {
    window.__hash = async (state) => {
      const L = window.__lab; await L.setState(state);
      const g = L.app.renderer.gl.getContext(); const w = g.drawingBufferWidth, h = g.drawingBufferHeight; const b = new Uint8Array(w * h * 4);
      L.app.still(12); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, b);
      let hh = 2166136261; for (let i = 0; i < b.length; i += 7) { hh ^= b[i]; hh = Math.imul(hh, 16777619); } return (hh >>> 0).toString(16);
    };
  });
  const H = (s) => page.evaluate((st) => window.__hash(st), s);
  const base = { pose: 1, preset: 'high', cam: 'documentary', intensity: 100 };

  check('boots and exposes the Lab API', await page.evaluate(() => !!window.__lab.app));
  const h1 = await H(base), h2 = await H(base);
  check('stills are deterministic (same state -> identical pixels)', h1 === h2, h1);
  check('raw render differs from the lab chain', (await H({ ...base, mode: 'raw' })) !== h1);
  check('intensity 0 differs from intensity 100', (await H({ ...base, intensity: 0 })) !== h1);
  for (const fx of ['distortion', 'chromaticAberration', 'vignette', 'grain', 'dust', 'autoExposure']) check(`lens effect "${fx}" changes pixels when toggled off`, (await H({ ...base, fx: { [fx]: false } })) !== h1);
  check('Bodycam preset differs from Documentary', (await H({ ...base, cam: 'bodycam' })) !== h1);
  check('circular mask changes pixels (Bodycam only)', (await H({ ...base, cam: 'bodycam', mask: true })) !== (await H({ ...base, cam: 'bodycam' })));
  check('letterbox changes pixels (Bodycam only)', (await H({ ...base, cam: 'bodycam', letterbox: true })) !== (await H({ ...base, cam: 'bodycam' })));
  check('mask is ignored for Documentary (owner spec: Bodycam-only)', (await H({ ...base, mask: true })) === h1);
  check('fog presets differ', (await H({ ...base, fog: 'heavy' })) !== (await H({ ...base, fog: 'light' })));
  check('Low preset renders at reduced resolution', await page.evaluate(async () => { await window.__lab.setState({ preset: 'low', pose: 1 }); const g = window.__lab.app.renderer.gl.getContext(); return g.drawingBufferWidth < 1280 * 0.75; }));
  await page.evaluate(() => window.__lab.setState({ preset: 'high', pose: 1 }));

  // exposure adapts over time (not instantly): look at a bright view, snap to a dark one, sample the settling.
  // Lamp flicker is frozen (frozenTime) so ONLY exposure changes between samples.
  const adapt = await page.evaluate(async () => {
    const L = window.__lab, app = L.app; await L.setState({ pose: 3, cam: 'documentary', intensity: 0, flashlight: false });
    app.resume(); app.lab.frozenTime = 5; await new Promise((r) => setTimeout(r, 4000));
    const sample = () => { app.paused = true; app.renderer.render(app.lab.scene, app.lab.camera, 0.016, 5); const v = app.renderer.readStats().meanLuma; app.paused = false; app.last = performance.now(); return v; };
    const before = sample();
    app.setPose(5); app.cam.yaw = 0; app.cam.apply();
    const t0 = performance.now(); const out = [];
    for (const at of [60, 300, 800, 2000, 6000]) { await new Promise((r) => setTimeout(r, Math.max(0, at - (performance.now() - t0)))); out.push(sample()); }
    return { before, out };
  });
  console.log('       exposure sampling after a view change (mean luma at 60/300/800/2000/6000 ms):', adapt.out.map((v) => v.toFixed(3)).join(' -> '), '(previous view', adapt.before.toFixed(3) + ')');
  const dir = Math.sign(adapt.out[4] - adapt.out[0]); const mono = adapt.out.every((v, i) => i === 0 || (v - adapt.out[i - 1]) * dir >= -0.004);
  check('auto-exposure settles gradually: brightness changes after the cut, then moves monotonically to a new level', Math.abs(adapt.out[4] - adapt.out[0]) > 0.01 && mono);

  // settings persistence
  await page.evaluate(() => { const a = window.__lab.app; a.settings.camera.intensity = 33; a.settings.camera.preset = 'bodycam'; a.settings.graphics.fogQuality = 'low'; a.applyAll(); });
  await page.goto(page.url().replace('?nogui&nohud&fresh', '?nogui&nohud'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  check('settings persist across reload (localStorage, validated)', await page.evaluate(() => { const s = window.__lab.app.settings; return s.camera.intensity === 33 && s.camera.preset === 'bodycam' && s.graphics.fogQuality === 'low'; }));

  // creature LOD respects distance and the LOD-distance setting
  const lod = await page.evaluate(() => {
    const app = window.__lab.app, si = app.lab.standIn; si.group.visible = true; app.lab.camera.position.set(0, 1.45, 0); const out = {};
    for (const scale of [1, 0.5, 2]) { si.lodScale = scale; for (const d of [20, 40, 80]) { si.place(0, -d); si.update(app.lab.camera); out[`${scale}x@${d}m`] = si.level; } }
    return out;
  });
  console.log('       stand-in LOD levels:', JSON.stringify(lod));
  check('LOD switches by distance (1.0x: 20 m -> 0, 40 m -> 1, 80 m -> 2)', lod['1x@20m'] === 0 && lod['1x@40m'] === 1 && lod['1x@80m'] === 2);
  check('LOD-distance setting shifts the switch points (0.5x switches earlier, 2x later)', lod['0.5x@20m'] >= 1 && lod['2x@40m'] === 0 && lod['2x@80m'] <= 1);

  // reduced flashing: the flickering lamp must not strobe when the setting is on, and must when it is off
  const flick = await page.evaluate(() => {
    const app = window.__lab.app; const lamp = app.lab.lamps.find((l) => l.state === 'flicker'); const lum = () => lamp.lens.material.color.r;
    const sweep = (on) => { app.settings.accessibility.reducedFlashing = on; app.applyAll(); const v = []; for (let t = 0; t < 60; t += 0.37) { app.lab.frozenTime = t; app.lab.update(0.016, t); v.push(+lum().toFixed(3)); } return { min: Math.min(...v), max: Math.max(...v) }; };
    const off = sweep(false), on = sweep(true); app.settings.accessibility.reducedFlashing = false; app.applyAll(); return { off, on };
  });
  console.log('       flicker range over 60 s  (setting off / on):', JSON.stringify(flick));
  check('lamp flickers normally (large swing) when reduced-flashing is OFF', flick.off.max - flick.off.min > 4);
  check('reduced-flashing ON holds the lamp steady (no strobing)', flick.on.max - flick.on.min < 0.01);

  check('no WebGL error flag after rendering', await page.evaluate(() => { window.__lab.app.still(12); return window.__lab.app.renderer.gl.getContext().getError() === 0; }));
  check('console is clean (no errors or warnings)', messages.length === 0, messages.slice(0, 3).join(' | '));
});
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
