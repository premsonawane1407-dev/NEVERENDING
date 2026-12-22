/**
 * Terrain audit: compares the height the player stands on (Lab.ground sampler) with the height of the ground meshes that are actually drawn
 * (ray cast straight down), on a dense grid over the whole street. Finds floating / buried surfaces, holes and seams.
 *   node tools/perf/terrain-audit.mjs [--flat] [--step 0.6]
 */
import { withPage } from './browser.mjs';
const a = process.argv.slice(2); const step = +(a[a.indexOf('--step') + 1] || 0.6);
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh' + (a.includes('--flat') ? '&flat' : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate((step) => {
    const lab = window.__lab.app.lab, s = { y: 0, surface: '' }; const zones = { road: [0, 3.5], 'curb+walk': [3.5, 5.2], 'near lawn': [5.2, 13.4], yards: [13.4, 35], far: [35, 80] };
    const acc = {}; for (const k in zones) acc[k] = { n: 0, holes: 0, sum: 0, over3: 0, over8: 0, max: 0, worst: [] };
    for (let z = 43; z > -213; z -= step) for (let x = -79; x <= 79; x += step * 1.3) {
      const d = Math.abs(x); if (d < 5.7 && lab.grade.wallHeight(x < 0 ? -1 : 1, z) > 0.05) continue;   // top of a retaining wall: drawn, but not ground the player stands on
      const zone = Object.keys(zones).find((k) => d >= zones[k][0] && d < zones[k][1]); if (!zone) continue;
      lab.ground.sample(x, z, s); const m = lab.meshGroundY(x, z); const A = acc[zone]; A.n++;
      if (m === null) { A.holes++; if (A.worst.length < 12) A.worst.push([x, z, 'HOLE']); continue; }
      const e = Math.abs(m - s.y); A.sum += e; if (e > 0.03) A.over3++; if (e > 0.08) A.over8++; if (e > A.max) A.max = e;
      A.worst.push([+x.toFixed(2), +z.toFixed(2), +e.toFixed(3), +s.y.toFixed(2), +m.toFixed(2)]); A.worst.sort((p, q) => (q[2] === 'HOLE' ? 9 : q[2]) - (p[2] === 'HOLE' ? 9 : p[2])); A.worst.length = Math.min(A.worst.length, 8);
    }
    return acc;
  }, step);
  for (const [k, v] of Object.entries(r)) console.log(`${k.padEnd(10)} n=${String(v.n).padStart(6)}  holes=${v.holes}  mean=${(v.sum / Math.max(1, v.n - v.holes) * 100).toFixed(2)} cm  >3cm=${(100 * v.over3 / v.n).toFixed(2)}%  >8cm=${(100 * v.over8 / v.n).toFixed(3)}%  max=${(v.max * 100).toFixed(1)} cm`);
  for (const [k, v] of Object.entries(r)) if (v.max > 0.03 || v.holes) console.log(`  worst in ${k}:`, JSON.stringify(v.worst.slice(0, 5)));
  console.log(messages.length ? 'console: ' + messages.slice(0, 5).join(' | ') : 'console: clean');
});
