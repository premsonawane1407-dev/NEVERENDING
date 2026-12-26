/**
 * Squeezing through a gap in a board fence in a real browser (stage 4f, src/gameplay/Squeeze.ts): finds a gap on the streets loaded, checks
 * the slot is too narrow to walk through, "Squeeze through" takes the player to the other side; then she is set after them from the side they
 * left and must not come through the slot.
 *   node tools/hunt/squeeze-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/squeeze'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=dusk' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt && window.__lab.app.squeeze, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first';
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    H.stop(); step(10);
    const dist = (c, x, z) => { if (c.kind === 'circle') return Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r); const dx = x - c.cx, dz = z - c.cz, lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos; return Math.hypot(Math.max(0, Math.abs(lx) - c.hx), Math.max(0, Math.abs(lz) - c.hz)); };
    const clear = (x, z) => !lab.collision.query(x, z, 0.6).some((c) => c.tag !== 'bush' && dist(c, x, z) < 0.3);
    let tried = 0;
    for (let k = 0; k < 30; k++) {
      for (const g of [...gp.gaps.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))) {
        tried++; const nx = -g.uz, nz = g.ux;
        for (const s of [1, -1]) {
          const ax = g.x + nx * s * 0.8, az = g.z + nz * s * 0.8, bx = g.x - nx * s * 0.6, bz = g.z - nz * s * 0.6; if (!clear(ax, az) || !clear(bx, bz)) continue;
          p.teleport(ax, az, Math.atan2(nx * s, nz * s), 0); step(40);
          const item = gp.interactions.items.get(`squeeze:${g.id}`); if (!item || item.label() !== 'Squeeze through') continue;
          const fence = lab.collision.query(g.x, g.z, 0.6).filter((c) => c.tag === 'fence').map((c) => dist(c, g.x, g.z)).sort((a, b) => a - b);
          return { g, s, slot: fence.slice(0, 2), tried };
        }
      }
      p.teleport(p.x + 40 * Math.cos(k), p.z + 40 * Math.sin(k), p.yaw, 0); for (let i = 0; i < 12; i++) { step(10); await new Promise((r) => setTimeout(r, 250)); }
    }
    return { g: null, tried };
  });
  console.log(JSON.stringify(r));
  if (!r.g) { check(false, `found a gap in a fence with "Squeeze through" offered (${r.tried} gaps looked at)`); return; }
  check(r.slot.length >= 2 && r.slot[0] < 0.3 && r.slot[1] < 0.3, `the slot is too narrow to walk through (${(r.slot[0] + r.slot[1]).toFixed(2)} m wide; the player is 0.60 m wide)`);
  await page.evaluate(({ g, s }) => { const app = window.__lab.app, p = app.play.player, nx = -g.uz, nz = g.ux; p.teleport(g.x + nx * s * 2.2, g.z + nz * s * 2.2, Math.atan2(nx * s, nz * s), -0.05); for (let i = 0; i < 4; i++) { app.time += 1 / 60; app.play.update(1 / 60); app.lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } }, r);
  await shot('1-gap');
  const r2 = await page.evaluate(({ g, s }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, gp = lab.gameplay, p = play.player, nx = -g.uz, nz = g.ux;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    // walking straight at it does not get through
    p.teleport(g.x + nx * s * 0.8, g.z + nz * s * 0.8, Math.atan2(nx * s, nz * s), 0); step(5);
    play.input.keys?.add?.('KeyW'); const before = (p.x - g.x) * nx + (p.z - g.z) * nz; let i = 0; for (; i < 120; i++) { p.vx = -nx * s * 1.4; p.vz = -nz * s * 1.4; step(1); } play.input.keys?.delete?.('KeyW');
    const walked = (p.x - g.x) * nx + (p.z - g.z) * nz;
    p.teleport(g.x + nx * s * 0.8, g.z + nz * s * 0.8, Math.atan2(nx * s, nz * s), 0); step(30); gp.sounds.list.length = 0;
    const item = gp.interactions.items.get(`squeeze:${g.id}`); item.use(); step(60); const mid = { busy: !!app.squeeze.busy };
    return { before, walked, mid };
  }, r);
  check(Math.sign(r2.walked) === Math.sign(r2.before) && Math.abs(r2.walked) > 0.15, `walking at it, the player stays on their side (${r2.walked.toFixed(2)} m from the fence line)`);
  await shot('2-squeezing');
  const r3 = await page.evaluate(({ g, s }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, gp = lab.gameplay, p = play.player, nx = -g.uz, nz = g.ux;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    step(100); return { done: !app.squeeze.busy, side: (p.x - g.x) * nx + (p.z - g.z) * nz, heard: gp.sounds.list.some((e) => e.kind === 'disturb' && e.byPlayer) };
  }, r);
  check(r2.mid.busy && r3.done && Math.sign(r3.side) === -r.s && Math.abs(r3.side) > 0.35 && r3.heard, `"Squeeze through" took the player to the other side (${r3.side.toFixed(2)} m), with a noise`);
  await page.evaluate(({ g, s }) => { const app = window.__lab.app, p = app.play.player, nx = -g.uz, nz = g.ux; p.teleport(g.x - nx * s * 1.2, g.z - nz * s * 1.2, Math.atan2(nx * s, nz * s), -0.05); for (let i = 0; i < 4; i++) { app.time += 1 / 60; app.play.update(1 / 60); app.lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } }, r);
  await shot('3-through');
  const r4 = await page.evaluate(({ g, s }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, p = play.player, nx = -g.uz, nz = g.ux;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    p.teleport(g.x - nx * s * 2.5, g.z - nz * s * 2.5, p.yaw, 0);
    H.restart(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 300) step(1); if (H.state === 'dormant') H.go('wander');
    H.x = g.x + nx * s * 1.4; H.z = g.z + nz * s * 1.4; H.yaw = Math.atan2(-nx * s, -nz * s); H.path = []; H.pathAge = 9; H.memory.told(p.x, p.z); H.route = [{ x: p.x, z: p.z }]; H.ri = 0;
    let crossedAt = null, last = (H.x - g.x) * nx + (H.z - g.z) * nz, near = 9; const states = new Set();
    for (let i = 0; i < 2400 && crossedAt === null; i++) {
      step(1); states.add(H.state); const side = (H.x - g.x) * nx + (H.z - g.z) * nz, along = (H.x - g.x) * g.ux + (H.z - g.z) * g.uz;
      if (Math.abs(along) < 0.6) near = Math.min(near, Math.abs(side));
      if (Math.sign(side) !== Math.sign(last) && Math.abs(last) > 1e-3) crossedAt = along; last = side;
    }
    return { crossedAt, near, states: [...states] };
  }, r);
  console.log(JSON.stringify(r4));
  check(r4.crossedAt === null || Math.abs(r4.crossedAt) > 1.0, `she did not come through the slot (${r4.crossedAt === null ? 'still going round' : `crossed ${Math.abs(r4.crossedAt).toFixed(1)} m along the fence`}; nearest to the slot ${r4.near.toFixed(2)} m; ${r4.states.join(', ')})`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
