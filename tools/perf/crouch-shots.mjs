/**
 * Crouching and leaning out: the person you play crouched from behind, the side and in front, a crouched walk from the side, and leaning out left and right.
 * node tools/perf/crouch-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/crouch'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const S = window.__g = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); app.lab.update(1 / 60, app.time); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key: (c, d) => play.input.injectKey(c, d),
      /** stand at (x, z) facing `heading` (0 = +z), the view at `a` round her (0 behind, PI/2 her left, PI in front) */
      place(x, z, heading, a, pitch = -0.05) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(90); p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; this.step(30); },
      ground(on) { const an = play.body.figure.animator; an.groundSave ??= an.ground; an.ground = on ? an.groundSave : null; },
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 2.6;
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x360', '+append', '-gravity', 'NorthWest', '-pointsize', '22', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '86', resolve(out, `${n}.jpg`)]);
  const C = (on) => page.evaluate((on) => { window.__g.body = window.__lab.app.play.body; window.__lab.app.play.body.loco.crouching = on; }, on);
  const sides = [];
  for (const [n, a] of [['behind', 0], ['side', Math.PI / 2], ['front', Math.PI - 0.3]]) { await C(true); await page.evaluate((a) => { const S = window.__g; S.place(4.4, 18, 0, a, -0.12); window.__lab.app.play.body.loco.crouching = true; S.step(60); }, a); sides.push(await save(`crouch-${n}`)); }
  await C(false); await page.evaluate(() => { const S = window.__g; S.place(4.4, 18, 0, Math.PI / 2, -0.12); }); sides.unshift(await save('stand-side'));
  strip('01-crouched-behind-side-front', sides, 'standing (side), then crouched: behind, side, front');
  await page.evaluate(() => { const S = window.__g; S.place(4.4, 14, 0, Math.PI / 2, -0.12); window.__lab.app.play.body.loco.crouching = true; S.step(40); S.key('KeyD', true); });
  const walk = []; for (const n of [20, 12, 12, 12, 12, 12]) { await page.evaluate((n) => window.__g.step(n), n); walk.push(await save(`crouch-walk-${walk.length}`)); }
  strip('02-crouched-walk-side', walk, 'crouched walk from the side (0.2 s apart)');
  await page.evaluate(() => { const S = window.__g; S.key('KeyD', false); window.__lab.app.play.body.loco.crouching = false; S.place(4.4, 18, 0, 0, -0.05); });
  const lean = [];
  for (const k of ['KeyQ', null, 'KeyE']) { await page.evaluate((k) => { const S = window.__g; if (k) S.key(k, true); S.step(45); }, k); lean.push(await save(`lean-${k ?? 'none'}`)); await page.evaluate((k) => { if (k) window.__g.key(k, false); window.__g.step(30); }, k); }
  strip('03-lean-left-none-right', lean, 'leaning out: Q (left), none, E (right), from behind');
  await page.evaluate(() => { const S = window.__g; S.place(4.4, 18, 0, Math.PI - 0.2, -0.05); });
  const leanF = [];
  for (const k of ['KeyQ', 'KeyE']) { await page.evaluate((k) => { const S = window.__g; S.key(k, true); S.step(45); }, k); leanF.push(await save(`lean-front-${k}`)); await page.evaluate((k) => { window.__g.key(k, false); window.__g.step(30); }, k); }
  strip('04-lean-seen-from-in-front', leanF, 'leaning out, seen from in front: Q, E (against the view, so her right, then her left)');
});
