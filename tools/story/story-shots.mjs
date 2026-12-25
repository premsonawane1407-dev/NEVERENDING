/**
 * Her house and its evidence in a real browser (stage 2): goes to the house the story chose, waits for it to be furnished, stands by each
 * piece of evidence and looks at it, examines one (raises it, turns it over to find its back, keeps it), and opens the journal. Prints
 * what it checked and writes PNGs. Steps the game by hand at 60 fps of game time, like tools/city/house-shots.mjs.
 *   node tools/story/story-shots.mjs [outDir] [--env dusk|night]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/story');
const env = flag('--env', 'dusk'); mkdirSync(out, { recursive: true });

await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=0' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name, dom = false) => { const u = await ev(() => window.__shot.png()); if (dom) await page.screenshot({ path: resolve(out, `${name}.png`) }); else writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const her = await ev(async (env) => {
    const L = window.__lab, app = L.app, play = app.play, lab = app.lab; app.paused = true; if (env !== 'dusk') await app.setTimeOfDay?.(env);
    app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__shot = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); this.step(1); },
    };
    const s = app.story.story; return s.her ? { ...s.her, spawn: lab.spawn } : null;
  }, env);
  console.log('her house:', her);
  if (!her) return;
  // walk up to it: stand 6 m off, then wait for the furniture and the evidence
  const ready = await ev(async (h) => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, p = app.play.player;
    p.teleport(h.x + 7, h.z, Math.PI / 2, 0); app.play.body.fresh = true;
    for (let i = 0; i < 600 && [...story.objects().keys()].filter((k) => k.startsWith('A.')).length < 7; i++) { S.step(2); await new Promise((r) => setTimeout(r, 60)); }
    return [...story.objects().entries()].filter(([id]) => id.startsWith('A.')).map(([id, o]) => { const v = o.root.getWorldPosition(new o.root.position.constructor()); return { id, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), rest: o.rest }; });
  }, her);
  console.log('evidence in the house:', ready);
  // each piece: stand 0.9 m away facing it, look down at it, picture it, check the prompt
  for (const it of ready) {
    const seen = await ev((it) => {
      const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay;
      // stand on the room side: try eight directions, keep the first spot the collision lets us stand at
      let best = null; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, x = it.x + Math.cos(a) * 1.05, z = it.z + Math.sin(a) * 1.05; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); const moved = Math.hypot(p.x - x, p.z - z), fl = g.floors.at(p.x, p.z, p.y + 0.3, 1.0); if (moved < 0.05 && fl && fl.surface !== 'concrete') { best = { x, z }; break; } }       // standing inside the house
      if (!best) return { id: it.id, stood: false };
      const dx = it.x - p.x, dz = it.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (it.y - p.y), Math.hypot(dx, dz)); S.step(10);
      const f = g.interactions.focus; return { id: it.id, stood: true, focus: f?.id ?? null, label: f?.label() ?? null };
    }, it);
    console.log('at', JSON.stringify(seen));
    await save(`ev-${it.id}`);
  }
  // examine the torn photograph (or the first takeable piece): raise it, turn it over, keep it
  const pick = ready.find((r) => r.id === 'A.photo') ?? ready[0];
  const ex = await ev(async (it) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay, story = app.story;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, x = it.x + Math.cos(a) * 0.8, z = it.z + Math.sin(a) * 0.8; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); if (Math.hypot(p.x - x, p.z - z) < 0.05) break; }
    const dx = it.x - p.x, dz = it.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (it.y - p.y), Math.hypot(dx, dz)); S.step(10);
    const before = g.interactions.focus?.id; S.tap('KeyE'); S.step(40);
    return { before, active: story.examine.active, found: story.story.state.has(it.id) };
  }, pick);
  console.log('examine:', ex); await save('examine-front');
  const back = await ev(async () => { const app = window.__lab.app, S = window.__shot; for (let i = 0; i < 60; i++) { app.play.input.injectMouse(12, 0); S.step(1); } S.step(50); return { back: app.story.story.state.sawBack('A.photo') }; });
  console.log('turned over:', back); await save('examine-back'); await save('examine-back-ui', true);
  const kept = await ev(async () => { const app = window.__lab.app, S = window.__shot; S.tap('KeyE'); S.step(40); return { active: app.story.examine.active, taken: app.story.story.state.isTaken('A.photo'), locked: app.play.grab.lock }; });
  console.log('kept:', kept);
  await save('examine-kept', true); await ev(() => { window.__shot.tap('KeyJ'); window.__shot.step(5); }); await save('journal', true);
  const errs = messages.filter((m) => /error/i.test(m)).slice(0, 8); if (errs.length) console.log('page errors:', errs);
});
