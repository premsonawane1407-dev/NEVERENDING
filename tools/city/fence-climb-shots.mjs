/**
 * Climbing a tall board fence (gameplay/FenceClimb.ts) in a real browser: the nearest privacy fence to the start, faced square on from 0.7 m, the
 * climb started as the use key would, and stills at set points of it, with where the player ended up.
 *   node tools/city/fence-climb-shots.mjs [out dir]     (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const out = resolve(process.argv[2] ?? resolve(root, 'captures/city/fence-climb')); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=0&scares=0&env=dusk' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.fenceClimb, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const found = await ev(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__s = {
      step(n) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 2; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/jpeg', 0.9); },
    };
    const S = window.__s, p = play.player; S.step(10); lab.flashlight.setOn(false);
    // the nearest privacy fence with open ground on both sides, its middle third
    const fences = lab.collision.all.filter((c) => c.kind === 'box' && c.top > 1.5 && c.top < 2.1).sort((a, b) => Math.hypot(a.cx - p.x, a.cz - p.z) - Math.hypot(b.cx - p.x, b.cz - p.z));
    for (const c of fences.slice(0, 40)) {
      const thinZ = c.hz <= c.hx, nx = thinZ ? -c.sin : c.cos, nz = thinZ ? c.cos : c.sin, d = 0.7 + (thinZ ? c.hz : c.hx);
      for (const k of [1, -1]) {
        const x = c.cx - nx * d * k, z = c.cz - nz * d * k; p.teleport(x, z, Math.atan2(nx * k, nz * k) + Math.PI, 0); for (let i = 0; i < 8; i++) { S.step(10); await new Promise((r) => setTimeout(r, 60)); }
        p.teleport(x, z, Math.atan2(-nx * k, -nz * k), 0); S.step(2);
        if (app.fenceClimb.tryStart()) return { x, z, nx: nx * k, nz: nz * k, top: c.top };
      }
    }
    return null;
  });
  console.log('fence', JSON.stringify(found));
  check(!!found, 'a privacy fence near the start can be climbed');
  if (!found) return;
  const times = [0, 0.1, 0.2, 0.32, 0.45, 0.56, 0.66, 0.76, 0.86, 1.0];
  let prev = 0; const track = [];
  for (const u of times) {
    const r = await ev(({ u, prev }) => {
      const app = window.__lab.app, S = window.__s, c = app.fenceClimb, p = app.play.player; const n = Math.round((u - prev) * 3.6 * 60); S.step(n);
      return { u, x: p.x, z: p.z, eye: app.lab.camera.position.y, rise: c.rise, busy: c.busy, hands: c.hands.k };
    }, { u, prev });
    track.push(r); prev = u;
    const png = await ev(() => window.__s.png()); writeFileSync(resolve(out, `climb-${String(Math.round(u * 100)).padStart(3, '0')}.jpg`), Buffer.from(png.split(',')[1], 'base64'));
  }
  await ev(() => window.__s.step(30));
  const end = await ev(() => { const app = window.__lab.app, p = app.play.player; return { x: p.x, z: p.z, busy: app.fenceClimb.busy, view: app.settings.camera.view, eye: app.lab.camera.position.y }; });
  console.log('track', JSON.stringify(track.map((t) => ({ u: t.u, eye: +t.eye.toFixed(2), hands: +t.hands.toFixed(2) }))));
  const past = (end.x - found.x) * found.nx + (end.z - found.z) * found.nz;
  check(!end.busy && past > 1.0, `she ends on the far side, ${past.toFixed(2)} m on, the climb over`);
  const peak = Math.max(...track.map((t) => t.eye)), start = track[0].eye;
  check(peak > start + 0.5, `the eye goes up over the top (${start.toFixed(2)} to ${peak.toFixed(2)} m)`);
  const errs = messages.filter((m) => /pageerror|error:/.test(m) && !/favicon|AudioContext/.test(m));
  check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
