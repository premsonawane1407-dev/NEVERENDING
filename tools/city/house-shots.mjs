/**
 * Walk-in houses checked in a real browser (stage 1 of docs/EXPANSION/PLAN.md): finds the nearest house whose front door opens, stands in
 * front of it, uses the door, walks in and looks round the rooms, tries an interior door and a locked door, and looks back out through a
 * window. Steps the game by hand (fixed 60 fps of game time) so every run is the same.
 *   node tools/city/house-shots.mjs [outDir] [--env dusk|night] [--seed N]      (E2E_SOFTWARE=1 on a machine with no GPU)
 * Prints what it checked (door opened, player got inside, floor height, walls stopped them) and writes PNGs.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/houses');
const env = flag('--env', 'dusk'), seed = flag('--seed', ''), W = Number(flag('--w', 1280)), H = Number(flag('--h', 720)), skip = Number(flag('--skip', 0));
mkdirSync(out, { recursive: true });

await withPage({ width: W, height: H, query: `?world=city&play&nogui&nohud&preset=low${seed ? `&seed=${seed}` : ''}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  const info = await page.evaluate(async ({ env, skip }) => {
    const L = window.__lab, app = L.app, play = app.play, lab = app.lab, g = lab.gameplay;
    app.paused = true; if (env !== 'dusk') await app.setTimeOfDay?.(env);
    app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const S = window.__shot = {
      dt: 1 / 60,
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += this.dt; play.update(this.dt); lab.update(this.dt, app.time); for (const f of app.onFrame) f(this.dt); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, this.dt, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key(code, down) { play.input.injectKey(code, down); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); },
      face(x, z, pitch = -0.05) { const p = play.player, dx = x - p.x, dz = z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = pitch; },
      at(x, z, yaw) { play.player.teleport(x, z, yaw, -0.05); play.body.fresh = true; },
      third(on) { app.settings.camera.view = on ? 'third' : 'first'; },
    };
    for (let i = 0; i < 300 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 20)); }
    S.step(30);
    // the nearest walk-in house with its front door unlocked
    const p = play.player, list = [...g.doors.values()].filter((r) => r.door.spec.id.endsWith(':x0') && !r.door.locked).map((r) => ({ r, d: Math.hypot(r.door.spec.hx - p.x, r.door.spec.hz - p.z) })).sort((a, b) => a.d - b.d);
    const near = list[skip]; if (!near) return { error: `no open house loaded (${g.doors.size} doors)` };
    const d = near.r.door, s = d.spec, inward = s.closedAt + s.swing * Math.PI / 2, nx = Math.cos(inward), nz = Math.sin(inward), h = d.handle({ x: 0, z: 0 });
    window.__house = { id: s.id, hx: h.x, hz: h.z, nx, nz, y: s.y };
    S.at(h.x - nx * 2.2, h.z - nz * 2.2, 0); S.face(h.x, h.z); S.step(40);
    return { id: s.id, doors: g.doors.size, items: g.interactions.size, dist: near.d, open: list.length };
  }, { env, skip });
  if (info.error) throw new Error(info.error);
  console.log('house', info);
  const save = async (name) => { const url = await page.evaluate(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); };
  const ev = (fn, a) => page.evaluate(fn, a);

  await save('01-front-door-closed');
  const focus = await ev(() => { const S = window.__shot, h = window.__house, g = window.__lab.app.lab.gameplay, p = window.__lab.app.play.player; S.at(h.hx - h.nx * 1.0, h.hz - h.nz * 1.0, 0); S.face(h.hx, h.hz); S.step(20); const f = g.interactions.focus; return { focus: f?.id ?? null, label: f?.label() ?? null, y: p.y }; });
  console.log('at the door:', focus);
  await ev(() => { const S = window.__shot; S.tap('KeyF'); S.step(70); });
  const opened = await ev(() => { const r = window.__lab.app.lab.gameplay.doors.get(window.__house.id); return { angle: r.door.angle, sounds: window.__lab.app.lab.gameplay.sounds.list.map((e) => e.kind) }; });
  console.log('door after F:', opened);
  await ev(() => { const S = window.__shot, h = window.__house; S.at(h.hx - h.nx * 2.4, h.hz - h.nz * 2.4, 0); S.face(h.hx + h.nx * 2, h.hz + h.nz * 2); S.step(30); });
  await save('02-front-door-open');
  // walk in
  const walked = await ev(() => { const S = window.__shot, h = window.__house, lab = window.__lab.app.lab, p = window.__lab.app.play.player; S.at(h.hx - h.nx * 1.2, h.hz - h.nz * 1.2, 0); S.face(h.hx + h.nx * 5, h.hz + h.nz * 5); S.key('KeyW', true); S.step(150); S.key('KeyW', false); S.step(40);
    const inside = (p.x - h.hx) * h.nx + (p.z - h.hz) * h.nz; const terrain = (() => { const o = { y: 0, surface: 'asphalt' }; lab.city.world.surfaceAt(p.x, p.z, o); return o.y; })(); return { inside, y: p.y, terrain, surface: p.surface }; });
  console.log('walked in:', walked);
  const furn = await ev(async () => { const S = window.__shot, f = window.__lab.app.lab.furnisher; for (let i = 0; i < 400 && !(f?.stats.pieces > 0); i++) { S.step(2); await new Promise((r) => setTimeout(r, 100)); } for (let i = 0; i < 10; i++) { S.step(2); await new Promise((r) => setTimeout(r, 100)); } if (!f) return null; const h = window.__house, near = [...f.houses.values()].map((q) => Math.round(Math.hypot(q.x - h.hx, q.z - h.hz))).sort((a, b) => a - b).slice(0, 4); return { ...f.stats, known: f.houses.size, nearest: near, ready: [...f.ready.entries()].filter(([, v]) => !v).map(([k]) => k), loading: f.models.size }; });
  console.log('furniture:', furn);
  await save('03-inside-third-person');
  await ev(() => { const S = window.__shot; S.third(false); S.step(20); });
  await save('04-inside-first-person');
  await ev(() => { const S = window.__shot, p = window.__lab.app.play.player; p.yaw += Math.PI / 2; S.step(10); });
  await save('05-inside-turned-left');
  await ev(() => { const S = window.__shot, p = window.__lab.app.play.player; p.yaw -= Math.PI; S.step(10); });
  await save('06-inside-turned-right');
  await ev(() => { const S = window.__shot, h = window.__house, p = window.__lab.app.play.player; S.face(h.hx - h.nx * 4, h.hz - h.nz * 4, 0); S.step(10); });
  await save('07-looking-back-out');
  for (const [i, a] of [[11, 0.5], [12, 2.0], [13, 3.6], [14, 5.0]]) { await ev((a) => { const S = window.__shot, h = window.__house, p = window.__lab.app.play.player; S.third(false); S.at(h.hx + h.nx * 0.6, h.hz + h.nz * 0.6, 0); const yaw0 = Math.atan2(-h.nx, -h.nz); p.yaw = yaw0 + a; p.pitch = -0.12; S.step(8); }, a); await save(`${i}-room-view`); }
  // a tour: each room from near one corner, looking across it to the opposite corner (first person, torch off)
  const rooms = await ev(() => { const app = window.__lab.app, f = app.lab.furnisher, id = 'in:' + window.__house.id.split(':')[0], h = f.houses.get(id), ov = app.lab.city.world.lib.open(h.variant); window.__tour = { h, rooms: ov.shell.plan.rooms }; return ov.shell.plan.rooms.map((r) => r.id); });
  for (const [i, id] of rooms.entries()) {
    await ev((i) => { const S = window.__shot, { h, rooms } = window.__tour, q = rooms[i], c = Math.cos(h.yaw), s = Math.sin(h.yaw), w = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c];
      const [ax, az] = w(q.x0 + 0.45, q.z0 + 0.45), [bx, bz] = w(q.x1 - 0.3, q.z1 - 0.3); S.third(false); S.at(ax, az, 0); S.face(bx, bz, -0.28); window.__lab.app.lab.flashlight.setOn(false); S.step(6); }, i);
    await save(`tour-${String(i).padStart(2, '0')}-${id}-a`);
    await ev((i) => { const S = window.__shot, { h, rooms } = window.__tour, q = rooms[i], c = Math.cos(h.yaw), s = Math.sin(h.yaw), w = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c];
      const [ax, az] = w(q.x1 - 0.45, q.z1 - 0.45), [bx, bz] = w(q.x0 + 0.3, q.z0 + 0.3); S.at(ax, az, 0); S.face(bx, bz, -0.28); S.step(6); }, i);
    await save(`tour-${String(i).padStart(2, '0')}-${id}-b`);
  }
  // an interior door of the same house
  const inner = await ev(() => { const S = window.__shot, g = window.__lab.app.lab.gameplay, h = window.__house, key = h.id.split(':')[0]; const ds = [...g.doors.values()].filter((r) => r.door.spec.id.startsWith(key + ':d')); if (!ds.length) return null;
    const r = ds[0], d = r.door, s = d.spec, c = d.handle({ x: 0, z: 0 }), a = s.closedAt + s.swing * Math.PI / 2; const nx = Math.cos(a), nz = Math.sin(a); S.third(true); S.at(c.x - nx * 1.0, c.z - nz * 1.0, 0); S.face(c.x, c.z, -0.1); S.step(25); const before = d.angle; const f = g.interactions.focus?.id;
    if (d.target > 0) { S.tap('KeyF'); S.step(90); } const shut = d.angle; S.tap('KeyF'); S.step(90); return { id: s.id, before, shut, after: d.angle, focus: f }; });
  console.log('inner door:', inner);
  await save('08-inner-door');
  // walls stop the player: walk at the back wall for 3 s
  const wall = await ev(() => { const S = window.__shot, h = window.__house, p = window.__lab.app.play.player; S.third(true); S.at(h.hx + h.nx * 1.5, h.hz + h.nz * 1.5, 0); S.face(h.hx + h.nx * 30, h.hz + h.nz * 30, 0); S.key('KeyW', true); S.step(240); S.key('KeyW', false); const depth = (p.x - h.hx) * h.nx + (p.z - h.hz) * h.nz; return { depth }; });
  console.log('pushed at the back for 4 s, depth into the house:', wall);
  await save('09-against-the-back');
  // a locked door: the nearest locked front door
  const locked = await ev(() => { const S = window.__shot, g = window.__lab.app.lab.gameplay, p = window.__lab.app.play.player; const ks = [...g.interactions.items?.values?.() ?? []]; const all = [...g.doors.values()].filter((r) => r.door.locked); if (!all.length) return null; const r = all[0], c = r.door.handle({ x: 0, z: 0 }), a = r.door.spec.closedAt + r.door.spec.swing * Math.PI / 2; S.at(c.x - Math.cos(a) * 1.0, c.z - Math.sin(a) * 1.0, 0); S.face(c.x, c.z, -0.1); S.step(25); const f = g.interactions.focus; S.tap('KeyF'); S.step(30); return { id: r.door.spec.id, focus: f?.id, label: f?.label(), angle: r.door.angle, heard: g.sounds.list.at(-1)?.kind, ks: ks.length }; });
  console.log('locked door:', locked);
  await save('10-locked-door');
  if (messages.length) console.log('console:', messages.slice(0, 12).join('\n'));
});
