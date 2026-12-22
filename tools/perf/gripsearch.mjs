/**
 * Grid search of the grip for the loaded hands (main or mirrored support hand): maximise touching skin, forbid sinking in.
 *   PERF_PORT=5192 node tools/perf/gripsearch.mjs main|support   prints the best few combinations (psi, phi, z, dir)
 */
import { withPage } from './browser.mjs';
const which = process.argv[2] ?? 'main';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const res = await page.evaluate(({ which }) => {
    const play = window.__lab.app.play; play.enter(); const v = play.view; v.setTwoHands(which === 'support'); const G = v.constructor.GRIP, K = which === 'support' ? 'support' : 'main', idx = which === 'support' ? 1 : 0, out = [];
    // psi only decides WHERE around the (round) barrel the hand sits: the contact numbers do not depend on it, so one value is enough
    const psi = which === 'support' ? 140 : 40;
    for (const dir of [1, -1]) for (const phi of [0, 8, 16, 24, 32, 40, 48]) for (const z of (which === 'support' ? [-0.075, -0.06, -0.045, -0.03, -0.015, 0.0] : [0.0, 0.015, 0.03, 0.045, 0.06, 0.075])) {
      G[K] = { ...G[K], psi, phi, z, dir, depth: 0 }; v.buildHands(); const s = v.hands[idx].stats; if (!s) continue;
      out.push({ psi, phi, z, dir, touch: s.touch, pen: s.pen, penThumb: s.penThumb, thumb: s.thumbTouch, finger: s.fingerTouch, palm: s.palmTouch, score: s.touch - 5 * s.pen });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 14);
  }, { which });
  for (const r of res) console.log(JSON.stringify(r));
});
