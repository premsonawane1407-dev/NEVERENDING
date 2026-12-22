/**
 * Retainer paths of objects that appeared between lap 1 and lap 3 (shortest path from the GC roots), grouped by path shape.
 *   PERF_PORT=5191 node tools/city/heapretain.mjs [NodeName=WebGLVertexArrayObject] [maxDepth=14]
 */
import { createWriteStream, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withPage } from '../perf/browser.mjs';
const target = process.argv[2] ?? 'WebGLVertexArrayObject', maxDepth = +(process.argv[3] ?? 14);
const load = (file) => { const j = JSON.parse(readFileSync(file, 'utf8')); const nf = j.snapshot.meta.node_fields, ef = j.snapshot.meta.edge_fields; return { j, nf, ef, N: nf.length, E: ef.length, nodeTypes: j.snapshot.meta.node_types[0], edgeTypes: j.snapshot.meta.edge_types[0] }; };
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page);
  const lap = () => page.evaluate(() => { const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const dx = -Math.sin(0.5), dz = -Math.cos(0.5);
    for (let i = 0; i < 60; i++) { const k = i < 30 ? i : 59 - i; const x = sp.x + dx * 10 * k, z = sp.z + dz * 10 * k; lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); for (let u = 0; u < 12; u++) city.update(x, z, 5); if (i % 10 === 0) app.still(12); } while (city.stats.queued > 0) city.update(sp.x, sp.z, 50); });
  const snap = async (name) => { await page.evaluate(() => { gc(); gc(); }); const file = join(tmpdir(), name); const out = createWriteStream(file); cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => out.write(e.chunk)); await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); await new Promise((r) => out.end(r)); cdp.removeAllListeners('HeapProfiler.addHeapSnapshotChunk'); return file; };
  await lap(); const fa = await snap('retain_a.json'); await lap(); await lap(); const fb = await snap('retain_b.json');
  const A = load(fa), B = load(fb); const idA = new Set(); { const ii = A.nf.indexOf('id'); for (let i = 0; i < A.j.nodes.length; i += A.N) idA.add(A.j.nodes[i + ii]); }
  const nodes = B.j.nodes, edges = B.j.edges, strs = B.j.strings, nT = B.nf.indexOf('type'), nN = B.nf.indexOf('name'), nId = B.nf.indexOf('id'), nEc = B.nf.indexOf('edge_count'); const n = nodes.length / B.N;
  const eT = B.ef.indexOf('type'), eN = B.ef.indexOf('name_or_index'), eTo = B.ef.indexOf('to_node'); const first = new Int32Array(n + 1); { let e = 0; for (let i = 0; i < n; i++) { first[i] = e; e += nodes[i * B.N + nEc]; } first[n] = e; }
  const weak = B.edgeTypes.indexOf('weak'), shortcut = B.edgeTypes.indexOf('shortcut'), elementT = B.edgeTypes.indexOf('element'), hiddenT = B.edgeTypes.indexOf('hidden'), internalT = B.edgeTypes.indexOf('internal');
  const parent = new Int32Array(n).fill(-2), pedge = new Int32Array(n).fill(-1); parent[0] = -1; const q = new Int32Array(n); let qh = 0, qt = 0; q[qt++] = 0;
  while (qh < qt) { const u = q[qh++]; for (let e = first[u]; e < first[u + 1]; e++) { const t = edges[e * B.E + eT]; if (t === weak || t === shortcut) continue; const v = edges[e * B.E + eTo] / B.N; if (parent[v] !== -2) continue; parent[v] = u; pedge[v] = e; q[qt++] = v; } }
  const nm = (i) => { const t = B.nodeTypes[nodes[i * B.N + nT]]; return `${t === 'object' || t === 'native' ? '' : '(' + t + ') '}${String(strs[nodes[i * B.N + nN]]).slice(0, 42)}`; };
  const en = (e) => { const t = edges[e * B.E + eT]; const x = edges[e * B.E + eN]; return t === elementT || t === hiddenT ? `[${t === elementT ? x : 'h'}]` : '.' + String(strs[x]).slice(0, 28); };
  const sigs = new Map(); let found = 0;
  for (let i = 0; i < n; i++) { if (String(strs[nodes[i * B.N + nN]]) !== target || idA.has(nodes[i * B.N + nId])) continue; found++; const path = []; let v = i, d = 0; while (v > 0 && d < maxDepth) { path.push(`${nm(v)}`); path.push(en(pedge[v])); v = parent[v]; d++; } const sig = path.reverse().join(' '); sigs.set(sig, (sigs.get(sig) ?? 0) + 1); }
  console.log(`new "${target}" objects between lap 1 and lap 3: ${found}`); for (const [s, c] of [...sigs].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(String(c).padStart(5), '\n     ', s);
  unlinkSync(fa); unlinkSync(fb); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
