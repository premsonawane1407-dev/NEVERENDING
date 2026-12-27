/**
 * The player's own picture for the Hollow (src/characters/hollowFace): a cardboard box over his head with the picture taped on its front, checked in the running game and filmed.
 *   node tools/hunt/hollow-face-check.mjs [out dir]        (E2E_SOFTWARE=1 on a machine with no GPU)
 * The picture used is a still of the Huntress's own face from the studio (so no outside photo is needed): it is chosen through the studio's own file
 * button, as a player would. Checks: refused files (not a picture, an empty file, too small, a broken file), a huge picture cut and scaled to 768 x 1024,
 * the box on him in the studio and kept in this browser (still there after a reload), Remove takes it off and deletes it, and the box on him in the
 * street at night under the torch and at dusk. Stills: before and after in the studio (front, three-quarter, side, back, the pause), in the street at 1.6 m and 3 m.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const out = resolve(process.argv[2] ?? resolve(root, 'captures/hunt/hollow-face-box')); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const png = (name, url) => writeFileSync(resolve(out, name), Buffer.from(url.split(',')[1], 'base64'));

// the studio: open it on the Hollow, render frames by hand (this headless browser runs no animation frames)
const STUDIO = () => {
  window.__g = {
    async open() { const app = window.__lab.app; await app.openGallery(); return app.gallery; },
    /** show who / form / move, wait for the model */
    async show(who, form = 0, move = 0) {
      const g = window.__lab.app.gallery; g.pick(who, form, move);
      for (let i = 0; i < 1200 && (!g.shown || document.querySelector('[data-gallery=root] .gl-load').textContent !== ''); i++) await new Promise((r) => setTimeout(r, 50));
      for (let i = 0; i < 90; i++) g.frame(1 / 60);
    },
    /** a still from the studio camera: yaw (0 = in front), distance, lift, seconds of animation */
    shot(yaw, dist, lift = 0, pitch = 0.05, secs = 0.5) { const g = window.__lab.app.gallery; g.yaw = yaw; g.dist = dist; g.lift = lift; g.pitch = pitch; g.fresh = true; for (let i = 0; i < Math.round(secs * 60); i++) g.frame(1 / 60); g.frame(1 / 60); return window.__lab.app.renderer.gl.domElement.toDataURL('image/jpeg', 0.92); },
  };
};
const choose = async (page, name, mimeType, buffer) => {
  await page.setInputFiles('[data-gallery=root] .gl-face input', { name, mimeType, buffer });
  await page.waitForFunction(() => { const t = document.querySelector('[data-gallery=root] .gl-face p').textContent; return t && t !== 'Developing…'; }, null, { timeout: 120000 });
  return page.evaluate(() => { const p = document.querySelector('[data-gallery=root] .gl-face p'); return { text: p.textContent, bad: p.classList.contains('bad') }; });
};
const state = (page) => page.evaluate(async () => (await import('/src/characters/hollowFace/HollowFace.ts')).hollowFaceState());
const kept = (page) => page.evaluate(async () => { const r = await (await import('/src/characters/hollowFace/faceStore.ts')).loadFace(); return r ? { w: r.w, h: r.h, bytes: r.blob.size, type: r.blob.type } : null; });

