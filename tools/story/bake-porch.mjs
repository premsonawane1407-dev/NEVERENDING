/**
 * The instant photograph found at the street corner (place C, src/story/evidence.ts 'C.polaroid'): her house at night from across the
 * street, porch light on, her small figure at the front door, taken with a long lens by someone standing in the dark. Rendered from the game
 * itself (the city at night, a walk-in house, her calm model, the owner's), then given the look of instant film of the period (tools/story/age.mjs
 * agePolaroid: soft, low contrast, cool-cyan shadows and warm highlights, a flash-less night exposure's heavy grain), and saved as
 * public/assets/textures/story/porch.jpg. A fixed city (seed 7001) so the picture is the same on every machine.
 *   node tools/story/bake-porch.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
import { agePolaroid } from './age.mjs';

const out = resolve(root, 'public/assets/textures/story'), raw = resolve(root, 'captures/story'); mkdirSync(out, { recursive: true }); mkdirSync(raw, { recursive: true });
await withPage({ width: 1024, height: 1024, query: '?world=city&play&nogui&nohud&preset=high&fresh&hunt=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const png = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, story = app.story.story; app.paused = true; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const her = story.her; play.player.teleport(her.x + 3, her.z + 3, 0, 0); app.play.body.fresh = true;
    for (let i = 0; i < 300 && !lab.gameplay.doors.get(`${her.key}:x0`); i++) { step(2); await new Promise((r) => setTimeout(r, 30)); }
    const door = lab.gameplay.doors.get(`${her.key}:x0`).door, h = door.handle({ x: 0, z: 0 }), y = door.spec.y;
    let nx = h.x - her.x, nz = h.z - her.z; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;          // out of the front door
    await app.stage.show('huntress_calm'); app.stage.current.setStyle('calm'); app.stage.gaze = false;
    const fx = h.x + nx * 0.7, fz = h.z + nz * 0.7; app.stage.setPose(fx, lab.groundY(fx, fz), fz, Math.atan2(nx, nz) + 0.5);    // stepping out, turned a little along the street
    lab.flashlight.setOn(false);
    // her porch light: a bare 60 W bulb by the door (warm, about 2700 K), the only light on the house
    const THREE = await import('/node_modules/.vite/deps/three.js'); const bulb = new THREE.PointLight(0xffb06a, 18, 9, 2); bulb.position.set(h.x + nx * 0.35, y + 2.15, h.z + nz * 0.35); lab.scene.add(bulb);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe0b0 })); glow.position.copy(bulb.position); lab.scene.add(glow);
    const cx = h.x + nx * 24 - nz * 3.5, cz = h.z + nz * 24 + nx * 3.5; play.player.teleport(cx, cz, 0, 0); app.play.body.fresh = true; step(120);
    app.settings.camera.view = 'first'; const cam = lab.camera; play.player.teleport(cx, cz, 0, 0); step(4);
    cam.position.set(cx, lab.groundY(cx, cz) + 1.55, cz); cam.lookAt(h.x, y + 1.3, h.z); cam.fov = 21; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    app.stage.update(cam, 0.016);
    for (let i = 0; i < 4; i++) app.renderer.render(lab.scene, cam, 1 / 60, app.time, true);
    return app.renderer.gl.domElement.toDataURL('image/png');
  });
  const file = resolve(raw, 'porch-raw.png'); writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
  await agePolaroid(file, resolve(out, 'porch.jpg'), { seed: 41 }); console.log('wrote public/assets/textures/story/porch.jpg');
  const mp = resolve(root, 'assets/manifest.json'), m = JSON.parse(readFileSync(mp, 'utf8')), at = new Date().toISOString();
  const rec = { id: 'derived/story-porch', name: 'Evidence instant photograph (porch at night)', source: 'rendered in this project', role: 'evidence: the instant photograph at the street corner (src/story, place C)',
    license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', downloadedAt: at,
    licenseNote: 'Rendered by tools/story/bake-porch.mjs from the game itself: the city at night (its models and textures are credited individually in this file) and huntress_calm (owner-generated, owner confirmed publishing on 2026-12-24).',
    derivedFrom: ['owner/huntress_calm'], authors: ['the project owner (her model)'], files: [],
    creditText: 'Evidence photograph (porch.jpg) rendered from the game\'s own street, whose models and textures are credited individually above; changes: rendered and aged as instant film.',
    processing: [{ at, step: 'night render from across the street, aged as 1990s instant film (tools/story/age.mjs agePolaroid)' }],
    outputs: [{ path: 'public/assets/textures/story/porch.jpg', bytes: statSync(resolve(out, 'porch.jpg')).size }] };
  rec.shippedBytes = rec.outputs[0].bytes;
  const i = m.assets.findIndex((a) => a.id === rec.id); if (i >= 0) m.assets[i] = rec; else m.assets.push(rec); m.updated = at; writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
});
