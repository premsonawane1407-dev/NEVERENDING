/**
 * Her free hand on a door (player/locomotion/DoorReach.ts), from behind the shoulder: the nearest walk-in house's front door opened (F), five moments across
 * the reach, and a locked door tried. Steps the game by hand.
 * node tools/perf/door-reach-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/door-reach'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    window.__s = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); },
      /** stand `back` m in front of the door's handle (on the side it opens away from), facing it; the view turned `a` round to her left */
      at(r, back, a) { const d = r.door, s = d.spec, h = d.handle({ x: 0, z: 0 }), inward = s.closedAt + s.swing * Math.PI / 2, nx = Math.cos(inward), nz = Math.sin(inward), p = play.player;
        const x = h.x - nx * back, z = h.z - nz * back; p.teleport(x, z, Math.atan2(-nx, -nz), -0.1); play.body.fresh = true; this.step(40);
        p.yaw = Math.atan2(-nx, -nz) + a; p.pitch = -0.38; this.step(15); return { x, z }; },
    };
    for (let i = 0; i < 300 && !play.body.figure; i++) { window.__s.step(1); await new Promise((r) => setTimeout(r, 20)); }
    window.__s.step(30);
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__s.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x300', '+append', '-gravity', 'NorthWest', '-pointsize', '20', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '84', resolve(out, `${n}.jpg`)]);
  const info = {};
  for (const [name, locked] of [['01-open-front-door', false], ['02-try-locked-door', true]]) {
    const r = await page.evaluate((locked) => {
      const g = window.__lab.app.lab.gameplay, p = window.__lab.app.play.player, list = [...g.doors.values()].filter((r) => r.door.spec.id.endsWith(':x0') && r.door.locked === locked && r.door.angle < 0.01).sort((a, b) => Math.hypot(a.door.spec.hx - p.x, a.door.spec.hz - p.z) - Math.hypot(b.door.spec.hx - p.x, b.door.spec.hz - p.z));
      const rec = list[0]; if (!rec) return { error: `no ${locked ? 'locked' : 'open'} front door loaded (${g.doors.size})` };
      window.__door = rec.door.spec.id; window.__s.at(rec, 1.35, -0.35); const f = g.interactions.focus?.id; const b = window.__lab.app.play.body, shown0 = b.shown; window.__s.tap('KeyF'); return { id: rec.door.spec.id, focus: f === rec.door.spec.id, shown: shown0, active: b.doorReach.active, w: b.doorReach.weight };
    }, locked);
    if (r.error) { info[name] = r; continue; }
    const files = [], w = [];
    for (const n of [70, 18, 12, 10, 16]) { await page.evaluate((n) => { const S = window.__s, play = window.__lab.app.play; S.step(n); }, n); w.push(await page.evaluate(() => { const b = window.__lab.app.play.body, d = window.__lab.app.lab.gameplay.doors.get(window.__door).door; return { w: +b.doorReach.weight.toFixed(2), angle: +d.angle.toFixed(2), x: +window.__lab.app.play.player.x.toFixed(2), z: +window.__lab.app.play.player.z.toFixed(2), heading: +b.loco.heading.toFixed(2), toDoor: +Math.atan2(d.spec.hx + Math.cos(d.spec.closedAt) * d.spec.width * 0.88 - window.__lab.app.play.player.x, d.spec.hz + Math.sin(d.spec.closedAt) * d.spec.width * 0.88 - window.__lab.app.play.player.z).toFixed(2) }; })); files.push(await save(`${name}-${files.length}`)); }
    info[name] = { ...r, frames: w }; strip(name, files, `${locked ? 'a locked front door tried (F)' : 'a front door opened (F)'}: F from 1.35 m: she steps up and puts her free hand on it (the view kept on the door, as when you press F), 1.2 to 2.3 s`);
  }
  writeFileSync(resolve(out, 'door-reach.json'), JSON.stringify({ info, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(info)); if (messages.length) console.log(messages.slice(0, 6).join('\n'));
});
