/**
 * Escaping through a window in a real browser (stage 4e, src/gameplay/Windows.ts): in a furnished house, "Open the window" slides the lower
 * sash up (a noise she can hear), "Climb out" takes the player over the sill and out; then she is set after them from inside the room and
 * must not come through the window: she goes round by a door.
 *   node tools/hunt/window-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/window'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt && window.__lab.app.windows, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, F = lab.furnisher, p = play.player, W = app.windows; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first';
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    H.stop(); step(10);
    const houses = [...F.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)), seen = [];
    for (const h of houses.slice(0, 10)) {
      p.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 40 && !F.furnished(h.key); i++) { step(10); await new Promise((r) => setTimeout(r, 200)); }
      for (const w of F.windows(h.x, h.z, 30)) {
        seen.push({ w: +w.w.toFixed(2), h: +w.h.toFixed(2), sill: +w.sill.toFixed(2) });
        const nx = Math.sin(w.out), nz = Math.cos(w.out), mx = w.x - nx * 0.1, mz = w.z - nz * 0.1;
        p.teleport(mx - nx * 0.75, mz - nz * 0.75, Math.atan2(-nx, -nz), -0.15); step(40);
        const item = gp.interactions.items.get(`win:${w.id}`); if (!item || item.label() !== 'Open the window') continue;
        return { w, win: { mx, mz, nx, nz, tx: Math.cos(w.out), tz: -Math.sin(w.out) }, seen };
      }
    }
    return { w: null, seen };
  });
  console.log(JSON.stringify(r.seen?.slice(0, 12)));
  if (!r.w) { check(false, 'found a ground-floor window a person fits through, with "Open the window" offered'); return; }
  check(true, `window ${r.w.id}: ${r.w.w.toFixed(2)} x ${r.w.h.toFixed(2)} m, sill ${r.w.sill.toFixed(2)} m`);
  const back = (k) => page.evaluate(({ win, k }) => { const app = window.__lab.app, p = app.play.player, step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; app.play.update(1 / 60); app.lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } }; p.teleport(win.mx - win.nx * k, win.mz - win.nz * k, Math.atan2(-win.nx, -win.nz), -0.05); step(4); }, { win: r.win, k });
  await back(1.9); await shot('1-closed'); await back(0.75);
  const r1 = await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab, gp = lab.gameplay, W = app.windows;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const item = [...gp.interactions.items.values()].find((i) => i.id.startsWith('win:') && i.label() === 'Open the window'); const id = item.id.slice(4); gp.sounds.list.length = 0; item.use(); step(80);
    return { id, open: W.isOpen(id), heard: gp.sounds.list.some((s) => s.kind === 'disturb' && s.byPlayer), next: item.label() };
  });
  check(r1.open && r1.heard, `"Open the window" raised the sash, with a noise (${r1.next} offered next)`);
  await back(1.9); await shot('2-open'); await back(0.75);
  const r2 = await page.evaluate(async ({ win }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, gp = lab.gameplay, W = app.windows, p = play.player;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const item = [...gp.interactions.items.values()].find((i) => i.id.startsWith('win:') && i.label() === 'Climb out'); if (!item) { const q = (x, z) => lab.collision.query(x, z, 0.6).map((c) => c.tag + ':' + (c.kind === 'box' ? Math.hypot(c.cx - x, c.cz - z) : Math.hypot(c.x - x, c.z - z) - c.r).toFixed(2)); return { none: true, at: q(win.mx + win.nx * 0.6, win.mz + win.nz * 0.6), inn: q(win.mx - win.nx * 0.6, win.mz - win.nz * 0.6), me: [(p.x - win.mx) * win.nx + (p.z - win.mz) * win.nz] }; }
    item.use(); step(60); const mid = { dip: W.dip, climbing: !!W.climbing };
    return { mid, item: item.id };
  }, r);
  if (r2.none) { console.log(JSON.stringify(r2)); check(false, '"Climb out" offered on the open window'); return; }
  await shot('3-climbing');
  const r3 = await page.evaluate(async ({ win }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, W = app.windows, p = play.player;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    step(90); return { done: !W.climbing, side: (p.x - win.mx) * win.nx + (p.z - win.mz) * win.nz, along: (p.x - win.mx) * win.tx + (p.z - win.mz) * win.tz, eye: app.lab.camera.position.y - lab.groundY(p.x, p.z), view: app.settings.camera.view };
  }, r);
  check(r2.mid.climbing && r2.mid.dip > 0.2, `climbing, head down ${r2.mid.dip.toFixed(2)} m under the sash`);
  check(r3.done && r3.side > 0.35 && Math.abs(r3.along) < 0.6, `"Climb out" took the player through and out (${r3.side.toFixed(2)} m out from the wall; eye ${r3.eye.toFixed(2)} m)`);
  await shot('4-outside');
  // she is in the room and knows where the player is, outside the window: she must go round, not through it
  const r4 = await page.evaluate(async ({ win, w }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, p = play.player;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    p.teleport(win.mx + win.nx * 3.0, win.mz + win.nz * 3.0, p.yaw, 0);
    H.restart(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 300) step(1); if (H.state === 'dormant') H.go('wander');
    H.x = win.mx - win.nx * 1.4; H.z = win.mz - win.nz * 1.4; H.yaw = Math.atan2(win.nx, win.nz); H.path = []; H.pathAge = 9; H.memory.told(p.x, p.z); H.route = [{ x: p.x, z: p.z }]; H.ri = 0;
    let crossedAt = null, last = -1.4, states = new Set(), minWin = 9;
    for (let i = 0; i < 2400 && crossedAt === null; i++) {
      step(1); states.add(H.state); const side = (H.x - win.mx) * win.nx + (H.z - win.mz) * win.nz, along = (H.x - win.mx) * win.tx + (H.z - win.mz) * win.tz;
      if (Math.abs(along) < w.w / 2 + 0.2) minWin = Math.min(minWin, Math.abs(side));
      if (last < 0 && side >= 0) crossedAt = along; last = side;
    }
    return { crossedAt, minWin, states: [...states], at: [H.x - win.mx, H.z - win.mz] };
  }, r);
  console.log(JSON.stringify(r4));
  check(r4.crossedAt === null || Math.abs(r4.crossedAt) > r.w.w / 2 + 0.2, `she did not come through the window (${r4.crossedAt === null ? 'still going round' : `came out ${Math.abs(r4.crossedAt).toFixed(1)} m along the wall, by a door`}; nearest she came to the opening ${r4.minWin.toFixed(2)} m; ${r4.states.join(', ')})`);
  await shot('5-her');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
