/**
 * The final pursuit beginning in a real browser (src/story/FinalPursuit.ts): with most of her night found and then a major piece of place D,
 * the story's `finalPursuit` turns on, its listeners are told once, the hunt is marked `final` and she is called while away.
 *   node tools/story/final-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&explore=0' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story && window.__lab.app.hunt, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, S = app.story, H = app.hunt.hunt; app.paused = true; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    let told = 0; S.onFinalPursuit.push(() => told++);
    H.met = true; H.retry(); H.wait = 1e6; step(10);
    const st = S.story.state;
    const majors = ['A.portrait', 'A.photo', 'A.letter', 'A.clipping', 'A.diary', 'B.ledger', 'B.check', 'B.matchbook', 'C.necklace'];
    for (const id of majors.slice(0, 7)) st.find(id); step(20);
    const before = { final: S.finalPursuit, told, wait: H.wait };
    st.find('D.notebook'); step(5);
    const after = { final: S.finalPursuit, told, huntFinal: H.final, wait: H.wait, state: H.state };
    step(30); after.told2 = told;
    return { before, after };
  });
  console.log(JSON.stringify(r));
  check(!r.before.final && r.before.told === 0, 'seven of her night\'s major pieces found: not yet');
  check(r.after.final && r.after.told === 1 && r.after.told2 === 1, 'a major piece of place D found: the final pursuit begins, its listeners told once');
  check(r.after.huntFinal && r.after.wait < 13, `the hunt is marked final and she is called (due in ${r.after.wait.toFixed(1)} s)`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