let portrait = null;
await withPage({ width: 1280, height: 800, query: '?world=lab&nogui&nohud&preset=low&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  await page.evaluate(STUDIO); await page.evaluate(() => window.__g.open());
  // the picture: the Huntress's calm face, close up (cropped to her head by the camera)
  await page.evaluate(() => window.__g.show(0, 2, 0));
  const her = await page.evaluate(() => { const g = window.__lab.app.gallery; g.yaw = 0; g.dist = 0.5; g.lift = 0.04; g.pitch = 0.02; g.fresh = true; for (let i = 0; i < 40; i++) g.frame(1 / 60); return window.__lab.app.renderer.gl.domElement.toDataURL('image/png'); });
  // crop her face out of the frame (the middle of a 1280 x 800 still) into a portrait picture, as a player's photo would be
  portrait = await page.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = 420; c.height = 560; { const k = im.height / 800; c.getContext('2d').drawImage(im, im.width / 2 - 180 * k, im.height / 2 - 230 * k, 360 * k, 480 * k, 0, 0, 420, 560); }; return c.toDataURL('image/jpeg', 0.93); }, her);
  png('00-the-picture-chosen.jpg', portrait);

  // him, as he is
  await page.evaluate(() => window.__g.show(1, 0, 0));
  check(await page.evaluate(() => getComputedStyle(document.querySelector('[data-gallery=root] .gl-face')).display !== 'none'), 'the studio shows the face picture control on his card');
  const before = await page.evaluate(() => window.__g.shot(0, 1.3, 0.16));
  png('01-before-his-own-face.jpg', before);

  // refusals
  const notPic = await choose(page, 'notes.txt', 'text/plain', Buffer.from('not a picture'));
  check(notPic.bad && /not a picture/.test(notPic.text), `a text file is refused: "${notPic.text}"`);
  const empty = await choose(page, 'empty.png', 'image/png', Buffer.alloc(0));
  check(empty.bad && /empty/.test(empty.text), `an empty file is refused: "${empty.text}"`);
  const broken = await choose(page, 'broken.jpg', 'image/jpeg', Buffer.from('\xff\xd8\xff\xe0 this is not really a jpeg', 'latin1'));
  check(broken.bad && /could not be read/.test(broken.text), `a broken file is refused: "${broken.text}"`);
  const tinyUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30); return c.toDataURL('image/png'); });
  const tiny = await choose(page, 'tiny.png', 'image/png', Buffer.from(tinyUrl.split(',')[1], 'base64'));
  check(tiny.bad && /too small/.test(tiny.text), `a 40 x 30 picture is refused: "${tiny.text}"`);
  check(!(await state(page)).on, 'after the refusals he still has his own face');

  // a huge landscape picture: cut to 3:4 from the middle and scaled down
  const hugeUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 6000; c.height = 4000; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 6000, 0); gr.addColorStop(0, '#3a2a22'); gr.addColorStop(1, '#c9b8a6'); g.fillStyle = gr; g.fillRect(0, 0, 6000, 4000); g.fillStyle = '#111'; g.font = 'bold 900px serif'; g.fillText('TOP', 2200, 1100); return c.toDataURL('image/jpeg', 0.9); });
  const huge = await choose(page, 'huge.jpg', 'image/jpeg', Buffer.from(hugeUrl.split(',')[1], 'base64'));
  const hs = await state(page), hk = await kept(page);
  check(!huge.bad && hs.on && hs.size?.[0] === 768 && hs.size?.[1] === 1024, `a 6000 x 4000 picture is taken, cut and scaled to ${hs.size?.join(' x ')}`);
  check(!!hk && hk.bytes < 1.5e6, `it is kept in this browser (${hk?.type}, ${hk ? Math.round(hk.bytes / 1024) : 0} KB)`);

  // the real one, through the same button
  const ok = await choose(page, 'my-face.jpg', 'image/jpeg', Buffer.from(portrait.split(',')[1], 'base64'));
  const st = await state(page);
  check(!ok.bad && /Kept in this browser only/.test(ok.text) && st.on && st.boxes >= 1 && await page.evaluate(() => { let v = false; window.__lab.app.gallery.shown.root.traverse((o) => { if (o.name === 'hollow-face-box' && o.visible) v = true; }); return v; }), `the box with the picture is on him: "${ok.text}" (${st.boxes} box in the scene)`);
  check(await page.evaluate(() => getComputedStyle(document.querySelector('[data-gallery=root] .gl-face-off')).display !== 'none'), 'the studio now offers his own face back');
  const after = await page.evaluate(() => window.__g.shot(0, 1.3, 0.16));
  png('02-after-front.jpg', after);
  png('03-after-three-quarter.jpg', await page.evaluate(() => window.__g.shot(0.75, 1.3, 0.16)));
  png('04-after-side.jpg', await page.evaluate(() => window.__g.shot(1.45, 1.4, 0.16)));
  png('05-after-full-figure.jpg', await page.evaluate(() => window.__g.shot(0.25, 4.6, 0)));
  png('06-after-back-of-head.jpg', await page.evaluate(() => window.__g.shot(Math.PI, 1.4, 0.16)));
  await page.evaluate(() => window.__g.show(1, 0, 3));   // When you look (the pause): head rolled, the picture goes with it
  png('07-after-the-pause.jpg', await page.evaluate(() => window.__g.shot(0.2, 1.4, 0.12, 0.05, 2)));
  const diff = await page.evaluate(async ([a, b]) => { const im = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 80; c.getContext('2d').drawImage(i, i.width * 0.36, i.height * 0.25, i.width * 0.18, i.height * 0.45, 0, 0, 64, 80); return c.getContext('2d').getImageData(0, 0, 64, 80).data; }; const x = await im(a), y = await im(b); let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return s / (x.length / 4) / 3; }, [before, after]);
  check(diff > 4, `his head looks different with the box (mean change ${diff.toFixed(2)} of 255 round his head)`);

  // kept: still on him after the page is loaded again
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  await page.evaluate(STUDIO); await page.evaluate(() => window.__g.open()); await page.evaluate(() => window.__g.show(1, 0, 0));
  for (let i = 0; i < 100 && !(await state(page)).on; i++) await new Promise((r) => setTimeout(r, 100));
  const again = await state(page);
  check(again.on && again.size?.[0] === 420 && again.size?.[1] === 560, 'after a reload the picture is still on him (kept in this browser)');
  png('08-after-reload.jpg', await page.evaluate(() => window.__g.shot(0, 1.3, 0.16)));

  // his own face back
  await page.click('[data-gallery=root] .gl-face-off');
  await page.waitForFunction(() => /own face again/.test(document.querySelector('[data-gallery=root] .gl-face p').textContent), null, { timeout: 30000 });
  check(!(await state(page)).on && !(await kept(page)), 'Remove: his own face again, and the kept copy is deleted');
  png('09-removed.jpg', await page.evaluate(() => window.__g.shot(0, 1.3, 0.16)));
  const bad = messages.filter((m) => /error/i.test(m) && !/favicon|404/.test(m)); check(bad.length === 0, `no errors on the page${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
});

// in the street, at night, under the torch: his hunt with the picture on him
for (const env of ['night', 'dusk']) await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&antagonist=hollow&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const r = await page.evaluate(async (u) => { const b = await (await fetch(u)).blob(); const m = await import('/src/characters/hollowFace/HollowFace.ts'); const x = await m.chooseHollowFace(new File([b], 'my-face.jpg', { type: 'image/jpeg' })); return { ...x, s: m.hollowFaceState() }; }, portrait);
  check(!r.problem && r.s.on && r.s.boxes >= 1, `in the street (${env}) the box with the picture goes on him (${r.s.boxes} box)`);
  await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__s = {
      step(n) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 2; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/jpeg', 0.92); },
      place(d, s) { const H = app.hunt.hunt, p = play.player, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); H.x = p.x + fx * d; H.z = p.z + fz * d; H.yaw = Math.atan2(p.x - H.x, p.z - H.z); H.met = true; H.go(s); H.speed = 0; },
    };
  });
  await page.evaluate(async () => {
    const app = window.__lab.app, H = app.hunt.hunt, step = window.__s.step; step(30); H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 900) step(1);
    const p = app.play.player, W = app.hunt.world; for (let k = 0; k < 16; k++) { const yaw = p.yaw + k * Math.PI / 8, fx = -Math.sin(yaw), fz = -Math.cos(yaw); if (W.lineOfSight(p.x, p.z, p.x + fx * 25, p.z + fz * 25) && W.free(p.x + fx * 12, p.z + fz * 12)) { p.teleport(p.x, p.z, yaw, 0); break; } }
    for (let i = 0; i < 10; i++) { step(10); await new Promise((r) => setTimeout(r, 60)); }
  });
  for (const [name, d] of [[`street-${env}-torch-3m.jpg`, 3], [`street-${env}-torch-1-6m.jpg`, 1.6], [`street-${env}-torch-6m.jpg`, 6]]) {
    const u = await page.evaluate(({ d }) => { const app = window.__lab.app; app.lab.flashlight.setOn(true); window.__s.place(d, 'observe'); window.__s.step(80); const P = app.play.player; P.teleport(P.x, P.z, P.yaw, Math.atan2(2.45 - 1.6, d) * 0.9); window.__s.step(4); return window.__s.png(); }, { d });   // looking up at his head, the torch on it, as a player would
    png(`${env === 'night' ? 1 : 2}${name.includes('1-6') ? 1 : name.includes('6m') ? 2 : 0}-${name}`, u);
  }
  const shown = await page.evaluate(() => window.__lab.app.stage.activeName);
  check(shown === 'hollow', `his model is on the stage in the street, ${env} (${shown})`);
  const bad = messages.filter((m) => /error/i.test(m) && !/favicon|404/.test(m)); check(bad.length === 0, `no errors in the street, ${env}${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
});

console.log(failed ? `${failed} FAILED` : 'all ok', '->', out);
process.exit(failed ? 1 : 0);
