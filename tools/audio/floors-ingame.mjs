/**
 * The new floors in the running game (stage 5g, docs/EXPANSION/STAGE5_SOUND.md "Carpet, broken glass and iron"): walks on a bedroom's fitted carpet,
 * over broken glass (a thrown picture frame's, laid down here), and over a storm inlet's grate in the gutter, and checks the ground under the feet
 * and the recordings each step played. Takes a picture of each. Steps the game by hand.
 *   node tools/audio/floors-ingame.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5245'; process.env.PERF_NO_HMR = '1';
const out = resolve(root, process.argv[2] ?? 'captures/floors'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&hunt=now&scares=0' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const setup = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab;
    app.paused = true; app.hunt.hunt.stop(); app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const body = app.hunt.body, played = window.__played = [];
    const was = body.sfx.play.bind(body.sfx); body.sfx.play = (name, ...a) => { played.push(name); return was(name, ...a); };
    window.__S = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      async walk(secs) { played.length = 0; const k = play.input.down; k.add('KeyW'); const seen = new Set(); for (let i = 0; i < secs * 60; i++) { this.step(1); seen.add(play.player.surface); if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } k.delete('KeyW'); this.step(10); return { seen: [...seen], played: [...new Set(played)] }; },
    };
    await body.host.ctx.resume(); window.__S.step(30); await new Promise((r) => setTimeout(r, 1500)); return true;
  });
  const save = async (n) => { const url = await page.evaluate(() => window.__S.png()); writeFileSync(resolve(out, `${n}.png`), Buffer.from(url.split(',')[1], 'base64')); };
  // 1. a bedroom
  const bed = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, f = lab.furnisher, S = window.__S;
    const houses = [...f.known.values()].sort((a, b) => Math.hypot(a.x - play.player.x, a.z - play.player.z) - Math.hypot(b.x - play.player.x, b.z - play.player.z));
    for (const h of houses.slice(0, 12)) {
      const ov = lab.city.world.lib.open(h.variant); const room = ov?.shell.plan.rooms.find((q) => q.kind === 'bedroom'); if (!room) continue;
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw), w = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c];
      const [ax, az] = w(room.x0 + 0.5, (room.z0 + room.z1) / 2), [bx, bz] = w(room.x1 - 0.4, (room.z0 + room.z1) / 2);
      play.player.teleport(ax, az, Math.atan2(-(bx - ax), -(bz - az)), -0.35); for (let i = 0; i < 40; i++) { S.step(4); await new Promise((r) => setTimeout(r, 60)); if (f.furnished(h.key)) break; }
      S.step(20); lab.flashlight.setOn(true); const sf = play.player.surface; if (sf !== 'carpet') continue;
      window.__room = { ax, az, bx, bz }; return { house: h.id, surface: sf, len: +(room.x1 - room.x0).toFixed(1) };
    }
    return { error: 'no bedroom found' };
  });
  console.log('bedroom', JSON.stringify(bed));
  if (!bed.error) { await save('1-bedroom-carpet'); const w = await page.evaluate(() => window.__S.walk(1.6)); console.log(JSON.stringify(w)); check(w.seen.includes('carpet') && w.played.includes('step_carpet'), `walking on the bedroom carpet plays the carpet steps (${w.played.join(', ')})`); }
  else check(false, bed.error);
  // 2. broken glass, laid where the player stands (as a thrown picture frame leaves it)
  const g = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, S = window.__S, p = play.player, r = window.__room;
    play.player.teleport(r.ax, r.az, p.yaw, -0.6); S.step(5); const fx = p.x - Math.sin(p.yaw) * 0.9, fz = p.z - Math.cos(p.yaw) * 0.9; app.glass.scatter(fx, lab.groundY(fx, fz), fz, 5); p.pitch = -0.9; S.step(5);
    return { patches: app.glass.count };
  });
  await save('2-broken-glass');
  { const w = await page.evaluate(() => window.__S.walk(1.4)); console.log(JSON.stringify(w)); check(w.played.includes('glass_crunch'), `walking over the glass crunches (${w.played.join(', ')}; ${g.patches} patch)`); }
  // 3. a storm inlet's grate in a gutter
  const m = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, S = window.__S, w = lab.city.world, o = { y: 0, surface: 'asphalt' }, p = play.player;
    const { frameToWorld } = await import('/src/city/EdgeField.ts'), P = { x: 0, z: 0, tx: 0, tz: 0 }, cands = [];
    for (const c of w.ctxs.values()) for (const zi of c.grade.inlets) for (const lat of [-3.22, 3.22]) { frameToWorld(c.e, -zi, lat, P); w.surfaceAt(P.x, P.z, o); cands.push({ x: P.x, z: P.z, tx: P.tx, tz: P.tz, ok: o.surface === 'metal', d: Math.hypot(P.x - p.x, P.z - p.z) }); }
    const g = cands.filter((c) => c.ok).sort((a, b) => a.d - b.d)[0];
    if (g) { p.teleport(g.x - g.tx * 1.6, g.z - g.tz * 1.6, Math.atan2(-g.tx, -g.tz), -0.5); for (let i = 0; i < 20; i++) { S.step(3); await new Promise((rr) => setTimeout(rr, 40)); } return { x: +g.x.toFixed(1), z: +g.z.toFixed(1), of: cands.length, metal: cands.filter((c) => c.ok).length }; }
    if (cands.length) return { error: `${cands.length} inlets, none reads as metal under the foot` };
    return { error: 'no grate within 160 m' };
  });
  console.log('grate', JSON.stringify(m));
  if (!m.error) { await save('3-drain-grate'); const w = await page.evaluate(() => window.__S.walk(2.2)); console.log(JSON.stringify(w)); check(w.seen.includes('metal') && w.played.includes('metal_clank'), `walking over the grate rings the iron (${w.played.join(', ')})`); }
  else check(false, m.error);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(`pictures in ${out}`); console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
