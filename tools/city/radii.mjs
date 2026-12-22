import { vload } from './vload.mjs';
await vload(['/src/city/Net.ts'], async (Net) => {
  const net = new Net.CityNet(7001); const es = net.edgesIn(-1800, -1800, 1800, 1800); const bad = es.filter((e) => e.minRadius < 34).sort((a, b) => a.minRadius - b.minRadius);
  console.log('edges', es.length, 'below 34 m:', bad.length); for (const e of bad.slice(0, 12)) console.log(e.id.padEnd(30), 'R', e.minRadius.toFixed(1), 'len', e.len.toFixed(0), e.cls);
});
