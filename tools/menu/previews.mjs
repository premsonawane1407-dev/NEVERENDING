/**
 * The pictures beside the pause card's choices (public/ui/previews/*.jpg): the same street, the same moment, through each camera look and in each light.
 *   node tools/menu/previews.mjs            (E2E_SOFTWARE=1 on a machine with no GPU / Edge)
 * Reached the way a player reaches the card: NEW GAME at Normal, the hand-over, the torch on. The hunt is off (&hunt=0) so she is never in a picture.
 * Camera pair: dusk, Documentary then Bodycam. Light trio: Documentary, Dusk then Night then Blackout. Between pictures only the one setting changes.
 * Full-size stills go to captures/menu/previews (git-ignored); the shipped files are 480x270 JPEGs (about 20-40 KB each).
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';

const RAW = resolve(root, 'captures/menu/previews'), OUT = resolve(root, 'public/ui/previews');
mkdirSync(RAW, { recursive: true }); mkdirSync(OUT, { recursive: true });
// under software WebGL a frame takes seconds: start at Low to get through the opening, then switch to High for the pictures and give every step longer
const SOFT = process.env.E2E_SOFTWARE === '1', SETTLE = SOFT ? 20000 : 2500;
const E = (page, fn, arg) => page.evaluate(fn, arg);
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));

await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?menu&gate=0&intro=0&nogui&world=city&fresh&hunt=0' + (SOFT ? '&preset=low' : ''), prepare: noRealMouse }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 600000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 300000, polling: 250 });
  await page.waitForTimeout(2500);
  await E(page, () => { const { app, menu: d } = window.__lab; window.__M = { app, d, play: app.play, pm: app.play.menu }; });
  await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
  await page.waitForFunction(() => !window.__M.play.intro.on && window.__M.d.ng > 7, null, { timeout: 300000, polling: 200 });
  await E(page, () => { window.__M.play['everLocked'] = true; document.exitPointerLock(); });
  await page.waitForFunction(() => window.__M.play.paused && window.__M.pm.visible, null, { timeout: 60000, polling: 200 });
  const set = async (sel, v) => { await page.selectOption(sel, v); await page.waitForTimeout(SOFT ? 6000 : 400); };
  const shoot = async (name) => {
    await E(page, () => { window.__M.pm.el.style.visibility = 'hidden'; });          // the card out of the way; the game stays paused, the street keeps drawing
    await page.waitForTimeout(SETTLE);                                               // a few frames under software WebGL: exposure and the lens settle
    const raw = resolve(RAW, name + '.png'); await page.screenshot({ path: raw, timeout: 300000 });
    await E(page, () => { window.__M.pm.el.style.visibility = ''; });
    await sharp(raw).resize(480, 270).jpeg({ quality: 78, mozjpeg: true }).toFile(resolve(OUT, name + '.jpg'));
    console.log('  ' + name);
  };
  await E(page, () => { const a = window.__M.app; a.setGraphicsPreset('high'); void a.lab.setTextureQuality(a.settings.graphics.textureQuality); a.lab.flashlight.setOn(true); });
  await page.waitForTimeout(SOFT ? 30000 : 3000);
  await set('#pm-cam', 'documentary'); await set('#pm-tod', 'dusk'); await shoot('documentary'); await shoot('dusk');
  await set('#pm-cam', 'bodycam'); await shoot('bodycam');
  await set('#pm-cam', 'documentary'); await set('#pm-tod', 'night'); await shoot('night');
  await set('#pm-tod', 'blackout'); await shoot('blackout');
  await set('#pm-tod', 'dusk');
  if (messages.length) console.log('console:\n  ' + messages.slice(0, 12).join('\n  '));
});
console.log('previews in public/ui/previews');
