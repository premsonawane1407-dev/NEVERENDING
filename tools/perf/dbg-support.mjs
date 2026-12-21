import { withPage } from './browser.mjs';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const rows = await page.evaluate(() => {
    const play = window.__lab.app.play; play.enter(); const v = play.view; const G = v.constructor.GRIP; const base = { ...G.support }; const out = [];
    v.twoHands = true;
    for (const dir of [1, -1]) for (const psi of [60, 150, 240, 330]) for (const phi of [20, 45, 70]) {
      const squeeze = 0.06, z = -0.03; G.support = { ...base, dir, psi, phi }; v.buildHands(); const s = v.hands[1].stats; out.push({ dir, psi, phi, ...s });
    }
    G.support = base; return out;
  });
  rows.sort((a, b) => (a.pen - b.pen) || (b.touch - a.touch));
  for (const r of rows.slice(0, 8)) console.log(JSON.stringify(r)); console.log('...worst', JSON.stringify(rows[rows.length - 1])); console.log(messages.join('\n') || 'clean');
});
