/**
 * The clip layer (characters/animation/ClipLayer.ts) on the person you play, with a clip made here in code (no Mixamo clips are in the project yet): a
 * startle, the free arm thrown up in front of the face, the trunk pulled back, the head turned away. Standing (whole body but the torch arm), then walking
 * (upper body only: the legs keep walking).
 * node tools/perf/clip-layer-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/clip-layer'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const T = await import('/node_modules/.vite/deps/three.js'), CL = await import('/src/characters/animation/ClipLayer.ts');
    const S = window.__g = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); app.lab.update(1 / 60, app.time); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key: (c, d) => play.input.injectKey(c, d),
      place(x, z, heading, a, pitch = -0.1) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(120); p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; this.step(40); },
      /**
       * A startle made in code on her own skeleton. A clip holds whole poses, so it starts and ends on the pose she stands in now (read off her bones: her own
       * skeleton is the clip's), and in between the trunk pulls back and turns, the head turns away and the free arm comes up in front of the face. World
       * rotations, model axes: +z ahead, +x her left, keyed over 1.6 s.
       */
      makeStartle() {
        const fig = play.body.figure, rig = fig.animator.rig, model = rig.root, now = new Map([...rig.bones].map(([n, b]) => [n, b.quaternion.clone()]));
        const keep = [...rig.bones.values()].map((b) => [b.quaternion.clone(), b.position.clone()]);
        rig.reset(); rig.update(); const skel = CL.readSkeleton(model);                          // (her rest pose is the clip skeleton's rest)
        [...rig.bones.values()].forEach((b, i) => { b.quaternion.copy(keep[i][0]); b.position.copy(keep[i][1]); }); rig.update();
        const R = (x, y, z, deg) => new T.Quaternion().setFromAxisAngle(new T.Vector3(x, y, z).normalize(), deg * Math.PI / 180), mq = model.getWorldQuaternion(new T.Quaternion());
        const times = [0, 0.18, 0.5, 1.1, 1.6], id = R(1, 0, 0, 0);
        const at = (name, deltas) => {                                                            // each key: the standing pose turned by a world rotation
          const b = rig.get(name), pw = b.parent.getWorldQuaternion(new T.Quaternion()), vals = [];
          for (const d of deltas) { const w = mq.clone().multiply(d).multiply(mq.clone().invert()); vals.push(...pw.clone().invert().multiply(w).multiply(pw).multiply(now.get(name)).toArray()); }
          return new T.QuaternionKeyframeTrack(`mixamorig:${name}.quaternion`, times, vals);
        };
        const tracks = [
          at('Spine', [id, R(1, 0, 0, -12), R(1, 0, 0, -9), R(1, 0, 0, -3), id]),                                                  // the trunk pulled back
          at('Spine2', [id, R(0, 1, 0, -14), R(0, 1, 0, -12), R(0, 1, 0, -4), id]),                                                 // and turned from it
          at('Head', [id, R(0, 1, 0, -38).multiply(R(1, 0, 0, 14)), R(0, 1, 0, -32).multiply(R(1, 0, 0, 12)), R(0, 1, 0, -10), id]),   // head turned away, chin down
          at('LeftArm', [id, R(1, 0, 0, -115).multiply(R(0, 0, 1, -25)), R(1, 0, 0, -110).multiply(R(0, 0, 1, -22)), R(1, 0, 0, -40), id]),   // free arm up in front
          at('LeftForeArm', [id, R(0, 1, 0, -70), R(0, 1, 0, -65), R(0, 1, 0, -20), id]),                                           // forearm across the face
        ];
        return play.body.clips.fit('startle', new T.AnimationClip('startle', 1.6, tracks), skel);
      },
      startle: null,
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 2.2; S.startle = S.makeStartle();
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x360', '+append', '-gravity', 'NorthWest', '-pointsize', '22', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '86', resolve(out, `${n}.jpg`)]);
  // standing, seen from in front and to one side
  const stand = []; const weights = [];
  await page.evaluate(() => window.__g.place(4.4, 18, 0, Math.PI - 0.6)); stand.push(await save('stand-0'));
  await page.evaluate(() => window.__lab.app.play.body.clips.play(window.__g.startle, { fadeIn: 0.12, fadeOut: 0.4 }));
  for (const n of [5, 12, 40, 50]) { const w = await page.evaluate((n) => { window.__g.step(n); return window.__lab.app.play.body.clips.weight; }, n); weights.push(w); stand.push(await save(`stand-${stand.length}`)); }
  strip('01-startle-standing', stand, 'a clip made in code over her own body: before, 0.08 s, 0.28 s, 0.95 s, 1.78 s (handed back); the torch arm stays hers');
  // walking: the upper body plays the clip, the legs keep walking
  const walk = [];
  await page.evaluate(() => { const S = window.__g; S.place(4.4, 10, 0, -Math.PI / 2 - 0.4); S.key('KeyW', true); S.step(70); });
  walk.push(await save('walk-0'));
  await page.evaluate(() => window.__lab.app.play.body.clips.play(window.__g.startle, { fadeIn: 0.12, fadeOut: 0.4, mask: (b) => (b === 'Hips' || /^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(b) || /^Right(Shoulder|Arm|ForeArm|Hand)/.test(b) ? 0 : 1) }));
  for (const n of [14, 20, 20, 60]) { await page.evaluate((n) => window.__g.step(n), n); walk.push(await save(`walk-${walk.length}`)); }
  strip('02-startle-walking-upper-body', walk, 'the same clip on the upper body only while she walks: the legs keep their own walk (0, 0.23, 0.57, 0.9, 1.9 s)');
  await page.evaluate(() => window.__g.key('KeyW', false));
  writeFileSync(resolve(out, 'clip-layer.json'), JSON.stringify({ weights, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify({ weights }), messages.slice(0, 6).join('\n'));
});
