/** Where does the time of one street context (grade + lots) go?  node tools/city/ctxcost.mjs */
import { vload } from './vload.mjs';
await vload(['/src/city/CityWorld.ts', '/src/world/Grading.ts', '/src/city/EdgeField.ts', '/src/city/Lots.ts', '/src/city/LotDress.ts'], async (CW, GR, EF, LT, LD) => {
  const w = new CW.CityWorld(7001), R = 500; const edges = w.ensure(-R, -R, R, R).slice(0, 40); const T = { ensure: 0, roadsEdge: 0, field: 0, grade: 0, plan: 0, setLots: 0, dress: 0 }; let n = 0;
  const now = () => performance.now();
  for (const e of edges) {
    let t = now(); w.ensure(e.x0 - 90, e.z0 - 90, e.x1 + 90, e.z1 + 90); T.ensure += now() - t;
    t = now(); const eg = w.roads.edge(e); T.roadsEdge += now() - t;
    t = now(); const field = new EF.EdgeField(eg, w.land); T.field += now() - t;
    t = now(); const grade = new GR.StreetGrade(field, -eg.sA, -eg.sB); T.grade += now() - t;
    t = now(); const { lots, specs } = LT.planLots(w.seed, e, eg, w.index, w.lib); T.plan += now() - t;
    t = now(); grade.setLots(specs); T.setLots += now() - t; n++;
  }
  const ctxs = edges.slice(0, 20).map((e) => w.ctx(e)); let t = now(); for (const c of ctxs) LD.dressEdge(w, c, 8); T.dress = (now() - t) * (n / ctxs.length);
  console.log(`per street (avg of ${n}), ms:`); for (const [k, v] of Object.entries(T)) console.log('  ' + k.padEnd(10) + (v / n).toFixed(2));
});
