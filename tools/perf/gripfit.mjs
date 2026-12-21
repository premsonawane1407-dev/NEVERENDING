/**
 * Grid-searches the hand placement (roll psi, finger tilt phi, position z) for the grip that hugs the barrel best
 * (many touching vertices, no penetration) subject to a natural arm direction, using the real skinned mesh.
 *   node tools/perf/gripfit.mjs [main|support]      prints the best few; paste the winner into ViewModel.GRIP
 */
import { withPage } from './browser.mjs';
const which = process.argv[2] ?? 'main';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const res = await page.evaluate(({ which }) => {
    const play = window.__lab.app.play; play.enter(); const v = play.view; const G = v.constructor.GRIP; const out = [];
    const sup = which === 'support';
    const psis = [-60, -30, 0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300];
    const phis = [0, 15, 30, 45, 60, 75, 90], zs = sup ? [-0.03] : [0.02], dirs = [1, -1];
    for (const dir of dirs) for (const psi of psis) for (const phi of phis) for (const z of zs) {
      Object.assign(G[which], { dir, psi, phi, z }); v.twoHands = true; v.buildHands();
      const h = v.hands[sup ? 1 : 0]; const st = h.stats; if (!st) continue;
      // arm must come from behind (+Z) and below/outside: wrist direction in rig space
      const wrist = h.bones.get('Bone_00').getWorldPosition(new (v.headPos.constructor)()); v.rig.worldToLocal(wrist);
      const palm = h.bones.get('Bone001_01').getWorldPosition(new (v.headPos.constructor)()); v.rig.worldToLocal(palm);
      const arm = wrist.clone().sub(palm).normalize();
      const armOK = arm.z > 0.3 && arm.y < 0.0 && (sup ? arm.x < -0.05 : arm.x > 0.05);
      const score = st.palmTouch + 2 * st.thumbTouch + 2 * st.fingerTouch - 8 * st.pen - (armOK ? 0 : 600);
      out.push({ dir, psi, phi, z, score: +score.toFixed(0), touch: st.touch, pen: st.pen, finger: st.fingerTouch, palm: st.palmTouch, thumb: st.thumbTouch, armOK, arm: arm.toArray().map((x) => +x.toFixed(2)) });
    }
    out.sort((a, b) => b.score - a.score); return out.slice(0, 10);
  }, { which });
  for (const r of res) console.log(JSON.stringify(r));
  console.log(messages.length ? messages.join('\n') : 'console clean');
});
