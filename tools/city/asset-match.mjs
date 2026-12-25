/**
 * New assets beside the old, in the same light: furniture from the walk-in houses (Poly Haven) set out on the kerb next to the nearest parked
 * car, with the street's houses, props and ground behind, as a householder's clear-out would be. Shows whether the new models sit at the
 * same realism (scale, texture detail, wear) as the street the game already has. Writes PNGs.
 *   node tools/city/asset-match.mjs [outDir] [--env dusk|night|day]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/asset-match');
const env = flag('--env', 'dusk');
mkdirSync(out, { recursive: true });
const PIECES = ['ArmChair_01', 'drawer_cabinet', 'painted_wooden_chair_01', 'WoodenTable_01', 'cardboard_box_01', 'trashbag', 'Television_01'];

await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  const shots = await page.evaluate(async ({ env, PIECES }) => {
    const app = window.__lab.app, lab = app.lab, play = app.play;
    app.paused = true; if (env !== 'dusk') await app.setTimeOfDay?.(env);
    app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    step(240);
    const p = play.player; let car = null, best = 1e9;
    for (const c of lab.collision.all) if (c.tag === 'car' && c.kind === 'box') { const d = Math.hypot(c.cx - p.x, c.cz - p.z); if (d < best) { best = d; car = c; } }
    if (!car) return { error: 'no car near the spawn' };
    // the car's long axis is its local x (rot = -yaw); set the pieces in a row along its kerb side, 1.4 m out from its flank
    const ax = Math.cos(car.rot), az = Math.sin(car.rot), sx = -az, sz = ax, side = 1;
    const ground = (x, z) => lab.groundY?.(x, z) ?? 0;
    const placed = [];
    let along = -car.hx - 0.6;
    for (const n of PIECES) {
      const m = await lab.furnisher.piece(n); if (!m) continue;               // prepared exactly as in the houses (fog, grime, grade)
      const x = car.cx + ax * along + sx * side * (car.hz + 1.4), z = car.cz + az * along + sz * side * (car.hz + 1.4);
      m.position.set(x, ground(x, z), z); m.rotation.y = -car.rot + Math.PI / 2 + (placed.length % 2 ? 0.35 : -0.25); lab.scene.add(m); m.updateMatrixWorld(true);
      placed.push(n); along += 1.05;
    }
    const views = [];
    const look = (d, h, a) => {
      const mx = car.cx + ax * 0.6 + sx * side * (car.hz + 1.4), mz = car.cz + az * 0.6 + sz * side * (car.hz + 1.4);
      const cx = mx + sx * side * d * Math.cos(a) + ax * d * Math.sin(a), cz = mz + sz * side * d * Math.cos(a) + az * d * Math.sin(a);
      const cam = lab.camera; cam.position.set(cx, ground(cx, cz) + h, cz); cam.lookAt(car.cx + sx * side * car.hz * 0.6, ground(mx, mz) + 0.6, car.cz + sz * side * car.hz * 0.6); cam.updateMatrixWorld(true);
      app.cam.suspended = true;
      for (let i = 0; i < 4; i++) app.renderer.render(lab.scene, cam, 1 / 60, app.time, true, undefined);
      views.push(app.renderer.gl.domElement.toDataURL('image/png'));
    };
    look(5.5, 1.6, 0.35); look(4.0, 1.5, -0.55); look(2.6, 1.3, 0.1);
    lab.flashlight.light.intensity = 0; look(4.0, 1.5, -0.55);                     // the same, torch off: only the street's light
    return { placed, car: { x: car.cx, z: car.cz }, views };
  }, { env, PIECES });
  if (shots.error) { console.error(shots.error); return; }
  console.log('placed', shots.placed.join(', '), 'beside car at', shots.car);
  shots.views.forEach((u, i) => writeFileSync(resolve(out, `${env}-${String(i + 1).padStart(2, '0')}.png`), Buffer.from(u.split(',')[1], 'base64')));
});
