/**
 * The photographs found as evidence (src/story/evidence.ts): rendered once from the game's own characters, then aged like prints from the 1990s,
 * and saved as JPEGs the game loads (public/assets/textures/story/). Doing this offline, not in the game, keeps them identical on every machine
 * and lets them be looked at before they ship.
 *   portrait.jpg  her (huntress_calm, the owner's model) head and shoulders, in a portrait studio: the framed photograph in her house
 *   couple.jpg    her and a man in a suit (suit.glb, CC BY 4.0, credited) side by side outdoors; the game tears his half away
 * Studio light follows the classic portrait set-up (key light 45 degrees to one side and above, fill on the other side at about a third,
 * a rim light behind; mottled grey-blue backdrop), the look of the mall studio portraits of the period.
 * The print look (src: tools/story/age.mjs): warm faded colour, lifted blacks, film grain, a soft vignette, slightly soft focus.
 *   node tools/story/bake-photos.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
import { agePrint } from './age.mjs';

const out = resolve(root, 'public/assets/textures/story'); mkdirSync(out, { recursive: true });
const raw = resolve(root, 'captures/story'); mkdirSync(raw, { recursive: true });

await withPage({ width: 1280, height: 960, query: '?world=lab&nogui&nohud&preset=high' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 900000 });
  const shots = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const app = window.__lab.app, gl = app.renderer.gl;
    const poseArms = (root, down) => { root.traverse((o) => { if (!o.isBone) return; const n = o.name; if (n === 'LeftArm') o.rotateZ(-down); if (n === 'RightArm') o.rotateZ(down); if (n === 'LeftForeArm') o.rotateZ(-0.15); if (n === 'RightForeArm') o.rotateZ(0.15); }); root.updateMatrixWorld(true); };
    const backdrop = (w, h, a, b) => { const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); const r = g.createRadialGradient(220, 200, 20, 256, 256, 420); r.addColorStop(0, a); r.addColorStop(1, b); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`; const s = 20 + Math.random() * 90; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, s, s * (0.5 + Math.random()), Math.random() * 3, 0, 7); g.fill(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); return m; };
    const shoot = (scene, cam, w, h) => {
      const keep = { tm: gl.toneMapping, exp: gl.toneMappingExposure, cs: gl.outputColorSpace, rt: gl.getRenderTarget(), size: gl.getSize(new THREE.Vector2()), auto: gl.autoClear };
      const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
      gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.0; gl.outputColorSpace = THREE.SRGBColorSpace; gl.autoClear = true;
      gl.setRenderTarget(rt); gl.setClearColor(0x000000, 1); gl.clear(); gl.render(scene, cam);
      const px = new Uint8Array(w * h * 4); gl.readRenderTargetPixels(rt, 0, 0, w, h, px); gl.setRenderTarget(keep.rt);
      gl.toneMapping = keep.tm; gl.toneMappingExposure = keep.exp; gl.outputColorSpace = keep.cs; gl.autoClear = keep.auto; rt.dispose();
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);           // WebGL rows run bottom-up
      g.putImageData(img, 0, 0); return c.toDataURL('image/png');
    };
    const studio = (scene, warm = 1) => {
      scene.add(new THREE.HemisphereLight(0xdfe6f0, 0x2a2420, 0.35));
      const key = new THREE.DirectionalLight(new THREE.Color(1.0, 0.93 * warm, 0.84 * warm), 2.6); key.position.set(-1.4, 2.6, 1.6); scene.add(key);
      const fill = new THREE.DirectionalLight(0xdfe8ff, 0.8); fill.position.set(1.6, 1.5, 1.4); scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(0.6, 2.2, -2.0); scene.add(rim);
    };
    const her = await app.loader.character('huntress_calm');
    // 1. portrait: head and shoulders, three-quarter, studio backdrop
    const s1 = new THREE.Scene(); studio(s1); s1.add(her); poseArms(her, 1.25); her.rotation.y = 0.32;
    const bd = backdrop(4, 3, '#8a96a3', '#2e343c'); bd.position.set(0, 1.45, -1.3); s1.add(bd);
    const c1 = new THREE.PerspectiveCamera(19, 3 / 4, 0.1, 20); c1.position.set(0.10, 1.58, 1.6); c1.lookAt(0.02, 1.50, 0); s1.updateMatrixWorld(true);
    const portrait = shoot(s1, c1, 768, 1024);
    // 2. couple: her on the left, him on the right, outdoors by a lake in late summer light
    s1.remove(her); const s2 = new THREE.Scene(); studio(s2, 1.05); her.rotation.y = 0.25; her.position.set(-0.34, 0, 0); s2.add(her);
    const him = await app.loader.model('suit'); poseArms(him, 1.25); him.rotation.y = -0.25; him.position.set(0.36, 0, 0.05); s2.add(him);
    // behind them, out of focus: a lake under a pale summer sky, a far shore of trees (painted, then blurred as a lens would at f/4)
    const lake = document.createElement('canvas'); lake.width = 1024; lake.height = 512; { const g = lake.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 230); sky.addColorStop(0, '#b9c8d2'); sky.addColorStop(1, '#e4e2d6'); g.fillStyle = sky; g.fillRect(0, 0, 1024, 240);
      g.fillStyle = '#3d4a35'; g.beginPath(); g.moveTo(0, 250); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 214 + Math.sin(x * 0.02) * 10 + Math.random() * 14); g.lineTo(1024, 262); g.lineTo(0, 262); g.fill();
      const w = g.createLinearGradient(0, 258, 0, 512); w.addColorStop(0, '#9aa7a6'); w.addColorStop(1, '#5d6b6d'); g.fillStyle = w; g.fillRect(0, 258, 1024, 254);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.08})`; g.fillRect(Math.random() * 1024, 262 + Math.random() * 250, 20 + Math.random() * 60, 2); }
      const b = document.createElement('canvas'); b.width = 1024; b.height = 512; const bg2 = b.getContext('2d'); bg2.filter = 'blur(7px)'; bg2.drawImage(lake, 0, 0); lake.getContext('2d').drawImage(b, 0, 0); }
    const lt = new THREE.CanvasTexture(lake); lt.colorSpace = THREE.SRGBColorSpace; const bg = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ map: lt })); bg.position.set(0, 1.4, -4.5); s2.add(bg);
    her.position.set(-0.27, 0, 0); her.rotation.y = 0.32; him.position.set(0.29, 0, 0.04); him.rotation.y = -0.30;
    const c2 = new THREE.PerspectiveCamera(24, 4 / 3, 0.1, 30); c2.position.set(0.0, 1.42, 2.6); c2.lookAt(0, 1.30, 0); s2.updateMatrixWorld(true);
    const couple = shoot(s2, c2, 1024, 768);
    return { portrait, couple };
  });
  const png = (u) => Buffer.from(u.split(',')[1], 'base64');
  writeFileSync(resolve(raw, 'portrait-raw.png'), png(shots.portrait)); writeFileSync(resolve(raw, 'couple-raw.png'), png(shots.couple));
  await agePrint(png(shots.portrait), resolve(out, 'portrait.jpg'), { seed: 3 });
  await agePrint(png(shots.couple), resolve(out, 'couple.jpg'), { seed: 7 });
  // the record: made here, from the owner's model and a CC BY 4.0 model (credit carried over)
  const mp = resolve(root, 'assets/manifest.json'), m = JSON.parse(readFileSync(mp, 'utf8'));
  const rec = { id: 'derived/story-photos', name: 'Evidence photographs (portrait, couple)', source: 'rendered in this project', role: 'evidence: the framed portrait and the torn couple photograph (src/story)',
    license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', downloadedAt: new Date().toISOString(),
    licenseNote: 'Rendered by tools/story/bake-photos.mjs from huntress_calm (owner-generated, owner confirmed publishing on 2026-12-24) and suit.glb (CC BY 4.0, see sketchfab/suit): the suit model\'s credit applies to couple.jpg.',
    derivedFrom: ['owner/huntress_calm', 'sketchfab/suit'], authors: ['sthaarpit (suit model)', 'the project owner (her model)'], files: [],
    creditText: 'Evidence photograph (couple.jpg) rendered from "Male Character in Suit" (https://skfb.ly/pzrBP) by sthaarpit, licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/); changes: posed, lit and rendered, aged as a print.', processing: [{ at: new Date().toISOString(), step: 'studio and lakeside renders, aged as 1990s prints (tools/story/age.mjs)' }],
    outputs: ['portrait.jpg', 'couple.jpg'].map((f) => ({ path: `public/assets/textures/story/${f}`, bytes: statSync(resolve(out, f)).size })) };
  rec.shippedBytes = rec.outputs.reduce((a, o) => a + o.bytes, 0);
  const i = m.assets.findIndex((a) => a.id === rec.id); if (i >= 0) m.assets[i] = rec; else m.assets.push(rec); m.updated = new Date().toISOString(); writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
  console.log('photos written to', out);
});
