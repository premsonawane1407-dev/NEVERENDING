/**
 * The crouch system (player/locomotion/Crouch.ts): crouched still from behind, the side and in front; going down and getting up; a crouched walk and a fast
 * crouch from the side; under a low overhang with the debug overlay; a fast crouch rising into a run. Also the foot slide of a crouched walk.
 * node tools/perf/crouch-system-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/crouch-system'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const S = window.__g = {
      step(n = 1, each) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); app.lab.update(1 / 60, app.time); each?.(); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key: (c, d) => play.input.injectKey(c, d),
      get loco() { return play.body.loco; },
      /** stand at (x, z) facing `heading` (0 = +z), the view at `a` round her (0 behind, PI/2 her left, PI in front) */
      place(x, z, heading, a, pitch = -0.05, crouched = false) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.loco.crouch.wanted = crouched; b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(150); p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; this.step(30); },
      view(a, heading, pitch = -0.08) { const p = play.player; p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; },
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 2.6;
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x360', '+append', '-gravity', 'NorthWest', '-pointsize', '22', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '86', resolve(out, `${n}.jpg`)]);

  // 1. crouched still from behind, the side and in front
  const sides = [];
  await page.evaluate(() => window.__g.place(4.4, 18, 0, Math.PI / 2, -0.12, false)); sides.push(await save('stand-side'));
  for (const [n, a] of [['behind', 0], ['side', Math.PI / 2], ['front', Math.PI - 0.3]]) { await page.evaluate((a) => window.__g.place(4.4, 18, 0, a, -0.12, true), a); sides.push(await save(`crouch-${n}`)); }
  strip('01-crouched-behind-side-front', sides, 'standing (side), then crouched still: behind, side, front');

  // 2. going down and getting up, from the side
  const down = [];
  await page.evaluate(() => window.__g.place(4.4, 18, 0, Math.PI / 2, -0.12, false));
  await page.evaluate(() => window.__g.loco.crouch.toggle());
  for (const n of [4, 4, 5, 8, 20]) { await page.evaluate((n) => window.__g.step(n), n); down.push(await save(`down-${down.length}`)); }
  strip('02-going-down', down, 'going down (C), side: 0.07, 0.13, 0.22, 0.35, 0.68 s');
  await page.evaluate(() => { window.__g.step(60); window.__g.loco.crouch.toggle(); });
  const up = []; for (const n of [4, 5, 6, 10, 30]) { await page.evaluate((n) => window.__g.step(n), n); up.push(await save(`up-${up.length}`)); }
  strip('03-getting-up', up, 'getting up (C), side: 0.07, 0.15, 0.25, 0.42, 0.92 s');

  // 3. a crouched walk and a fast crouch, side on, with the foot slide measured
  const walk = [];
  await page.evaluate(() => { const S = window.__g; S.place(4.4, 10, 0, -Math.PI / 2, -0.12, true); S.key('KeyA', true); S.step(70); });
  for (let i = 0; i < 5; i++) { await page.evaluate(() => window.__g.step(10)); walk.push(await save(`walk-${i}`)); }
  strip('04-crouched-walk-side', walk, 'crouched walk (0.85 m/s), side, 0.17 s apart');
  const fast = [];
  await page.evaluate(() => { const S = window.__g; S.key('ShiftLeft', true); S.step(30); });
  for (let i = 0; i < 5; i++) { await page.evaluate(() => window.__g.step(7)); fast.push(await save(`fast-${i}`)); }
  strip('05-fast-crouch-side', fast, 'fast crouch (shift, 1.7 m/s), side, 0.12 s apart');
  const rise = [];
  for (let i = 0; i < 5; i++) { await page.evaluate(() => window.__g.step(14)); rise.push(await save(`rise-${i}`)); }
  strip('06-fast-crouch-to-run', rise, 'shift held on: she comes up into a run, the trunk rising last (0.23 s apart)');
  await page.evaluate(() => { const S = window.__g; S.key('ShiftLeft', false); S.key('KeyA', false); S.step(60); });

  // the foot slide of a crouched walk, measured over 4 s
  const slide = await page.evaluate(() => {
    const S = window.__g, play = window.__lab.app.play, an = play.body.figure.animator, lab = window.__lab.app.lab, r = an.rig, last = {}, v = [], states = {};
    S.place(4.4, 6, 0, -Math.PI / 2, -0.12, true); S.key('KeyA', true); S.step(90); const base = {};
    S.step(240, () => { states[play.body.loco.crouch.state] = (states[play.body.loco.crouch.state] ?? 0) + 1;
      for (const s of ['Left', 'Right']) { const p = r.worldPos(`${s}Foot`, r.root.position.clone()), h = p.y - lab.groundY(p.x, p.z); base[s] = Math.min(base[s] ?? h, h); const l = last[s]; if (l && h < base[s] + 0.006 && Math.abs(h - l.h) < 0.002) v.push(Math.hypot(p.x - l.x, p.z - l.z) * 60); last[s] = { x: p.x, z: p.z, h }; } });
    S.key('KeyA', false); S.step(60);
    return { meanSlide: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0, samples: v.length, speed: play.player.speed, states };
  });

  // 4. a low overhang (1.45 m): standing she is stopped, crouched she goes under; the debug overlay shows her collider and the overhang
  const T = await page.evaluate(async () => {
    const three = await import('/node_modules/.vite/deps/three.js').catch(() => null);
    const lab = window.__lab.app.lab, x = 4.4, z = 21.5, hx = 1.3, hz = 0.7, h = 1.45;
    lab.collision.addCeiling(x, z, hx, hz, 0, h);
    if (three) { const m = new three.Mesh(new three.BoxGeometry(hx * 2, 0.05, hz * 2), new three.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9 })); m.position.set(x, lab.groundY(x, z) + h + 0.025, z); lab.scene.add(m);
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const post = new three.Mesh(new three.BoxGeometry(0.06, h, 0.06), m.material); post.position.set(x + px * (hx - 0.05), lab.groundY(x, z) + h / 2, z + pz * (hz - 0.05)); lab.scene.add(post); } }
    window.__lab.app.play.body.toggleDebug(); return !!three;
  });
  const over = [];
  await page.evaluate(() => { const S = window.__g; S.place(4.4, 18.3, 0, 0, -0.1, false); S.key('KeyW', true); S.step(150); S.key('KeyW', false); S.view(Math.PI / 2 + 0.35, 0); S.step(50); });
  over.push(await save('overhang-standing-stopped'));
  const zStand = await page.evaluate(() => window.__lab.app.play.player.z);
  await page.evaluate(() => { const S = window.__g; S.loco.crouch.toggle(); S.view(0, 0); S.step(60); S.key('KeyW', true); S.step(110); S.key('KeyW', false); S.view(Math.PI / 2 + 0.35, 0); S.step(50); });
  over.push(await save('overhang-crouched-under'));
  const under = await page.evaluate(() => { const S = window.__g, b = window.__lab.app.play.body; S.loco.crouch.toggle(); S.step(60); return { z: window.__lab.app.play.player.z, state: b.loco.crouch.state, blocked: b.loco.crouch.blocked, height: b.loco.crouch.height }; });
  over.push(await save('overhang-cannot-stand'));
  strip('07-low-overhang', over, `1.45 m overhang (debug view): standing she stops, crouched she goes under, C under it keeps her down (red)`);

  writeFileSync(resolve(out, 'crouch-measures.json'), JSON.stringify({ crouchWalk: slide, overhang: { standingStoppedAtZ: zStand, edgeZ: 21.5 - 0.7, underIt: under, solidBoard: T }, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify({ slide, zStand, under, T }, null, 1));
});
