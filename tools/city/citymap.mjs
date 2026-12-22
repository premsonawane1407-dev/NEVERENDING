/**
 * Top-down map of the generated road network:  node tools/city/citymap.mjs [out.png] [--cx 0 --cz 0 --size 1500 --seed 7001] [--elev]
 * Roads are drawn as ribbons (colour = class), junction nodes as dots (red = dead end / cul-de-sac). With --elev the road centreline is shaded by height.
 */
import { resolve } from 'node:path';
import { vload, renderHtml, root } from './vload.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? +a[i + 1] : d; };
const out = resolve(root, a[0] && !a[0].startsWith('--') ? a[0] : 'captures/city/network.png'); const cx = opt('--cx', 0), cz = opt('--cz', 0), size = opt('--size', 1500), seed = opt('--seed', 7001), W = 1400;
await vload(['/src/city/Net.ts'], async (Net) => {
  const net = new Net.CityNet(seed); const x0 = cx - size / 2, z0 = cz - size / 2, x1 = cx + size / 2, z1 = cz + size / 2; const edges = net.edgesIn(x0, z0, x1, z1); const k = W / size;
  const X = (x) => ((x - x0) * k).toFixed(1), Z = (z) => ((z - z0) * k).toFixed(1); let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" style="background:#15181c">`;
  for (let g = Math.ceil(x0 / 100) * 100; g < x1; g += 100) svg += `<line x1="${X(g)}" y1="0" x2="${X(g)}" y2="${W}" stroke="#20252b"/>`;
  for (let g = Math.ceil(z0 / 100) * 100; g < z1; g += 100) svg += `<line y1="${Z(g)}" x1="0" y2="${Z(g)}" x2="${W}" stroke="#20252b"/>`;
  const col = { main: '#e8b04a', street: '#b9c1ca', lane: '#7f8a96' }, wid = { main: 8.5, street: 7, lane: 6 };
  for (const e of edges) { let d = ''; for (let i = 0; i <= e.n; i++) d += (i ? 'L' : 'M') + X(e.xs[i]) + ' ' + Z(e.zs[i]); svg += `<path d="${d}" fill="none" stroke="#050607" stroke-width="${wid[e.cls] * k + 3}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${col[e.cls]}" stroke-width="${wid[e.cls] * k}" stroke-linecap="round"/>`; }
  for (const n of net.nodesOf(edges)) { const deg = n.arms.length; const c = deg === 1 ? '#ff5a4a' : deg >= 4 ? '#5ad1ff' : '#fff'; svg += `<circle cx="${X(n.x)}" cy="${Z(n.z)}" r="${deg === 1 ? 5 : 3.2}" fill="${c}"/>`; }
  svg += `<text x="14" y="26" fill="#9fb0c0" font-family="Consolas,monospace" font-size="15">seed ${seed}  |  ${size} m square  |  gold = main, grey = street, dark = lane/stub  |  red = dead end, blue = 4-way</text></svg>`;
  await renderHtml(`<html><body style="margin:0">${svg}</body></html>`, out, W, W);
  const deg = {}; for (const n of net.nodesOf(edges)) deg[n.arms.length] = (deg[n.arms.length] ?? 0) + 1; console.log('edges', edges.length, 'nodes by degree', JSON.stringify(deg), '->', out);
});
