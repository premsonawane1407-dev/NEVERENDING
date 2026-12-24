/** Connected components of a baked character (welded by position): node tools/characters/components.mjs baked.glb — tells whether hands that touch the face are separate shells. */
import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]); const n = doc.getRoot().listNodes().find((x) => x.getName() === 'LOD0'); const pr = n.getMesh().listPrimitives()[0];
const P = pr.getAttribute('POSITION').getArray(), I = pr.getIndices().getArray(), nv = P.length / 3, Q = 5000;
const wid = new Int32Array(nv), m = new Map(), pos = []; for (let i = 0; i < nv; i++) { const k = `${Math.round(P[i * 3] * Q)},${Math.round(P[i * 3 + 1] * Q)},${Math.round(P[i * 3 + 2] * Q)}`; let w = m.get(k); if (w === undefined) { w = pos.length / 3; m.set(k, w); pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } wid[i] = w; }
const W = pos.length / 3, par = Int32Array.from({ length: W }, (_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = find(wid[I[t + e]]), b = find(wid[I[t + (e + 1) % 3]]); if (a !== b) par[a] = b; }
const comp = new Map(); for (let w = 0; w < W; w++) { const r = find(w); let c = comp.get(r); if (!c) { c = { n: 0, lo: [9, 9, 9], hi: [-9, -9, -9] }; comp.set(r, c); } c.n++; for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], pos[w * 3 + k]); c.hi[k] = Math.max(c.hi[k], pos[w * 3 + k]); } }
console.log(`${W} welded vertices, ${comp.size} components`); [...comp.values()].sort((a, b) => b.n - a.n).slice(0, 14).forEach((c) => console.log(c.n, 'x', c.lo.map((v) => v.toFixed(2)).join(','), '..', c.hi.map((v) => v.toFixed(2)).join(',')));
