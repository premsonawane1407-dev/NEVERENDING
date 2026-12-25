/**
 * The street corner (place C, src/story/Corner.ts) in a real browser: goes to the corner the story chose for her house, waits for its three
 * pieces to be put down, pictures each where it lies (from standing height, and close), checks each is offered from the sidewalk, then
 * examines the phone (turning it over to its label) and the instant photograph. Prints what it checked and writes PNGs.
 *   node tools/story/corner-shots.mjs [outDir] [--env night|dusk]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/corner');
const env = flag('--env', 'night'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=0&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name, dom = false) => { if (dom) { await page.screenshot({ path: resolve(out, `${name}.png`) }); return; } const u = await ev(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const corner = await ev(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__shot = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); this.step(1); },
    };
    const c = app.story.story.corner; return c ? { node: c.node, x: c.x, z: c.z, spots: c.spots } : null;
  });
  console.log('corner:', corner ? `${corner.node} at ${corner.x.toFixed(1)}, ${corner.z.toFixed(1)}` : null); check(!!corner, 'the story chose a corner near her house'); if (!corner) return;
  const placed = await ev(async (c) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player, story = app.story.story; p.teleport(c.x + 4, c.z + 4, 0, 0); app.play.body.fresh = true;
    for (let i = 0; i < 400 && story.objects().size < 3; i++) { S.step(2); await new Promise((r) => setTimeout(r, 40)); }
    return [...story.objects().keys()];
  }, corner);
  check(placed.length === 3, `its three pieces are down (${placed.join(', ')})`);
  for (const sp of corner.spots) {
    const at = await ev(async (sp) => {
      const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay;
      let ok = false; for (let k = 0; k < 8 && !ok; k++) { const a = (k / 8) * Math.PI * 2, x = sp.x + Math.cos(a) * 1.0, z = sp.z + Math.sin(a) * 1.0; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); ok = Math.hypot(p.x - x, p.z - z) < 0.06; }
      const dx = sp.x - p.x, dz = sp.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.6 - (sp.y - p.y), Math.hypot(dx, dz)); S.step(10);
      const f = g.interactions.focus; return { focus: f?.id ?? null, label: f?.label() ?? null };
    }, sp);
    check(at.focus === sp.id && at.label === 'Examine', `${sp.id}: offered from beside it (${at.focus}, ${at.label})`); await save(`c-${sp.id}`);
  }
  // the overview from the sidewalk a few steps off, as the player walking up would see it
  await ev(async (c) => { const app = window.__lab.app, S = window.__shot, p = app.play.player, sp = c.spots[1]; const dx = sp.x - c.spots[0].x, dz = sp.z - c.spots[0].z, l = Math.hypot(dx, dz) || 1; p.teleport(sp.x + dx / l * 4.5, sp.z + dz / l * 4.5, 0, 0); app.play.body.fresh = true; S.step(4); const ex = c.spots[1].x - p.x, ez = c.spots[1].z - p.z; p.yaw = Math.atan2(-ex, -ez); p.pitch = -0.45; S.step(20); }, corner);
  await save('c-overview');
  for (const id of ['C.phone', 'C.polaroid', 'C.necklace']) {
    const sp = corner.spots.find((s) => s.id === id);
    const ex = await ev(async (sp) => {
      const app = window.__lab.app, S = window.__shot, p = app.play.player, story = app.story;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, x = sp.x + Math.cos(a) * 0.8, z = sp.z + Math.sin(a) * 0.8; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); if (Math.hypot(p.x - x, p.z - z) < 0.06) break; }
      const dx = sp.x - p.x, dz = sp.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.6 - (sp.y - p.y), Math.hypot(dx, dz)); S.step(10);
      S.tap('KeyE'); S.step(45); return { active: story.examine.active, found: story.story.state.has(sp.id) };
    }, sp);
    check(ex.active && ex.found, `${id}: examined and added to the journal`); await save(`x-${id}-front`);
    if (id === 'C.phone') { await ev(() => { const app = window.__lab.app, S = window.__shot; for (let i = 0; i < 60; i++) { app.play.input.injectMouse(12, 0); S.step(1); } S.step(50); }); const b = await ev(() => window.__lab.app.story.story.state.sawBack('C.phone')); check(b, 'the phone turned over shows its label'); await save('x-C.phone-back'); await save('x-C.phone-back-ui', true); }
    await ev(() => { window.__shot.tap('KeyE'); window.__shot.step(40); });
  }
  await ev(() => { window.__shot.tap('KeyJ'); window.__shot.step(5); }); await save('journal', true);
  const taken = await ev(() => ['C.phone', 'C.polaroid', 'C.necklace'].map((id) => window.__lab.app.story.story.state.isTaken(id)));
  check(taken.every(Boolean), 'all three kept');
  const errs = messages.filter((m) => /error/i.test(m)).slice(0, 8); if (errs.length) console.log('page errors:', errs);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
