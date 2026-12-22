/**
 * Top-down map of the planned city: road surface (shaded by height), junction polygons, lot rectangles (colour = zone) with house footprints.
 *   node tools/city/lotmap.mjs [out.png] [--cx 0 --cz 0 --size 700 --seed 7001]
 */
import { resolve } from 'node:path';
import { vload, renderHtml, root } from './vload.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? +a[i + 1] : d; };
const out = resolve(root, a[0] && !a[0].startsWith('--') ? a[0] : 'captures/city/lots.png'); const cx = opt('--cx', 0), cz = opt('--cz', 0), size = opt('--size', 700), seed = opt('--seed', 7001), W = 1400;
await vload(['/src/city/CityWorld.ts', '/src/city/EdgeField.ts'], async (CW, EF) => {
  const world = new CW.CityWorld(seed); const x0 = cx - size / 2, z0 = cz - size / 2, x1 = cx + size / 2, z1 = cz + size / 2; const edges = world.ensure(x0, z0, x1, z1); const k = W / size;
  const X = (x) => ((x - x0) * k).toFixed(1), Z = (z) => ((z - z0) * k).toFixed(1); const P = { x: 0, z: 0, tx: 0, tz: 0 };
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" style="background:#1b2216">`;
  // height shading of the lawn: sample the ground on a coarse grid
  const hs = []; let lo = Infinity, hi = -Infinity; const step = size / 70; const g = { y: 0, surface: 'grass' };
  for (let j = 0; j < 70; j++) for (let i = 0; i < 70; i++) { world.surfaceAt(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step, g); hs.push(g.y); lo = Math.min(lo, g.y); hi = Math.max(hi, g.y); }
  for (let j = 0; j < 70; j++) for (let i = 0; i < 70; i++) { const t = (hs[j * 70 + i] - lo) / Math.max(0.01, hi - lo); const c = `rgb(${Math.round(24 + 70 * t)},${Math.round(40 + 90 * t)},${Math.round(24 + 30 * t)})`; svg += `<rect x="${(i * step * k).toFixed(1)}" y="${(j * step * k).toFixed(1)}" width="${(step * k + 1).toFixed(1)}" height="${(step * k + 1).toFixed(1)}" fill="${c}"/>`; }
  const zc = { established: '#79a35b', quiet: '#4e8a6a', neglected: '#a9834a' };
  const quad = (e, s0, s1, l0, l1) => { const pts = []; for (const [s, l] of [[s0, l0], [s1, l0], [s1, l1], [s0, l1]]) { EF.frameToWorld(e, s, l, P); pts.push(`${X(P.x)},${Z(P.z)}`); } return pts.join(' '); };
  for (const e of edges) {
    const c = world.ctx(e);
    for (const l of c.lots) {
      const sN = -l.zNear, sF = -l.zFar; svg += `<polygon points="${quad(e, sN, sF, l.side * 5.2, l.side * l.backD)}" fill="${zc[l.zone]}" fill-opacity="0.28" stroke="${zc[l.zone]}" stroke-width="0.8"/>`;
      const v = world.lib.variants[l.variant]; const m = l.side < 0 ? -1 : 1; const ext = v.parts.extent, D = v.parts.footprint.d;
      // house footprint: along the street from z0 - m*ext.max.. ; depth from HOUSE_FRONT_X
      const s0 = -(l.z0 - m * ext.min), s1 = -(l.z0 - m * ext.max); svg += `<polygon points="${quad(e, Math.min(s0, s1), Math.max(s0, s1), l.side * 13.4, l.side * (13.4 + D))}" fill="#e8dcc0" fill-opacity="0.9"/>`;
    }
  }
  for (const e of edges) { let d = ''; for (let i = 0; i <= e.n; i++) d += (i ? 'L' : 'M') + X(e.xs[i]) + ' ' + Z(e.zs[i]); const w = (e.cls === 'main' ? 8 : 7) * k; svg += `<path d="${d}" fill="none" stroke="#c9c6bd" stroke-width="${w + 3.4 * k}" stroke-linecap="butt"/><path d="${d}" fill="none" stroke="#2b2d31" stroke-width="${w}" stroke-linecap="butt"/>`; }
  for (const n of world.net.nodesOf(edges)) { const r = world.roads.node(n).ring(); let d = ''; for (let i = 0; i < r.n; i++) d += (i ? 'L' : 'M') + X(r.pts[i * 2]) + ' ' + Z(r.pts[i * 2 + 1]); svg += `<path d="${d}Z" fill="#2b2d31" stroke="#c9c6bd" stroke-width="2"/>`; }
  svg += `<text x="14" y="26" fill="#e6efe0" font-family="Consolas,monospace" font-size="15">seed ${seed} | ${size} m | land ${lo.toFixed(1)}..${hi.toFixed(1)} m (lighter = higher) | lots: green established, teal quiet, tan neglected</text></svg>`;
  await renderHtml(`<html><body style="margin:0">${svg}</body></html>`, out, W, W);
  let lots = 0; for (const e of edges) lots += world.ctx(e).lots.length; console.log('edges', edges.length, 'lots', lots, 'land', lo.toFixed(2), hi.toFixed(2), '->', out);
});
