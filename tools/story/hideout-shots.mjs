/**
 * The empty house he rented (place D, src/story/Hideout.ts) in a real browser: goes to the house the story chose in a neglected street,
 * pictures it from the sidewalk with its front door standing ajar, waits for it to be furnished, stands by each piece of evidence and checks
 * it is offered, examines each (turning it over where it has a back). Writes PNGs.
 *   node tools/story/hideout-shots.mjs [outDir] [--env night|dusk]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/hideout');
const env = flag('--env', 'dusk'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=0&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name, dom = false) => { if (dom) { await page.screenshot({ path: resolve(out, `${name}.png`) }); return; } const u = await ev(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const m = await ev(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__shot = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); this.step(1); },
    };
    const s = app.story.story.hideout; return s ? { ...s } : null;
  });
  console.log('place D:', m ? `house ${m.key} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)}` : null); check(!!m, 'the story chose an empty house in a neglected street'); if (!m) return;
  // the house from the street: its front door standing ajar
  const front = await ev(async (m) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay; p.teleport(m.x + 4, m.z + 4, 0, 0); app.play.body.fresh = true;
    let d = null; for (let i = 0; i < 300 && !(d = g.doors.get(`${m.key}:x0`)); i++) { S.step(2); await new Promise((r) => setTimeout(r, 30)); }
    if (!d) return { door: false };
    const s = d.door.spec, nx = -Math.sin(s.closedAt), nz = Math.cos(s.closedAt), mx = s.hx + Math.cos(s.closedAt) * s.width / 2, mz = s.hz + Math.sin(s.closedAt) * s.width / 2;
    const out = Math.sign((mx - m.x) * nx + (mz - m.z) * nz) || 1; p.teleport(mx + nx * out * 9, mz + nz * out * 9, 0, 0); app.play.body.fresh = true; S.step(10);
    const dx = mx - p.x, dz = mz - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = 0.05; S.step(30); return { door: true, angle: d.door.angle, locked: d.door.locked };
  }, m);
  check(front.door && front.angle > 0.3 && !front.locked, `its front door stands ajar (${front.door ? front.angle.toFixed(2) + ' rad' : 'no door'})`); await save('d-front');
  const placed = await ev(async (m) => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, p = app.play.player; p.teleport(m.x + 6, m.z + 6, 0, 0); app.play.body.fresh = true;
    const GEAR = ['D.revolver', 'D.rounds'];
    for (let i = 0; i < 600 && [...story.objects().keys()].filter((k) => k.startsWith('D.') && !GEAR.includes(k)).length < 4; i++) { S.step(2); await new Promise((r) => setTimeout(r, 40)); }
    return [...story.objects().entries()].filter(([id]) => id.startsWith('D.') && !['D.revolver', 'D.rounds'].includes(id)).map(([id, o]) => { const v = o.root.getWorldPosition(new o.root.position.constructor()); return { id, x: v.x, y: v.y, z: v.z }; });
  }, m);
  check(placed.length === 4, `his things and the detective's page are left there (${placed.map((p) => p.id).join(', ')})`);
  for (const it of placed) {
    const seen = await ev((it) => {
      const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay;
      let best = null; for (let k = 0; k < 12 && !best; k++) { const a = (k / 12) * Math.PI * 2, x = it.x + Math.cos(a) * 0.95, z = it.z + Math.sin(a) * 0.95; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); const fl = g.floors.at(p.x, p.z, p.y + 0.3, 1.0); if (Math.hypot(p.x - x, p.z - z) < 0.05 && fl && fl.surface !== 'concrete') best = { x, z }; }
      if (!best) return { stood: false };
      const dx = it.x - p.x, dz = it.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (it.y - p.y), Math.hypot(dx, dz)); S.step(10);
      const f = g.interactions.focus; return { stood: true, focus: f?.id ?? null, label: f?.label() ?? null };
    }, it);
    const shared = placed.filter((q) => q.id !== it.id && Math.hypot(q.x - it.x, q.z - it.z) < 0.35).map((q) => q.id);   // (two pieces on one table: the nearer one is offered)
    check(seen.focus === it.id || shared.includes(seen.focus), `${it.id}: offered from beside it (${JSON.stringify(seen)})`); await save(`d-${it.id}`);
    // the room as the player sees it from 2.5 m back
    if (it.id === 'D.notebook') { await ev((it) => { const app = window.__lab.app, S = window.__shot, p = app.play.player; const dx = p.x - it.x, dz = p.z - it.z, l = Math.hypot(dx, dz); p.teleport(it.x + dx / l * 2.6, it.z + dz / l * 2.6, 0, 0); app.play.body.fresh = true; S.step(4); const ex = it.x - p.x, ez = it.z - p.z; p.yaw = Math.atan2(-ex, -ez); p.pitch = -0.25; S.step(20); }, it); await save('d-room'); }
  }
  for (const id of ['D.notebook', 'D.clipping', 'D.card', 'D.detective']) {
    const it = placed.find((p) => p.id === id); if (!it) continue;
    const ex = await ev(async (it) => {
      const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay, story = app.story;
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, x = it.x + Math.cos(a) * 0.8, z = it.z + Math.sin(a) * 0.8; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); const fl = g.floors.at(p.x, p.z, p.y + 0.3, 1.0); if (Math.hypot(p.x - x, p.z - z) < 0.05 && fl && fl.surface !== 'concrete') break; }
      const dx = it.x - p.x, dz = it.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (it.y - p.y), Math.hypot(dx, dz)); S.step(10);
      S.tap('KeyE'); S.step(45); return { active: story.examine.active, found: story.story.state.has(it.id) };
    }, it);
    check(ex.active && ex.found, `${id}: examined, in the journal`); await save(`x-${id}-front`);
    if (id === 'D.clipping' || id === 'D.card') { await ev(() => { const app = window.__lab.app, S = window.__shot; for (let i = 0; i < 60; i++) { app.play.input.injectMouse(12, 0); S.step(1); } S.step(50); }); const b = await ev((id) => window.__lab.app.story.story.state.sawBack(id), id); check(b, `${id}: turned over, its back read`); await save(`x-${id}-back`, true); }
    await ev(() => { window.__shot.tap('KeyE'); window.__shot.step(40); });
  }
  await ev(() => { window.__shot.tap('KeyJ'); window.__shot.step(5); }); await save('journal', true);
  const errs = messages.filter((m) => /error/i.test(m)).slice(0, 8); if (errs.length) console.log('page errors:', errs);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
