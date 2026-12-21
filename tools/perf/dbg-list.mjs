import { withPage } from './browser.mjs';
const tag = process.argv[2] ?? 'tree';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate((tag) => { const L = window.__lab; return { hood: L.app.lab.hood, info: L.info(), list: L.app.lab.collision.all.filter((c) => c.tag === tag).map((c) => [c.kind, +(c.cx ?? c.x).toFixed(1), +(c.cz ?? c.z).toFixed(1), +(c.r ?? c.hx ?? 0).toFixed(2)]).slice(0, 400) }; }, tag);
  console.log(JSON.stringify(r.hood), JSON.stringify(r.info)); console.log(r.list.filter((c) => Math.abs(c[1]) < 14 && c[2] > -70 && c[2] < 10).map((c) => c.join(',')).join(' | '));
  console.log(messages.join('\n') || 'clean');
});
