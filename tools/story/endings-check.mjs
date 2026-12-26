/**
 * Two of the three endings in a real browser (src/hunt/EndingShot.ts; the Truth ending is pictured by final-room-shots.mjs):
 * the Escape (the lit house reached before the final pursuit: a held shot from its porch, her weeping on the far sidewalk, then YOU GOT
 * INSIDE) and the Lost (caught in the final pursuit: THE SAME NIGHT AGAIN, and the night begins again where it began). Writes PNGs.
 *   node tools/story/endings-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/endings'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&explore=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story && window.__lab.app.hunt, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const shotAt = (secs) => ev((n) => { const app = window.__lab.app; window.__shot.step(n); for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, app.play.overlay); }, Math.round(secs * 60));
  await ev(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; play.input.locked = true; play.setPaused(false);
    window.__shot = { step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } } };
  });
  // the Escape
  const goal = await ev(async () => { const S = window.__shot, H = window.__lab.app.hunt; for (let i = 0; i < 300 && !H.goal; i++) { S.step(2); await new Promise((r) => setTimeout(r, 20)); } H.hunt.wait = 1e6; return H.goal ? { x: H.goal.x, z: H.goal.z } : null; });
  check(!!goal, 'the run has its lit house'); if (!goal) return;
  await ev(async (g) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player; p.teleport(g.x + 6, g.z + 6, 0, 0); app.play.body.fresh = true;
    for (let i = 0; i < 200; i++) { S.step(2); await new Promise((r) => setTimeout(r, 20)); }
    p.teleport(g.x, g.z, 0, 0); app.play.body.fresh = true; S.step(2);
  }, goal);
  await shotAt(3.2);
  const mid = await ev(() => { const app = window.__lab.app; return { won: app.hunt.won, intro: app.play.intro.on, her: app.stage.current?.name ?? null, card: document.body.innerText.includes('YOU GOT INSIDE') }; });
  console.log(JSON.stringify(mid)); await page.screenshot({ path: resolve(out, 'escape-shot.png') });
  check(mid.won && mid.intro && !mid.card, 'reached the lit house: the last shot holds from its porch, before the card');
  await shotAt(5);
  const after = await ev(() => { const app = window.__lab.app; return { intro: app.play.intro.on, card: document.body.innerText.includes('YOU GOT INSIDE') }; });
  check(!after.intro && after.card, 'then the Escape card: YOU GOT INSIDE'); await page.screenshot({ path: resolve(out, 'escape-card.png') });
  // the Lost
  const lost = await ev(async () => {
    const app = window.__lab.app, S = window.__shot, H = app.hunt, st = app.story.story.state;
    for (let i = 0; i < 200 && !H.overlay.ready; i++) S.step(5);
    H.again(); S.step(10); const home = H.home;
    for (const id of ['A.portrait', 'A.photo', 'A.letter', 'A.clipping', 'A.diary', 'B.ledger', 'B.check', 'D.notebook']) st.find(id); S.step(10);
    const h = H.hunt; h.met = true; h.summon(0); for (let i = 0; i < 600 && !h.visible; i++) S.step(1);
    h.grabFrom.x = h.x; h.grabFrom.z = h.z; h['go']('capture'); for (let i = 0; i < 60 * 6 && !H.overlay.ready; i++) S.step(1);
    const card = document.body.innerText.includes('THE SAME NIGHT AGAIN'), death = document.body.innerText.includes('SHE FOUND YOU');
    const again = H.retry(); S.step(10); const p = app.play.player;
    return { final: app.story.finalPursuit, visible: h.visible, card, death, again, fromHome: home ? Math.hypot(p.x - home.x, p.z - home.z) : null };
  });
  console.log(JSON.stringify(lost));
  check(lost.final && lost.card && !lost.death, 'caught in the final pursuit: the Lost card, THE SAME NIGHT AGAIN');
  check(lost.again && lost.fromHome !== null && lost.fromHome < 0.5, 'and the night begins again where it began');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
