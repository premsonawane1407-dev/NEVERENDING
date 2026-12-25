/**
 * Feet on uneven ground: the person you play standing across the Lab street's curb (one foot on the pavement, one in the gutter) with and without the ground pass,
 * and walking up and down the curb, seen from the side. node tools/perf/ground-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/ground'); mkdirSync(out, { recursive: true });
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
  // the curb on the Lab street is at x = 3.55 (gutter below, pavement 15 cm up): stand across it facing along it, looked at from in front
  const pair = [];
  for (const on of [false, true]) { await page.evaluate((on) => { const S = window.__g; S.ground(on); S.place(3.55, 14, 0, Math.PI + 0.35, -0.42); }, on); pair.push(await save(`curb-front-${on ? 'after' : 'before'}`)); }
  strip('01-across-the-curb-before-after', pair, 'standing across the curb, from in front: before (feet on her own plane) / after');
  const side = [];
  for (const on of [false, true]) { await page.evaluate((on) => { const S = window.__g; S.ground(on); S.place(3.55, 14, 0, Math.PI - 0.9, -0.42); }, on); side.push(await save(`curb-side-${on ? 'after' : 'before'}`)); }
  strip('02-across-the-curb-before-after-2', side, 'the same, from the other side: before / after');
  // walking up onto the pavement and back down, from the side
  await page.evaluate(() => { const S = window.__g; S.ground(true); S.place(2.2, 14, Math.PI / 2, Math.PI / 2, -0.3); S.key('KeyD', true); });
  const up = []; for (const n of [1, 15, 12, 12, 12, 15]) { await page.evaluate((n) => window.__g.step(n), n); up.push(await save(`up-${up.length}`)); }
  strip('03-walking-up-the-curb', up, 'walking up onto the pavement (frames 0.25 s apart)');
  await page.evaluate(() => { const S = window.__g; S.key('KeyD', false); S.place(4.6, 14, -Math.PI / 2, Math.PI / 2, -0.3); S.key('KeyD', true); });
  const down = []; for (const n of [1, 15, 12, 12, 12, 15]) { await page.evaluate((n) => window.__g.step(n), n); down.push(await save(`down-${down.length}`)); }
  strip('04-walking-down-the-curb', down, 'walking down into the street');
  await page.evaluate(() => window.__g.key('KeyD', false));
});
