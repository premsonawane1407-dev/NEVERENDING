/**
 * Scout the streamed city for the most cinematic place to film the main menu from (and to start the game at).
 *   PERF_PORT=5231 PERF_NO_HMR=1 node tools/menu/scout.mjs [--top 48] [--radius 520] [--seed 7001] [--out captures/menu/scout]
 * 1. IN THE PAGE (the real world, with the real house library): every long street within --radius of the origin is sampled along its centre line, in both
 *    travel directions. A viewpoint needs a clear run in front (--minAhead m, the street disappearing into the fog) AND behind (--minBehind m, room for the opening camera move).
 *    It is scored on composition: a gentle bend ahead, a climb / crest / dip, houses on both sides, lamps ahead and one close by.
 * 2. The best --top (at least 40 m apart on a street) are filmed from the menu eye height (1.515 m), torch off, hand hidden, and written as contact sheets
 *    plus candidates.json. The score only shortlists: the choice is made by looking at the sheets.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';

const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const TOP = +opt('--top', 48), RADIUS = +opt('--radius', 520), SEED = +opt('--seed', 7001), MIN_AHEAD = +opt('--minAhead', 70), MIN_BEHIND = +opt('--minBehind', 45), MIN_LEN = +opt('--minLen', 120), OUT = resolve(root, opt('--out', 'captures/menu/scout'));
const W = 640, H = 360, COLS = 3, ROWS = 4;
mkdirSync(OUT, { recursive: true });

const frames = []; let cands = [];
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: `?nogui&nohud&fresh&world=city&seed=${SEED}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 240000 });
  cands = await page.evaluate(({ radius, top, minAhead, minBehind, minLen }) => {
    const app = window.__lab.app, world = app.lab.city.world; app.paused = true;
    const wrap = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), bell = (v, mu, sd) => Math.exp(-0.5 * ((v - mu) / sd) ** 2);
    const tmp = { x: 0, z: 0, tx: 0, tz: 0 };
    const pointAt = (e, s, lat, out) => { const f = Math.min(e.n, Math.max(0, s / e.ds)), k = Math.min(e.n - 1, Math.floor(f)), t = f - k; const tx = e.tx[k] + (e.tx[k + 1] - e.tx[k]) * t, tz = e.tz[k] + (e.tz[k + 1] - e.tz[k]) * t, tl = Math.hypot(tx, tz) || 1; out.tx = tx / tl; out.tz = tz / tl; out.x = e.xs[k] + (e.xs[k + 1] - e.xs[k]) * t + -out.tz * lat; out.z = e.zs[k] + (e.zs[k + 1] - e.zs[k]) * t + out.tx * lat; };
    const frameYaw = (e, s) => { pointAt(e, clamp(s, 0, e.len), 0, tmp); return Math.atan2(-tmp.tx, -tmp.tz); };
    const edges = world.ensure(-radius, -radius, radius, radius).filter((e) => e.len >= minLen && Math.hypot((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2) < radius);
    const all = [];
    for (const e of edges) {
      const c = world.ctx(e), eg = c.eg, sA = eg.sA, sB = eg.sB; if (sB - sA < minLen - 20) continue;
      for (const dir of [1, -1]) for (let s = sA + 12; s <= sB - 12; s += 10) {
        const ahead = dir > 0 ? sB - s : s - sA, behind = dir > 0 ? s - sA : sB - s; if (ahead < minAhead || behind < minBehind) continue;
        const bend = Math.abs(wrap(frameYaw(e, s + dir * 105) - frameYaw(e, s))) * 180 / Math.PI;
        const y0 = eg.y(s), y60 = eg.y(s + dir * 60), y120 = eg.y(s + dir * 100), g1 = (y60 - y0) / 60, g2 = (y120 - y60) / 40;
        const lo = Math.min(s, s + dir * 105), hi = Math.max(s, s + dir * 105); let left = 0, right = 0;
        for (const l of c.lots) { const s0 = -l.zNear, s1 = -l.zFar; if (s1 < lo || s0 > hi) continue; if (l.side < 0) left++; else right++; }
        const run = 0.4 + 0.6 * clamp((ahead - 70) / 70, 0, 1), curve = bell(bend, 16, 9), grade = bell(Math.abs(g1), 0.04, 0.022), vert = clamp(Math.abs(g2 - g1) / 0.05, 0, 1), lots = Math.min(1, Math.min(left, right) / 4);
        pointAt(e, s, 0, tmp); const yaw = frameYaw(e, s) + (dir < 0 ? Math.PI : 0);
        all.push({ edge: e.id, cls: e.cls, s, dir, x: tmp.x, z: tmp.z, yaw, len: sB - sA, score: run + 1.2 * curve + grade + 0.7 * vert + lots, parts: { run, curve, grade, vert, lots }, bend, g1, g2, left, right, groundY: eg.y(s) });
      }
    }
    // best viewpoints first; keep at most 2 per street and direction, at least 40 m apart
    all.sort((p, q) => q.score - p.score); const out = [], per = new Map();
    for (const c of all) { const key = c.edge + ':' + c.dir; const list = per.get(key) ?? []; if (list.length >= 2 || list.some((o) => Math.abs(o.s - c.s) < 40)) continue; list.push(c); per.set(key, list); out.push(c); if (out.length >= top) break; }
    return out;
  }, { radius: RADIUS, top: TOP, minAhead: MIN_AHEAD, minBehind: MIN_BEHIND, minLen: MIN_LEN });
  console.log(`${cands.length} candidates shortlisted (best score ${cands[0]?.score.toFixed(2)}, worst ${cands.at(-1)?.score.toFixed(2)})`);

  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.lab.flashlight.setOn(false); app.setFog('medium'); app.play.enter(); app.play.setPaused(false); app.play.view.scene.visible = false; app.play.player.cfg.eyeHeight = 1.515; });
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    const info = await page.evaluate((c) => {
      const app = window.__lab.app, lab = app.lab, play = app.play; lab.city.preload(c.x, c.z); for (const r of lab.city.recs.values()) r.unit.tick?.(c.x, c.z);
      play.player.teleport(c.x, c.z, c.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60); window.__lab.stats();
      // what the street offers from here: lamps ahead (12-120 m, inside +-40 deg), one close lamp (8-35 m, off to the side), parked cars / mailboxes / poles in the corridor
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); let lampsAhead = 0, nearLamp = 0;
      for (const l of lab.lamps) { const dx = l.head.x - c.x, dz = l.head.z - c.z, d = Math.hypot(dx, dz); if (d < 8 || d > 120) continue; const along = (dx * fx + dz * fz) / d; if (along < Math.cos(0.7)) continue; lampsAhead++; const lat = Math.abs(-dx * fz + dz * fx); if (d < 35 && lat > 2.5) nearLamp = 1; }
      const tags = {}; for (const k of lab.collision.all) { if (k.kind !== 'box' && k.kind !== 'circle') continue; const cx = k.kind === 'box' ? k.cx : k.x, cz = k.kind === 'box' ? k.cz : k.z; const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz); if (d < 4 || d > 45) continue; const along = (dx * fx + dz * fz) / d; if (along < 0.6) continue; tags[k.tag] = (tags[k.tag] ?? 0) + 1; }
      return { lampsAhead, nearLamp, tags };
    }, c);
    Object.assign(c, info); c.final = c.score + 0.5 * Math.min(1, c.lampsAhead / 4) + 0.4 * c.nearLamp;
    await page.waitForTimeout(350); frames.push({ i, buf: await page.screenshot(), c });
    if (i % 8 === 7) console.log(`filmed ${i + 1}/${cands.length}`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});

writeFileSync(resolve(OUT, 'candidates.json'), JSON.stringify(cands, null, 1));
const per = COLS * ROWS;
for (let sh = 0; sh * per < frames.length; sh++) {
  const part = frames.slice(sh * per, (sh + 1) * per);
  const tiles = await Promise.all(part.map(async (f, k) => {
    const img = await sharp(f.buf).resize(W, H).toBuffer();
    const t = `#${f.i}  ${f.c.edge} s${f.c.s.toFixed(0)} ${f.c.dir > 0 ? '+' : '-'}  score ${f.c.final.toFixed(2)}  bend ${f.c.bend.toFixed(0)}  grade ${(f.c.g1 * 100).toFixed(1)}%  lamps ${f.c.lampsAhead}`;
    const label = Buffer.from(`<svg width="${W}" height="20"><rect width="${W}" height="20" fill="black" fill-opacity="0.6"/><text x="6" y="14" font-family="Arial" font-size="12" fill="white">${t}</text></svg>`);
    return { input: await sharp(img).composite([{ input: label, left: 0, top: 0 }]).toBuffer(), left: (k % COLS) * W, top: Math.floor(k / COLS) * H };
  }));
  const file = resolve(OUT, `sheet_${sh + 1}.png`);
  await sharp({ create: { width: COLS * W, height: ROWS * H, channels: 3, background: '#000' } }).composite(tiles).png().toFile(file); console.log('saved', file);
}
// the same views at full size, for the ones that make the cut
for (const f of frames) await sharp(f.buf).jpeg({ quality: 88 }).toFile(resolve(OUT, `cand_${String(f.i).padStart(2, '0')}.jpg`));
