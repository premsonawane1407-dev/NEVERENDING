/**
 * Her stagger (src/hunt/Stagger.ts) in a real browser: a door thrown shut into her (the real door, as slam-check does) moves her and makes her
 * step; then, on an open street seen side on, a door-hard blow from the front and a revolver hit, each filmed as a strip of stills.
 *   node tools/hunt/stagger-shots.mjs [out dir]     (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const out = resolve(process.argv[2] ?? resolve(root, 'captures/hunt/stagger')); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=dusk' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__s = {
      step(n) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } },
      png() { for (let i = 0; i < 2; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/jpeg', 0.9); },
    };
  });
  const save = async (name) => { const u = await ev(() => window.__s.png()); writeFileSync(resolve(out, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); };

  // 1. the real door: thrown shut into her, she is pushed off the leaf and steps
  const door = await ev(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, S = app.hunt.stagger, gp = lab.gameplay, p = play.player, step = window.__s.step;
    step(10); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
    window.__street = { x: p.x, z: p.z, yaw: p.yaw };
    window.__count = { steps: 0 }; S.onStep = ((was) => (side, hard) => { if (hard) window.__count.steps++; was?.(side, hard); })(S.onStep);
    const houses = [...lab.furnisher.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); p.teleport(houses[0].x, houses[0].z, 0, 0); for (let i = 0; i < 20; i++) { step(10); await new Promise((r) => setTimeout(r, 100)); }
    const c = { x: 0, z: 0 }, d = [...gp.doors.values()].filter((q) => !q.door.locked).sort((a, b) => { const ma = a.door.centre(c), da = Math.hypot(ma.x - p.x, ma.z - p.z); const mb = b.door.centre(c); return da - Math.hypot(mb.x - p.x, mb.z - p.z); })[0];
    if (!d) return null; const D = d.door; D.set(1.45); step(2);
    const mid = D.spec.closedAt + D.spec.swing * 0.7, w = D.spec.width * 0.66; H.x = D.spec.hx + Math.cos(mid) * w; H.z = D.spec.hz + Math.sin(mid) * w; H.go('wander'); H.speed = 0;
    const x0 = H.x, z0 = H.z; let moved = 0, hit = false; const s0 = window.__count.steps;
    gp.hurry = true; d.item.use();
    for (let i = 0; i < 240; i++) { if (!hit) { const sx = H.x, sz = H.z; step(1); if (H.state === 'stagger') hit = true; else { H.x = sx; H.z = sz; } } else step(1); moved = Math.max(moved, Math.hypot(H.x - x0, H.z - z0)); }
    return { hit, steps: window.__count.steps - s0, moved: +moved.toFixed(2), state: H.state, busy: S.busy };
  });
  console.log('door', JSON.stringify(door));
  check(!!door?.hit, 'a door thrown shut into her stuns her');
  check(!!door && door.moved > 0.05 && door.moved < 1.2, `and pushes her off the leaf, at most a metre (${door?.moved} m)`);

  // 2. side on, in the open: a blow from the front, then a shot; stills at set times
  const strip = async (tag, kind, dv, times) => {
    await ev(async ({ kind }) => {
      const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, p = play.player, step = window.__s.step;
      // an open stretch of road: the player where they stand, her 4.2 m to their right, facing across their view
      const st = window.__street, W = app.hunt.world; p.teleport(st.x, st.z, st.yaw, 0); lab.flashlight.setOn(false); step(20);
      // turn about until there is open ground 4.2 m to the right
      let yaw = st.yaw; for (let k = 0; k < 16; k++) { const a = st.yaw + k * Math.PI / 8, x = st.x - Math.cos(a) * 3, z = st.z + Math.sin(a) * 3; if (W.free(x, z) && W.free(x, z - 0.8) && W.free(x, z + 0.8) && W.lineOfSight(st.x, st.z, x, z)) { yaw = a; break; } }
      p.teleport(st.x, st.z, yaw, 0); step(4); const rx = -Math.cos(yaw), rz = Math.sin(yaw);
      H.x = p.x + rx * 3; H.z = p.z + rz * 3; H.yaw = yaw + Math.PI / 2; H.go('wander'); H.speed = 0; step(30); H.x = p.x + rx * 3; H.z = p.z + rz * 3; H.speed = 0;
      p.yaw = Math.atan2(-(H.x - p.x), -(H.z - p.z)); p.pitch = -0.16; step(6);
    }, { kind });
    const info = { steps: 0, back: 0, pitch: [0, 0], drop: 0 };
    let tPrev = 0;
    for (const t of times) {
      const r = await ev(({ t, tPrev, kind, dv }) => {
        const app = window.__lab.app, H = app.hunt.hunt, S = app.hunt.stagger, step = window.__s.step;
        if (tPrev === 0 && t === 0) {
          const p = app.play.player; H.yaw = Math.atan2(p.x - H.x, p.z - H.z) + Math.PI / 2;   // side on to the camera
          window.__x0 = { x: H.x, z: H.z }; const fx = -Math.sin(H.yaw), fz = -Math.cos(H.yaw);   // from the front: pushed straight back
          window.__info = { steps: 0, back: 0, pmin: 0, pmax: 0, drop: 0, s0: window.__count.steps };
          if (kind === 'shot') { H.shot(H.x - fx * 6, H.z - fz * 6); app.hunt.hit('shot', fx, fz, 0.027); } else { H.stun(1.8); app.hunt.hit('door', fx, fz, dv); }
        }
        const n = Math.round((t - tPrev) * 60);
        for (let i = 0; i < n; i++) { step(1); const I = window.__info; I.back = Math.max(I.back, Math.hypot(H.x - window.__x0.x, H.z - window.__x0.z)); I.pmin = Math.min(I.pmin, S.pitch); I.pmax = Math.max(I.pmax, S.pitch); I.drop = Math.max(I.drop, S.drop); I.steps = window.__count.steps - I.s0; (I.trace ??= []).push([+(H.x - window.__x0.x).toFixed(3), +(H.z - window.__x0.z).toFixed(3), +S.vx.toFixed(2), +S.vz.toFixed(2), +S.pitch.toFixed(1), H.state, +H.speed.toFixed(2), S.driving ? 1 : 0]); }
        return window.__info;
      }, { t, tPrev, kind, dv });
      Object.assign(info, r); await save(`${tag}-${String(Math.round(t * 100)).padStart(3, '0')}`); tPrev = t;
    }
    await ev(() => window.__s.step(180));
    return info;
  };
  const blow = await strip('blow', 'door', 0.55, [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1.1, 1.6]);
  writeFileSync(resolve(out, 'blow-trace.json'), JSON.stringify(blow.trace)); delete blow.trace; console.log('blow', JSON.stringify(blow));
  check(blow.steps >= 1, `a hard blow from the front makes her step back (${blow.steps} recovery steps, ${blow.back.toFixed(2)} m)`);
  check(blow.pmin < -3, `her trunk is thrown back first (${blow.pmin.toFixed(1)} deg)`);
  const shot = await strip('shot', 'shot', 0, [0, 0.15, 0.3, 0.5, 0.8, 1.2]);
  writeFileSync(resolve(out, 'shot-trace.json'), JSON.stringify(shot.trace)); delete shot.trace; console.log('shot', JSON.stringify(shot));
  check(shot.drop > 0.08, `a shot buckles her knees (${shot.drop.toFixed(2)} m)`);
  const errs = messages.filter((m) => /pageerror|error:/.test(m) && !/favicon|AudioContext/.test(m));
  check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
