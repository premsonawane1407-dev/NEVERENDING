/**
 * Place E, his house (src/story/FinalRoom.ts), and the memory there (src/story/Memory.ts), in a real browser: the house is shut before the
 * final pursuit; once it has begun it is the lit house, its front door open and arriving at it does not end the night; inside, the table for
 * two with its pieces; with the last piece put down the memory plays (pictured at each shot) and the night ends ('THE NIGHT ENDS' with every
 * major piece found). Writes PNGs.
 *   node tools/story/final-room-shots.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/final-room'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&explore=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story && window.__lab.app.hunt, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name, dom = false) => { if (dom) { await page.screenshot({ path: resolve(out, `${name}.png`) }); return; } const u = await ev(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const m = await ev(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__shot = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
    };
    const S = app.story.story, f = S.final, d = S.hideout; if (!f || !d) return null;
    const gs = lab.gameplay.state, door = gs.door(`${f.key}:x0`);
    return { key: f.key, x: f.x, z: f.z, lit: f.lit, fromD: Math.hypot(f.x - d.x, f.z - d.z), locked: door?.locked ?? null };
  });
  console.log('place E:', m ? `house ${m.key} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)}, ${m.fromD.toFixed(0)} m from place D` : null);
  check(!!m, 'the story chose his house'); if (!m) return;
  check(m.locked === true, 'before the final pursuit its front door is locked');
  // the final pursuit begins: the hunt makes for his house, its front door open
  const begun = await ev(async (m) => {
    const app = window.__lab.app, S = window.__shot, st = app.story.story.state, H = app.hunt;
    H.hunt.met = true; S.step(5);
    for (const id of ['A.portrait', 'A.photo', 'A.letter', 'A.clipping', 'A.diary', 'B.ledger', 'B.check', 'B.matchbook', 'C.necklace', 'C.phone', 'C.polaroid', 'D.notebook', 'D.clipping', 'D.detective']) st.find(id);
    S.step(10); H.hunt.wait = 1e6;
    const g = H.goal, p = app.play.player; p.teleport(m.lit.x, m.lit.z, 0, 0); app.play.body.fresh = true;
    let d = null; for (let i = 0; i < 400 && !(d = app.lab.gameplay.doors.get(`${m.key}:x0`)); i++) { S.step(2); await new Promise((r) => setTimeout(r, 25)); }
    S.step(200);
    const hx = m.lit.house.x - p.x, hz = m.lit.house.z - p.z; p.teleport(m.lit.x - hx / Math.hypot(hx, hz) * 7, m.lit.z - hz / Math.hypot(hx, hz) * 7, Math.atan2(hx, hz) + Math.PI, 0.06); app.play.body.fresh = true; S.step(30);
    return { final: app.story.finalPursuit, goal: g ? Math.hypot(g.x - m.lit.x, g.z - m.lit.z) : null, won: H.won, door: d ? { angle: d.door.angle, locked: d.door.locked } : null };
  }, m);
  console.log(JSON.stringify(begun));
  check(begun.final && begun.goal !== null && begun.goal < 0.5, 'the final pursuit begun: the lit house is now his');
  check(!begun.won, 'arriving at its front walk does not end the night');
  check(!!begun.door && !begun.door.locked && begun.door.angle > 0.3, `its front door stands open (${begun.door ? begun.door.angle.toFixed(2) : 'none'})`);
  await save('e-front');
  // inside: the table for two and its pieces
  const inside = await ev(async (m) => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, f = app.lab.furnisher ?? app.furnisher, p = app.play.player;
    let c = null; for (let i = 0; i < 600 && !(c = window.__lab.app.story.story && app.lab.gameplay && app.story && window.__lab.app.lab && null); i++) break;
    const fur = window.__lab.app.lab.furnisher ?? null;
    for (let i = 0; i < 600; i++) { const ks = [...story.objects().keys()].filter((k) => k.startsWith('E.')); if (ks.length >= 4) break; p.teleport(m.x, m.z, p.yaw, 0); app.play.body.fresh = true; S.step(2); await new Promise((r) => setTimeout(r, 30)); }
    const objs = [...story.objects().entries()].filter(([id]) => id.startsWith('E.')).map(([id, o]) => { const v = o.root.getWorldPosition(new o.root.position.constructor()); return { id, x: v.x, y: v.y, z: v.z }; });
    const card = objs.find((o) => o.id === 'E.placecard');
    if (card) { for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, x = card.x + Math.cos(a) * 2.2, z = card.z + Math.sin(a) * 2.2; p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(4); const fl = app.lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1.0); if (fl && fl.surface !== 'concrete' && Math.hypot(p.x - x, p.z - z) < 0.2) break; }
      const dx = card.x - p.x, dz = card.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (card.y - p.y), Math.hypot(dx, dz)); S.step(40); }
    return { objs, light: !!fur };
  }, m);
  check(inside.objs.length === 4, `the final room's pieces are there (${inside.objs.map((o) => o.id).join(', ')})`);
  await save('e-table');
  // the memory: everything found, the last piece put down
  const shots = [['in', 0.6], ['room', 2.2], ['look', 4.8], ['door', 6.6], ['out', 8.4], ['back', 9.6]];
  await ev(() => { const app = window.__lab.app, st = app.story.story.state; for (const id of ['E.placecard', 'E.notice', 'E.pages', 'E.clipping']) st.find(id); app.story.examine.onDone?.('E.placecard', false); });
  const started = await ev(() => window.__lab.app.story.remembering); check(started, 'with the last piece put down, the memory plays');
  let t = 0;
  for (const [name, at] of shots) {
    const r = await ev((n) => { const app = window.__lab.app, S = window.__shot; S.step(n); for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, app.play.overlay); return { on: app.play.intro.on, her: !!app.stage.current?.visible }; }, Math.round((at - t) * 60)); t = at;
    console.log(name, JSON.stringify(r)); await save(`m-${name}`, true);
  }
  await ev(() => { const app = window.__lab.app; window.__shot.step(60 * 5); for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, app.play.overlay); }); await save('truth-shot', true);
  const end = await ev(() => { const app = window.__lab.app, S = window.__shot; S.step(60 * 5); return { remembering: app.story.remembering, won: app.hunt.won, intro: app.play.intro.on, title: document.body.innerText.includes('THE NIGHT ENDS') }; });
  console.log(JSON.stringify(end));
  check(!end.remembering && !end.intro, 'the memory ends and gives the view back');
  check(end.won && end.title, 'with every major piece found, the night ends: THE NIGHT ENDS');
  await save('e-end', true);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
