/** Where do the downloaded-model buildings land?  node tools/city/landmarks.mjs [--radius 450] [--seed 7001] */
import { vload } from './vload.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const R = +opt('--radius', 450), seed = +opt('--seed', 7001);
await vload(['/src/city/CityWorld.ts', '/src/city/CityScene.ts', '/src/city/GlbHouses.ts', '/src/city/HouseLibrary.ts', '/src/city/EdgeField.ts'], async (CW, SC, GH, HL, EF) => {
  const dims = { us_house_a: [9.69, 7.76], suburban_house_b: [16.43, 15.58], modern_house_c: [17.7, 11.7], rusty_house: [9.86, 11.99] };
  const lib = new HL.HouseLibrary(null); for (const spec of GH.GLB_HOUSES) { const [w, d] = dims[spec.name]; lib.addGlb({ spec: { ...spec, ...(spec.shell ? {} : {}) }, layers: [], w, d, h: 8, triangles: 0 }); }
  const world = new CW.CityWorld(seed, lib), sp = SC.findSpawn(world); console.log('spawn', sp.x.toFixed(0), sp.z.toFixed(0));
  const es = world.ensure(sp.x - R, sp.z - R, sp.x + R, sp.z + R); const count = {}; const P = { x: 0, z: 0, tx: 0, tz: 0 }; const near = [];
  for (const e of es) for (const l of world.ctx(e).lots) { const v = lib.variants[l.variant]; if (!v.glb) continue; EF.frameToWorld(e, -l.zc, l.side * 20, P); const n = v.glb.spec.name; count[n] = (count[n] ?? 0) + 1; const door = { x: 0, z: 0, tx: 0, tz: 0 }; EF.frameToWorld(e, -l.doorZ, l.side * 10.5, door); const out = { x: 0, z: 0, tx: 0, tz: 0 }; EF.frameToWorld(e, -l.doorZ, l.side * 3.5, out); near.push([Math.hypot(P.x - sp.x, P.z - sp.z) | 0, n, P.x | 0, P.z | 0, l.zone, e.id, l.side, 'door', +door.x.toFixed(1), +door.z.toFixed(1), 'street', +out.x.toFixed(1), +out.z.toFixed(1)]); }
  near.sort((x, y) => x[0] - y[0]); console.log(JSON.stringify(count), 'lots total in radius', es.reduce((s, e) => s + world.ctx(e).lots.length, 0)); const only = opt('--only', null); for (const r of near.filter((r) => (only ? r[1] === only : r[1] !== 'us_house_a' || r[0] < 130)).slice(0, +opt('--n', 14))) console.log(r.join(' '));
});
