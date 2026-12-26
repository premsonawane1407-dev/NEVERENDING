/**
 * A long walk across the town with the stage 8 batching (src/city/TreeLod.ts TreePool, src/city/CityBatch.ts): streets and woods squares
 * load and go away many times. Checks that what goes away leaves the shared sets (no trees or houses left behind), that the house batches
 * reuse the space of streets that went (three times round a square of about 450 m) (their buffers stop growing) and that nothing errors.
 *   node tools/perf/batch-walk.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from './browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 640, height: 360, query: '?world=city&play&nogui&nohud&preset=high&fresh&hunt=0&scares=0&explore=0&env=night&rain=0' + (process.env.LOOPS ? '&loops=' + process.env.LOOPS : '') }, async (page) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, city = lab.city; app.paused = true; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const render = () => app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay);
    const p = play.player, x0 = p.x, z0 = p.z, rows = [];
    const size = () => { let v = 0, free = 0, inst = 0; for (const s of city.houses.sets.values()) { if (!s.bm) continue; v += s.bm._maxVertexCount; free += s.free.length; inst += s.bm.instanceCount; } let slots = 0, n = 0; for (const m of city.trees.meshes.values()) { slots += m.slots.size; for (const sl of m.slots.values()) n += sl.count; } return { v, free, inst, slots, n, units: city.unitCount, pending: city.houses.pending, calls: app.renderer.lastScene.calls, ...city.houses.stats }; };
    // three times round a square about 450 m on a side: each leg takes the player out of reach of where it started (the streets around each
    // stop are built at once, as when the game loads, then the game runs a few frames there)
    const legs = [[450, 0], [450, 450], [0, 450], [0, 0]], loops = Number(new URLSearchParams(location.search).get('loops') ?? 3);
    let at = [0, 0];
    for (let loop = 0; loop < loops; loop++) for (const [tx, tz] of legs) {
      for (let k = 1; k <= 6; k++) { const x = at[0] + (tx - at[0]) * k / 6, z = at[1] + (tz - at[1]) * k / 6; p.teleport(x0 + x, z0 + z, p.yaw, 0); play.body.fresh = true; city.preload(x0 + x, z0 + z); step(4); render(); await new Promise((r) => setTimeout(r, 1)); }
      at = [tx, tz]; rows.push(size());
    }
    return rows;
  });
  r.forEach((s, i) => console.log(`leg ${i + 1}: ${s.units} units, house batches ${(s.v / 1e6).toFixed(2)}M vertices reserved, ${s.inst} streets in them, ${s.free} free spaces, ${s.pending} waiting; tree slots ${s.slots} (${s.n} instances); ${s.calls} draw calls; house pieces put in new space ${s.added}, in freed space ${s.reused}`));
  const first = r[3], last = r[r.length - 1];   // (after the first loop, and after the third)
  check(errors.length === 0, `no errors (${errors.slice(0, 3).join(' | ')})`);
  check(last.pending === 0, 'every street that loaded is in the house batches');
  check(last.v <= first.v * 1.6, `the house batches stop growing: ${(first.v / 1e6).toFixed(2)}M after the first loop, ${(last.v / 1e6).toFixed(2)}M after the third`);
  check(Math.abs(last.slots - first.slots) <= Math.max(40, first.slots * 0.5), 'tree slots follow the units loaded, not the units ever loaded');
  check(last.inst < 200, `the house batches hold only what is loaded (${last.inst} pieces)`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
