/**
 * The detective's revolver in the story (docs/EXPANSION/GUN_PLAN.md, G6) in a real browser: goes to the empty house he rented (place D), checks
 * his page lies there alone until the final pursuit begins and then the revolver lies beside it on the same surface and is offered as "Take the revolver", takes it (examined, kept: the gun is the
 * player's, as he left it), draws it there, then finds the box of his last rounds where the story left it and takes it (one loose round on
 * Normal). Writes PNGs.
 *   node tools/gun/story-check.mjs [outDir] [--env night|dusk]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/gun-story');
const env = flag('--env', 'night'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=0&scares=0&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name, dom = false) => { if (dom) { await page.screenshot({ path: resolve(out, `${name}.png`) }); return; } const u = await ev(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const m = await ev(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__shot = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      tap(code) { play.input.injectKey(code, true); this.step(1); play.input.injectKey(code, false); this.step(1); },
      // stand inside, about `r` m from a point, looking at it
      async standBy(it, r = 0.85) {
        const p = app.play.player, g = app.lab.gameplay; let ok = false;
        for (let k = 0; k < 16 && !ok; k++) { const a = (k / 16) * Math.PI * 2, x = it.x + Math.cos(a) * r, z = it.z + Math.sin(a) * r; p.teleport(x, z, 0, 0); app.play.body.fresh = true; this.step(4); const fl = g.floors.at(p.x, p.z, p.y + 0.3, 1.0); ok = Math.hypot(p.x - x, p.z - z) < 0.05 && !!fl && fl.surface !== 'concrete'; }
        const dx = it.x - p.x, dz = it.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -Math.atan2(1.55 - (it.y - p.y), Math.hypot(dx, dz)); this.step(12); return ok;
      },
      async wait(f, n = 600) { for (let i = 0; i < n && !f(); i++) { this.step(2); await new Promise((r) => setTimeout(r, 40)); } return !!f(); },
    };
    const s = app.story.story; return s.hideout ? { ...s.hideout, rounds: s.rounds ? { ...s.rounds } : null, marlowes: s.marlowes ? { key: s.marlowes.key, x: s.marlowes.x, z: s.marlowes.z } : null } : null;
  });
  check(!!m, `the story chose place D${m ? ` (house ${m.key}); the rounds are at place ${m.rounds?.place ?? 'none'}` : ''}`); if (!m) return;
  const lying = await ev(async (m) => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, p = app.play.player; p.teleport(m.x + 6, m.z + 6, 0, 0); app.play.body.fresh = true;
    await S.wait(() => story.objects().has('D.detective')); S.step(30); await new Promise((r) => setTimeout(r, 1500)); S.step(10);
    const before = { gun: story.objects().has('D.revolver'), final: app.story.finalPursuit };
    story.state.happen('final.pursuit');                                         // the final pursuit begins (story/FinalPursuit.ts sets this when a major piece of place D is found late enough)
    await S.wait(() => story.objects().has('D.revolver'), 300);
    const o = story.objects(), pos = (id) => { const r = o.get(id)?.root; if (!r) return null; const v = r.getWorldPosition(new r.position.constructor()); return { x: v.x, y: v.y, z: v.z }; };
    const fl = app.lab.gameplay.floors.at(m.x, m.z, 1, 3);
    return { before, gun: pos('D.revolver'), page: pos('D.detective'), owned: app.play.gun.state.owned, floorY: p.y };
  }, m);
  check(!lying.before.gun && !lying.before.final, `before the final pursuit the detective\u2019s page lies there alone (${JSON.stringify(lying.before)})`);
  check(!!lying.gun && !!lying.page, 'once the final pursuit begins, the revolver is there beside his page'); if (!lying.gun || !lying.page) return;
  const apart = Math.hypot(lying.gun.x - lying.page.x, lying.gun.z - lying.page.z), dy = Math.abs(lying.gun.y - lying.page.y);
  check(apart > 0.08 && apart < 0.3 && dy < 0.01, `the revolver lies beside the page on the same surface (${apart.toFixed(2)} m apart, ${dy.toFixed(3)} m higher)`);
  check(!lying.owned, 'the player has no gun before taking it');
  const carry0 = await ev(() => { const play = window.__lab.app.play; play.setPaused(true); const t = document.querySelector('#pm-carry'); const r = { shown: t?.style.display === 'block', text: t?.textContent ?? '' }; play.setPaused(false); window.__shot.step(2); return r; });
  check(!carry0.shown, 'the pause card carries no revolver line before it is found');
  // a close look from above with the room's own light (the torch's hot spot washes a small table out at arm's length)
  await ev(async (it) => { const app = window.__lab.app, S = window.__shot, p = app.play.player; await S.standBy(it, 0.6); app.lab.flashlight.setOn(false); p.pitch = -1.05; S.step(8); }, lying.gun); await save('g6-on-the-table');
  await ev(() => { window.__lab.app.lab.flashlight.setOn(true); window.__shot.step(4); });
  const dims = await ev(() => { const o = window.__lab.app.story.story.objects().get('D.revolver'); return { w: o.w, h: o.h }; }); console.log('revolver face (m):', JSON.stringify(dims));
  const offer = await ev(async (it) => { const app = window.__lab.app, S = window.__shot; const ok = await S.standBy(it, 0.75); const f = app.lab.gameplay.interactions.focus; return { ok, id: f?.id ?? null, label: f?.label() ?? null }; }, lying.gun);
  check(offer.id === 'D.revolver' && offer.label === 'Take the revolver', `it is offered as "Take the revolver" (${JSON.stringify(offer)})`); await save('g6-beside-the-page');
  // the room, a step back
  await ev((it) => { const app = window.__lab.app, S = window.__shot, p = app.play.player; const dx = p.x - it.x, dz = p.z - it.z, l = Math.hypot(dx, dz) || 1; p.teleport(it.x + dx / l * 2.2, it.z + dz / l * 2.2, 0, 0); app.play.body.fresh = true; S.step(4); const ex = it.x - p.x, ez = it.z - p.z; p.yaw = Math.atan2(-ex, -ez); p.pitch = -0.3; S.step(20); }, lying.gun); await save('g6-the-room');
  const took = await ev(async (it) => {
    const app = window.__lab.app, S = window.__shot, story = app.story; await S.standBy(it, 0.75);
    S.tap('KeyE'); S.step(45); const held = story.examine.active; return { held };
  }, lying.gun);
  check(took.held, 'taking it brings it up to look at'); await save('g6-examined');
  const kept = await ev(async () => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, g = app.play.gun; S.tap('KeyE'); S.step(10);
    await S.wait(() => g.state.owned, 300); S.step(5);
    return { owned: g.state.owned, live: g.cylinder.live(), fired: g.cylinder.fired(), loose: g.loose, taken: story.state.isTaken('D.revolver'), journal: story.state.journal().some((j) => j.id === 'D.revolver'), kept: story.state.gun, offered: app.lab.gameplay.interactions.focus?.id === 'D.revolver', lyingThere: !!story.objects().get('D.revolver')?.root.parent?.parent };
  });
  check(kept.owned && kept.live === 2 && kept.fired === 4, `kept: the gun is the player's, as he left it (${kept.live} live, ${kept.fired} fired)`);
  check(kept.taken && kept.journal && !!kept.kept, `in the journal and kept for the next visit (${JSON.stringify(kept.kept)})`);
  check(!kept.offered, 'it is no longer offered where it lay');
  const drawn = await ev(async () => { const app = window.__lab.app, S = window.__shot, g = app.play.gun; S.tap('Digit1'); S.step(90); return { phase: g.state.phase, drawn: g.state.drawn, view: !!app.play.view.gun }; });
  check(drawn.view && drawn.drawn >= 1, `drawn in the house (${JSON.stringify(drawn)})`); await save('g6-drawn');
  await ev(() => { const S = window.__shot, p = window.__lab.app.play; p.input.injectKey('Mouse2', true); S.step(60); }); await save('g6-aimed');
  await ev(() => { const S = window.__shot, p = window.__lab.app.play; p.input.injectKey('Mouse2', false); S.step(30); S.tap('Digit1'); S.step(80); });
  // the box of rounds, where the story left it
  if (!m.rounds) { check(false, 'Normal has a loose round, so a box should be left'); return; }
  const at = m.rounds.place === 'B' ? m.marlowes : m;
  const box = await ev(async (at) => {
    const app = window.__lab.app, S = window.__shot, story = app.story.story, p = app.play.player; p.teleport(at.x + 6, at.z + 6, 0, 0); app.play.body.fresh = true;
    const ok = await S.wait(() => story.objects().has('D.rounds')); if (!ok) return null; const r = story.objects().get('D.rounds').root, v = r.getWorldPosition(new r.position.constructor()); return { x: v.x, y: v.y, z: v.z };
  }, at);
  check(!!box, `the box of rounds is left at place ${m.rounds.place}`); if (!box) return;
  const got = await ev(async (it) => {
    const app = window.__lab.app, S = window.__shot, story = app.story, g = app.play.gun, before = g.loose; await S.standBy(it, 0.75);
    const f = app.lab.gameplay.interactions.focus?.id ?? null; S.tap('KeyE'); S.step(45); const held = story.examine.active; return { f, held, before };
  }, box);
  check(got.f === 'D.rounds' && got.held, 'the box is offered and looked at'); await save('g6-rounds-box');
  const pocket = await ev(async () => { const app = window.__lab.app, S = window.__shot, g = app.play.gun; S.tap('KeyE'); await S.wait(() => !app.story.examine.active, 200); S.step(5); return { loose: g.loose, kept: app.story.story.state.gun }; });
  check(pocket.loose === got.before + 1 && pocket.kept?.loose === pocket.loose, `one loose round in the coat on Normal, and kept (${JSON.stringify(pocket)})`);
  const carry = await ev(() => { const play = window.__lab.app.play; play.setPaused(true); const t = document.querySelector('#pm-carry'); return { shown: t?.style.display === 'block', text: t?.textContent ?? '' }; });
  check(carry.shown && /Revolver \(\.38\), one loose round/.test(carry.text) && !/live|fired/i.test(carry.text), `the pause card lists the revolver and the loose round, not the cylinder ("${carry.text}")`); await save('g6-pause-card', true);
  await ev(() => { window.__lab.app.play.setPaused(false); window.__shot.step(2); });
  await ev(() => { window.__shot.tap('KeyJ'); window.__shot.step(5); }); await save('g6-journal', true);
  const errs = messages.filter((m) => /error/i.test(m)).slice(0, 8); if (errs.length) console.log('page errors:', errs);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
