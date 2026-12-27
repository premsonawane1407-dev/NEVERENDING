/**
 * Pictures of looking at a thing in the hands (gameplay/Examine.ts, camera/FocusPass.ts): out in the street, and standing right up against a house wall
 * (where the held thing used to go into the wall), each before it is raised and once it is up. Stepped by hand like flow-check.mjs.
 *   E2E_SOFTWARE=1 node tools/perf/examine-shots.mjs --shots dir [--preset high]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage } from './browser.mjs';

process.env.PERF_PORT = process.env.PERF_PORT || '5251'; process.env.PERF_NO_HMR = '1';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const shots = arg('--shots', resolve(process.cwd(), 'captures/examine')), preset = arg('--preset', 'high'), thing = arg('--thing', 'alarm_clock_01');
mkdirSync(shots, { recursive: true });

await withPage({ gpu: 'igpu', width: 960, height: 540, query: '?menu&intro=0&gate=0&fresh&preset=low&world=city&explore=0&hunt=0' }, async (page, messages) => {
  const E = (f, a) => page.evaluate(f, a);
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.menu, null, { timeout: 600000 });
  await E(() => {
    const app = window.__lab.app; app.paused = true;
    window.__X = {
      app,
      step(dt) { app.time += dt; app.menu?.update(dt); if (app.play.active) app.play.update(dt); else app.cam.update(dt); app.lab.update(dt, app.time); for (const f of app.onFrame) f(dt); },
      run(sec) { for (let i = 0, n = Math.round(sec * 60); i < n; i++) this.step(1 / 60); },
      draw() { app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, false, app.play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
    };
  });
  const snap = async (name) => { const url = await E(() => window.__X.draw()); writeFileSync(resolve(shots, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); console.log('saved', name); };
  for (let i = 0; i < 200 && (await E(() => window.__X.app.menu.flow.state)) !== 'MENU_IDLE'; i++) await E(() => { window.__X.run(0.5); window.__X.draw(); });
  await E(() => window.__X.app.menu.startNewGame());
  for (let i = 0; i < 40 && (await E(() => window.__X.app.menu.flow.state)) !== 'GAMEPLAY_READY'; i++) await E(() => { window.__X.run(0.5); window.__X.draw(); });
  await E((p) => { const app = window.__X.app; app.setGraphicsPreset(p); app.play.setPaused(false); }, preset);
  await E(() => { window.__X.run(1); window.__X.draw(); });
  const piece = await E(async (name) => { const app = window.__X.app, o = await app.lab.furnisher.piece(name); if (!o) return false; o.name = 'held-thing'; window.__X.thing = o; return true; }, thing);
  if (!piece) throw new Error('no ' + thing);
  /** put the thing on the ground 1.2 m ahead, look at it, and raise it */
  const look = async (tag) => {
    await E(() => { const X = window.__X, app = X.app, p = app.play.player, o = X.thing, x = p.x - Math.sin(p.yaw) * 1.2, z = p.z - Math.cos(p.yaw) * 1.2; o.position.set(x, app.lab.groundY(x, z) + 0.9, z); app.lab.scene.add(o); o.updateMatrixWorld(true); X.run(0.3); });
    await snap(`${tag}-1-before`);
    await E(() => { const X = window.__X, st = X.app.story; st.examine.begin({ id: 'shot', root: X.thing, w: 0.16, h: 0.18, hasBack: false, takeable: false }); X.run(0.15); });
    await snap(`${tag}-2-raising`);
    await E(() => window.__X.run(1.0)); await snap(`${tag}-3-held`);
    // held: the world is paused and its blurred picture kept; count what one frame draws, and whether the street moved in a second (rain, lamps)
    const held = await E(() => { const X = window.__X, app = X.app, gl = app.renderer.gl; X.run(0.02); X.draw(); const calls = gl.info.render.calls, tris = gl.info.render.triangles; const t0 = app.lab.update === undefined ? 0 : app.time;
      const px = () => { const c = gl.getContext(); const w = c.drawingBufferWidth, h = c.drawingBufferHeight, b = new Uint8Array(w * h * 4); c.readPixels(0, 0, w, h, c.RGBA, c.UNSIGNED_BYTE, b); return b; };
      X.draw(); const a = px(); X.run(1); X.draw(); const b = px(); let moved = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) moved++;
      return { calls, triangles: tris, still: app.renderer.focus.still, movedPixelsIn1s: moved, t0 }; });
    console.log(tag, 'while held', JSON.stringify(held));
    await E(() => { const X = window.__X; X.app.story.examine.end(false); X.run(1.0); });
    await snap(`${tag}-4-put-back`);
  };
  // the same frame in the street with nothing held, for the count
  const free = await E(() => { const X = window.__X, gl = X.app.renderer.gl; X.draw(); return { calls: gl.info.render.calls, triangles: gl.info.render.triangles }; });
  console.log('street, nothing held', JSON.stringify(free));
  await look('street');
  // right up against a house wall, facing it
  const wall = await E(() => {
    const app = window.__X.app, p = app.play.player, L = app.lab;
    const boxes = L.collision.all.filter((c) => c.kind === 'box' && c.tag === 'house').sort((a, b) => Math.hypot(a.cx - p.x, a.cz - p.z) - Math.hypot(b.cx - p.x, b.cz - p.z));
    for (const b of boxes) {
      const c = Math.cos(b.rot ?? 0), s = Math.sin(b.rot ?? 0);
      for (const [lx, lz] of [[b.hx + 0.42, 0], [-(b.hx + 0.42), 0], [0, b.hz + 0.42], [0, -(b.hz + 0.42)]]) {
        const x = b.cx + lx * c + lz * s, z = b.cz - lx * s + lz * c; if (L.collision.query(x, z, 0.3).some((o) => o !== b)) continue;
        p.teleport(x, z, Math.atan2(x - b.cx, z - b.cz), 0); return { x, z, house: [b.cx, b.cz] };
      }
    }
    return null;
  });
  console.log('wall spot', JSON.stringify(wall));
  await E(() => window.__X.run(0.5));
  await look('wall');
  console.log(messages.filter((m) => /error/i.test(m)).slice(0, 5).join('\n'));
});
