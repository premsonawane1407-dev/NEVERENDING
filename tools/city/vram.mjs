/** Estimate the texture memory of everything the city can draw (what the warm-up uploads):  PERF_PORT=5192 node tools/city/vram.mjs */
import { withPage } from '../perf/browser.mjs';
await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh&world=city&nowarm' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const r = await page.evaluate(() => {
    const lab = window.__lab.app.lab, seen = new Set(), rows = []; const g = lab.city.warmGroup(); const slots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'envMap'];
    const add = (mat, who) => { for (const k of slots) { const t = mat?.[k]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid); const im = t.image; let bytes = 0, dims = '?'; if (t.isCompressedTexture) { bytes = (t.mipmaps || []).reduce((s, m) => s + (m.data?.byteLength ?? 0), 0); dims = `${t.mipmaps?.[0]?.width}x${t.mipmaps?.[0]?.height} compressed`; } else if (im?.width) { bytes = im.width * im.height * 4 * (t.generateMipmaps === false ? 1 : 1.333); dims = `${im.width}x${im.height}`; } rows.push({ k, bytes, dims, who }); } };
    g.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) add(m, o.name || o.type); });
    lab.city.group.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) add(m, o.name || o.type); });
    return { n: rows.length, total: rows.reduce((s, x) => s + x.bytes, 0), top: rows.sort((a, b) => b.bytes - a.bytes).slice(0, 8) };
  });
  console.log(`${r.n} textures, about ${(r.total / 1048576).toFixed(0)} MB resident (RGBA8 with mips, KTX2 as stored)`); for (const t of r.top) console.log(`  ${(t.bytes / 1048576).toFixed(1).padStart(6)} MB  ${t.dims}  ${t.k}  (${t.who})`);
});
