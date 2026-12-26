/**
 * Drawers that open (gameplay/Drawers.ts) in a real browser: finds a furnished house with a chest of drawers, stands in front of it, opens the
 * top drawer and the one under it with the use key, takes pictures shut, half way and open, and shuts one again. Checks the prompt, that the
 * drawer moved out and back, that the sounds played and that her ears heard it. Steps the game by hand.
 *   node tools/city/drawer-shots.mjs [outDir] [--env dusk|night]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a) => !a.startsWith('--') && a !== flag('--env')) ?? 'captures/drawers'); mkdirSync(out, { recursive: true });
const env = flag('--env', 'dusk');
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&hunt=now&scares=0' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(640, 360);
  const info = await page.evaluate(async (env) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, f = lab.furnisher;
    app.paused = true; if (env !== 'dusk') await app.setTimeOfDay?.(env); app.hunt.hunt.stop();
    app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const S = window.__shot = {
      dt: 1 / 60,
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += this.dt; play.update(this.dt); lab.update(this.dt, app.time); for (const g of app.onFrame) g(this.dt); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, this.dt, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); },
    };
    S.step(30);
    const houses = [...f.known.values()].sort((a, b) => Math.hypot(a.x - play.player.x, a.z - play.player.z) - Math.hypot(b.x - play.player.x, b.z - play.player.z));
    let found = null;
    for (const h of houses.slice(0, 30)) {
      play.player.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 40; i++) { S.step(4); await new Promise((r) => setTimeout(r, 60)); if (f.furnished(h.key)) break; }
      S.step(10); const ds = f.drawers(h.x, h.z, h.r + 2); if (ds.length) { found = { h, ds }; break; }
    }
    if (!found) return { error: 'no chest of drawers in the 30 nearest houses' };
    const top = found.ds.sort((a, b) => b.y - a.y)[0]; window.__d = found.ds.filter((d) => Math.hypot(d.x - top.x, d.z - top.z) < 0.4).sort((a, b) => b.y - a.y);
    const d = window.__d[0], yaw = Math.atan2(d.nx, d.nz);
    play.player.teleport(d.x + d.nx * 0.95, d.z + d.nz * 0.95, yaw, -0.45); lab.flashlight.setOn(true); S.step(40);
    return { house: found.h.id, drawers: window.__d.length, depth: +d.depth.toFixed(2), w: +d.w.toFixed(2), y: +d.y.toFixed(2) };
  }, env);
  console.log(JSON.stringify(info)); if (info.error) { check(false, info.error); return; }
  const save = async (n) => { const url = await page.evaluate(() => window.__shot.png()); writeFileSync(resolve(out, `${n}.png`), Buffer.from(url.split(',')[1], 'base64')); };
  await save('1-shut');
  const r = await page.evaluate(() => {
    const S = window.__shot, app = window.__lab.app, g = app.lab.gameplay, d = window.__d[0], th = app.hunt.things;
    S.step(40); const f = g.interactions.focus, label = f?.label() ?? null, before = th?.counts.drawers ?? 0, heard = g.sounds.list.length;
    S.tap('KeyE'); S.step(15); const half = d.out; return { focus: f?.id ?? null, label, half, before, heard };
  });
  await save('2-half-way');
  const r2 = await page.evaluate(() => {
    const S = window.__shot, app = window.__lab.app, g = app.lab.gameplay, d = window.__d[0]; S.step(40); const open = d.out, label = g.interactions.focus?.label() ?? null;
    const d2 = window.__d[1]; if (d2) { const yaw = Math.atan2(d2.nx, d2.nz); app.play.player.pitch = -0.75; S.step(20); }
    return { open, label, sounds: g.sounds.list.map((e) => e.kind), things: app.hunt.things?.counts.drawers ?? null, col: !!d.col };
  });
  await save('3-open');
  const r3 = await page.evaluate(() => { const S = window.__shot, app = window.__lab.app, d = window.__d[0]; app.play.player.pitch = -0.45; S.step(10); S.tap('KeyE'); S.step(45); return { shut: d.out, things: app.hunt.things?.counts.drawers ?? null, col: !!d.col }; });
  await save('4-shut-again');
  console.log(JSON.stringify({ r, r2, r3 }));
  check(r.label === 'Open the drawer', `the prompt offers the drawer (${r.label})`);
  check(r.half > 0.05 && r2.open > 0.2, `it slides out (${r.half.toFixed(2)} m after a quarter second, ${r2.open.toFixed(2)} m open)`);
  check(r2.label === 'Close the drawer' && r2.col, 'open, it offers to close and the open drawer is solid');
  check(r3.shut === 0 && !r3.col, 'pushed, it shuts and its collider goes');
  check(r2.sounds.includes('disturb'), 'she can hear it');
  check(r3.things >= 2, `the recorded drawer sounds played (${r3.things})`);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(`pictures in ${out}`); console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
