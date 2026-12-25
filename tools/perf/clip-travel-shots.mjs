/**
 * Clips that move her (ClipLayer `drives`, root motion into the body): a stumble forward made in code (no Mixamo clips are in the project yet), 0.9 m in
 * 1.2 s, the trunk thrown forward and the free arm out to catch herself, played on her upper body while her own legs step under it at the clip's speed.
 * In the open (side on), into a wall (the collision stops her), and down off the curb (her feet on the ground under them).
 * node tools/perf/clip-travel-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/clip-travel'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const T = await import('/node_modules/.vite/deps/three.js'), CL = await import('/src/characters/animation/ClipLayer.ts');
    const S = window.__g = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      place(x, z, heading, a, pitch = -0.12) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(120); p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; this.step(40); },
      /** a stumble forward on her own skeleton, from the pose she stands in now: world rotations in her model's axes (+z ahead), the hips' travel forward */
      makeStumble() {
        const fig = play.body.figure, rig = fig.animator.rig, model = rig.root, now = new Map([...rig.bones].map(([n, b]) => [n, b.quaternion.clone()]));
        const keep = [...rig.bones.values()].map((b) => [b.quaternion.clone(), b.position.clone()]); rig.reset(); rig.update(); const skel = CL.readSkeleton(model);
        [...rig.bones.values()].forEach((b, i) => { b.quaternion.copy(keep[i][0]); b.position.copy(keep[i][1]); }); rig.update();
        const R = (x, y, z, deg) => new T.Quaternion().setFromAxisAngle(new T.Vector3(x, y, z).normalize(), deg * Math.PI / 180), mq = model.getWorldQuaternion(new T.Quaternion()), id = R(1, 0, 0, 0);
        const times = [0, 0.25, 0.6, 1.0, 1.4];
        const at = (name, deltas) => { const b = rig.get(name), pw = b.parent.getWorldQuaternion(new T.Quaternion()), vals = [];
          for (const d of deltas) { const w = mq.clone().multiply(d).multiply(mq.clone().invert()); vals.push(...pw.clone().invert().multiply(w).multiply(pw).multiply(now.get(name)).toArray()); }
          return new T.QuaternionKeyframeTrack(`mixamorig:${name}.quaternion`, times, vals); };
        // the hips' travel forward, in the hips' parent frame: 0.9 m, fast then slowing as she catches herself
        const hips = rig.get('Hips'), fwd = new T.Vector3(0, 0, 1).applyQuaternion(mq), base = hips.getWorldPosition(new T.Vector3()), pos = [];
        for (const d of [0, 0.22, 0.62, 0.86, 0.9]) pos.push(...hips.parent.worldToLocal(base.clone().addScaledVector(fwd, d)).toArray());
        const tracks = [
          new T.VectorKeyframeTrack('mixamorig:Hips.position', times, pos),
          at('Spine', [id, R(1, 0, 0, 16), R(1, 0, 0, 22), R(1, 0, 0, 8), id]), at('Spine2', [id, R(1, 0, 0, 10), R(1, 0, 0, 12), R(1, 0, 0, 4), id]),   // thrown forward
          at('Head', [id, R(1, 0, 0, -14), R(1, 0, 0, -18), R(1, 0, 0, -6), id]),                                                                         // eyes up
          at('LeftArm', [id, R(1, 0, 0, -70).multiply(R(0, 0, 1, 20)), R(1, 0, 0, -80).multiply(R(0, 0, 1, 25)), R(1, 0, 0, -30), id]),                 // free arm out to catch herself
        ];
        return play.body.clips.fit('stumble', new T.AnimationClip('stumble', 1.4, tracks), skel);
      },
      stumble: null,
      /** upper body and her travel; her own legs step under it (the hips and legs stay hers) and the torch arm stays hers */
      go() { play.body.clips.play(this.stumble, { fadeIn: 0.12, fadeOut: 0.3, drives: true, mask: (b) => (b === 'Hips' || /^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(b) || /^Right(Shoulder|Arm|ForeArm|Hand)/.test(b) ? 0 : 1) }); },
      wall: null, mesh: null, three: T,
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 2.4; S.stumble = S.makeStumble();
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x360', '+append', '-gravity', 'NorthWest', '-pointsize', '22', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '86', resolve(out, `${n}.jpg`)]);
  const at = () => page.evaluate(() => { const p = window.__lab.app.play.player; return { x: p.x, z: p.z }; });
  const measures = {};
  // 1. in the open, side on
  const open = []; await page.evaluate(() => window.__g.place(4.4, 16, 0, Math.PI / 2 + 0.2)); const a0 = await at(); open.push(await save('open-0'));
  await page.evaluate(() => window.__g.go());
  for (const n of [15, 15, 18, 30]) { await page.evaluate((n) => window.__g.step(n), n); open.push(await save(`open-${open.length}`)); }
  await page.evaluate(() => window.__g.step(40)); const a1 = await at(); measures.open = { moved: Math.hypot(a1.x - a0.x, a1.z - a0.z) };
  strip('01-stumble-open', open, 'a stumble made in code, side on: its travel moves her body (0, 0.25, 0.5, 0.8, 1.3 s)');
  // 2. into a wall 0.5 m ahead: the collision stops her
  const wall = [];
  await page.evaluate(() => { const S = window.__g, lab = window.__lab.app.lab, T = S.three, z = 20 + 0.5 + 0.1; S.wallC = lab.collision.addBox(4.4, z, 2.5, 0.1, 0, 'wall');
    const m = new T.Mesh(new T.BoxGeometry(5, 2.6, 0.2), new T.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95 })); m.position.set(4.4, lab.groundY(4.4, z) + 1.3, z); lab.scene.add(m); S.place(4.4, 20, 0, Math.PI / 2 + 0.3); });
  const w0 = await at(); wall.push(await save('wall-0')); await page.evaluate(() => window.__g.go());
  for (const n of [20, 25, 45]) { await page.evaluate((n) => window.__g.step(n), n); wall.push(await save(`wall-${wall.length}`)); }
  const w1 = await at(); measures.wall = { moved: w1.z - w0.z, wallFaceZ: 20.5, radius: 0.3 };
  strip('02-stumble-into-wall', wall, 'the same stumble with a wall 0.5 m ahead: the collision stops her at it (0, 0.33, 0.75, 1.5 s)');
  // 3. down off the curb (x = 3.55, the gutter 15 cm below): her feet on the ground under them
  const curb = []; await page.evaluate(() => window.__g.place(4.15, 12, -Math.PI / 2, -Math.PI / 2 + 0.25)); curb.push(await save('curb-0'));
  await page.evaluate(() => window.__g.go());
  for (const n of [18, 18, 24, 40]) { await page.evaluate((n) => window.__g.step(n), n); curb.push(await save(`curb-${curb.length}`)); }
  measures.curb = await page.evaluate(() => { const an = window.__lab.app.play.body.figure.animator, r = an.rig, lab = window.__lab.app.lab, o = {};
    for (const s of ['Left', 'Right']) { const p = r.worldPos(`${s}Foot`, r.root.position.clone()); o[s] = { x: p.x, ankleAboveGround: p.y - lab.groundY(p.x, p.z) }; } return o; });
  strip('03-stumble-off-the-curb', curb, 'the stumble down off the curb: her feet land on the gutter, 15 cm down (0, 0.3, 0.6, 1.0, 1.7 s)');
  writeFileSync(resolve(out, 'clip-travel.json'), JSON.stringify({ measures, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(measures, null, 1));
});
