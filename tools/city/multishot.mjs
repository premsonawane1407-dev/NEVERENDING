/**
 * Several first-person stills of the streamed city in ONE browser session, merged into a contact sheet.
 *   PERF_PORT=5191 node tools/city/multishot.mjs out.png [--flash on] [--cols 3] [--env dusk] [--w 800 --h 450] "name|x,z,yaw[,pitch]" ...
 *   "toward:name|streetX,streetZ>doorX,doorZ[|back]" stands `back` metres (default 4) behind the street point and looks at the door.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const flags = new Set(['--flash', '--cols', '--env', '--w', '--h', '--fog']); const pos = []; for (let i = 0; i < a.length; i++) { if (flags.has(a[i])) { i++; continue; } pos.push(a[i]); }
const out = resolve(root, pos[0]); mkdirSync(dirname(out), { recursive: true });
const W = +opt('--w', 800), H = +opt('--h', 450), cols = +opt('--cols', 3);
const shots = pos.slice(1).map((s) => {
  if (s.startsWith('toward:')) { const [nm, rest, back] = s.slice(7).split('|'); const [st, dr] = rest.split('>').map((t) => t.split(',').map(Number)); let dx = dr[0] - st[0], dz = dr[1] - st[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const b = +(back ?? 4); return { name: nm, x: st[0] - dx * b, z: st[1] - dz * b, yaw: Math.atan2(-dx, -dz), pitch: 0.03 }; }
  const [name, at] = s.split('|'); const [x, z, yaw, pitch] = at.split(',').map(Number); return { name, x, z, yaw, pitch: pitch ?? 0.03 };
});
const frames = [];
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(([fl, env]) => { const app = window.__lab.app; app.paused = true; app.lab.flashlight.setOn(fl === 'on'); if (env) app.lab.applyEnvironment(env); app.play.enter(); app.play.setPaused(false); }, [opt('--flash', 'off'), opt('--env', null)]);
  for (const s of shots) {
    await page.evaluate((s) => { const app = window.__lab.app, play = app.play; app.lab.city.preload(s.x, s.z); for (const r of app.lab.city.recs.values()) r.unit.tick?.(s.x, s.z);   /* preload resets the streamer's tick position: units kept from the previous pose must be re-ticked */ play.player.teleport(s.x, s.z, s.yaw, s.pitch); play.motion.reset(); play.loop.reset(); play.update(1 / 60); window.__lab.stats(); }, s);
    await page.waitForTimeout(450); const buf = await page.screenshot(); frames.push({ name: s.name, buf });
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
const rows = Math.ceil(frames.length / cols); const tiles = await Promise.all(frames.map(async (f, i) => {
  const img = await sharp(f.buf).resize(W, H).toBuffer(); const label = Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="black" fill-opacity="0.55"/><text x="8" y="16" font-family="Arial" font-size="14" fill="white">${f.name}</text></svg>`);
  return { input: await sharp(img).composite([{ input: label, left: 0, top: 0 }]).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H };
}));
await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: '#000' } }).composite(tiles).png().toFile(out); void writeFileSync; console.log('saved', out);
