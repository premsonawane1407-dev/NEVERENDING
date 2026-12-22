/**
 * Phase 2 end-to-end checks of the first-person layer in a real browser (Edge). Input goes through the real Input class
 * (injectKey / injectMouse write the same state the DOM listeners write); frames are stepped with synthetic time so
 * the results are deterministic. Exit code 1 on any failure.   node tools/perf/play-e2e.mjs [--gpu dgpu|igpu]
 */
import { withPage } from './browser.mjs';

const gpu = process.argv[process.argv.indexOf('--gpu') + 1] === 'igpu' ? 'igpu' : 'dgpu';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

await withPage({ gpu, query: '?nogui&nohud&fresh', width: 1280, height: 720, extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  await page.evaluate(() => {
    const app = window.__lab.app, play = app.play; app.paused = true; // we drive frames by hand
    window.__P = {
      app, play, p: play.player, inp: play.input, cam: app.lab.camera,
      reset(x = 4.4, z = 16, yaw = 0) { play.enter(); play.setPaused(false); play.player.teleport(x, z, yaw, 0); play.motion.reset(); play.loop.reset(); app.settings.camera.motion = { master: 100, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: false }; play.refreshComfort(); play.inp = null; },
      hold(keys) { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) play.input.injectKey(k, keys.includes(k)); },
      run(sec, dt = 1 / 60, each) { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { play.update(dt); if (each) each(i); } },
    };
  });
  const E = (f) => page.evaluate(f);

  // ---- locomotion
  await E(() => { const P = window.__P; P.reset(); P.hold(['KeyW']); P.run(3); });
  const walk = await E(() => ({ v: window.__P.p.speed, z: window.__P.p.z }));
  check('walks at walk speed (≈1.55 m/s)', Math.abs(walk.v - 1.55) < 0.05, `${walk.v.toFixed(3)} m/s`);
  await E(() => { const P = window.__P; P.reset(); P.hold(['KeyW', 'ShiftLeft']); P.run(3); });
  const spr = await E(() => window.__P.p.speed);
  check('Shift sprints at ≈3.49 m/s (walk × 2.25)', Math.abs(spr - 3.4875) < 0.1, `${spr.toFixed(3)} m/s`);
  const stam = await E(() => { const P = window.__P; P.reset(0, 40, 0); P.p.teleport(0, 40); P.hold(['KeyW', 'ShiftLeft']); const v0 = (P.run(2), P.p.speed); P.p.teleport(0, 40); P.run(60); return { v0, v1: P.p.speed }; });
  check('NO stamina: still at full sprint speed after 60 more seconds', Math.abs(stam.v1 - stam.v0) < 0.05, `${stam.v0.toFixed(2)} → ${stam.v1.toFixed(2)} m/s`);

  // ---- aim path has no added latency, and body motion never changes the aim
  const aim = await E(() => { const P = window.__P; P.reset(); P.hold([]); P.run(0.5); const before = P.cam.rotation.y; P.inp = P.play.input; P.play.input.injectMouse(200, -120); P.play.update(1 / 60); const s = P.p.cfg.mouseSensitivity;
    return { dyaw: P.cam.rotation.y - before, expected: -200 * s, pitch: P.p.pitch, expectedPitch: 120 * s, camPitchMinusLayer: P.cam.rotation.x - P.play.motion.pitch }; });
  check('mouse delta changes the camera yaw in the SAME frame, exactly (no smoothing/lag)', Math.abs(aim.dyaw - aim.expected) < 1e-9, `${aim.dyaw.toFixed(6)} vs ${aim.expected.toFixed(6)} rad`);
  check('camera pitch = aim pitch + small layer offset only', Math.abs(aim.camPitchMinusLayer - aim.pitch) < 1e-9);
  const keep = await E(() => { const P = window.__P; P.reset(); P.p.look(50, 20); const y = P.p.yaw, pt = P.p.pitch; P.hold(['KeyW', 'ShiftLeft', 'KeyD']); P.run(6, 1 / 60, () => { if (P.cam.rotation.y !== P.p.yaw) throw new Error('camera yaw differs from aim yaw'); }); return { dy: P.p.yaw - y, dp: P.p.pitch - pt }; });
  check('sprinting/strafing never alters the aim, and camera yaw always equals aim yaw', keep.dy === 0 && keep.dp === 0);

  // ---- collision with a house: no penetration, stops one radius away
  const col = await E(() => { const P = window.__P; const L = P.app.lab; const h = L.collision.all.filter((c) => c.kind === 'box' && c.tag === 'house').find((c) => c.cx < 0 && Math.abs(c.cz) < 40); P.reset(-8, h.cz, Math.PI / 2); P.p.teleport(-8, h.cz, Math.PI / 2, 0); P.hold(['KeyW', 'ShiftLeft']);
    let bumps = 0; P.run(8, 1 / 60, () => { if (P.p.bumpImpact > 0) bumps++; });
    const pos = { x: P.p.x, z: P.p.z }; const contact = { count: 0, nx: 0, nz: 0, impact: 0, tag: '' }; const moved = L.collision.resolve(pos, P.p.cfg.radius, contact);
    return { x: P.p.x, bumps, overlap: Math.hypot(pos.x - P.p.x, pos.z - P.p.z), moved }; });
  check('sprinting straight into a house stops without penetrating it', col.overlap < 1e-6 && col.x > -13.5 && col.x < -8, `stopped at x=${col.x.toFixed(2)}, ${col.bumps} bump frames`);

  // ---- surfaces and footsteps; curb glide
  const walkAcross = await E(() => { const P = window.__P; const L = P.app.lab; P.reset(0, -400, -Math.PI / 2); P.p.teleport(-1, 5, -Math.PI / 2, 0);   // yaw -90° = facing +x (toward the right sidewalk/lawn)
    const surf = new Set(); const stepDeltas = []; let maxJump = 0, lastY = null; P.p.onFootstep = (f, s) => { surf.add(s); P.play.footsteps++; P.play.motion.footstep(f, P.p.speed, P.p.sprintFactor, P.play.mult); };
    P.hold(['KeyW']); P.run(9, 1 / 60, () => { if (P.p.stepDelta !== 0) stepDeltas.push(+P.p.stepDelta.toFixed(3)); if (lastY !== null) maxJump = Math.max(maxJump, Math.abs(P.cam.position.y - lastY)); lastY = P.cam.position.y; });
    return { surfaces: [...surf], stepDeltas, maxJump, x: P.p.x }; });
  check('footsteps report the surface under the player (asphalt → concrete → grass)', ['asphalt', 'concrete', 'grass'].every((s) => walkAcross.surfaces.includes(s)), walkAcross.surfaces.join(', '));
  check('curb and sidewalk produce step events (curb up ~18 cm incl. the gutter pan, then down to the sidewalk)', walkAcross.stepDeltas.length >= 2 && walkAcross.stepDeltas[0] > 0.12, JSON.stringify(walkAcross.stepDeltas));
  const bigStep = Math.max(0, ...walkAcross.stepDeltas.map(Math.abs));
  check('the camera GLIDES over curbs: largest per-frame vertical jump while walking over them < 10 % of the step height', walkAcross.maxJump < 0.10 * bigStep, `${(walkAcross.maxJump * 100).toFixed(2)} cm of a ${(bigStep * 100).toFixed(1)} cm step`);

  // ---- terrain: the street rises and falls, houses sit at different heights; the player follows it without floating, jitter or step-bobbing
  const hill = await E(() => { const P = window.__P; const L = P.app.lab; P.reset(0, -400, 0); P.p.teleport(0.5, 30, 0, 0); P.hold(['KeyW', 'ShiftLeft']);
    const g = { y: 0, surface: '' }; let maxFloat = 0, maxJump = 0, lastY = null, steps = 0, minEye = 9, climb = 0, lastGy = null; const eyeH = P.p.cfg.eyeHeight;
    P.run(70, 1 / 60, () => { L.ground.sample(P.p.x, P.p.z, g); maxFloat = Math.max(maxFloat, Math.abs(P.p.y - g.y)); if (P.p.stepDelta !== 0) steps++; if (lastY !== null) maxJump = Math.max(maxJump, Math.abs(P.cam.position.y - lastY)); lastY = P.cam.position.y; minEye = Math.min(minEye, P.cam.position.y - g.y); if (lastGy !== null) climb += g.y - lastGy; lastGy = g.y; });
    return { z: P.p.z, maxFloat, maxJump, steps, minEye, climb, eyeH }; });
  check('sprinting down the whole street: reaches the far end (the hill does not block or trap the player)', hill.z < -190, 'z=' + hill.z.toFixed(1));
  check('the body follows the ground: never floats or sinks more than 3 cm while sprinting over the hill', hill.maxFloat < 0.03, (hill.maxFloat * 100).toFixed(2) + ' cm');
  check('smooth slope: the road produces no step events, and the camera never jumps more than 1.2 cm per frame', hill.steps === 0 && hill.maxJump < 0.012, hill.steps + ' step events, max jump ' + (hill.maxJump * 100).toFixed(2) + ' cm');
  check('the eye stays about 1.45 m above the ground the whole way (no clipping into the hill)', hill.minEye > 1.30, 'min ' + hill.minEye.toFixed(2) + ' m');
  check('the street really climbs: net rise of more than 3 m between the first and last metre of the walk', hill.climb > 3.0, hill.climb.toFixed(2) + ' m');

  const upStairs = await E(() => { const P = window.__P; const L = P.app.lab; const G = L.grade; const pad = G.pads.filter((p) => p.kind === 'walk' && p.stairs).sort((a, b) => b.stairs.n - a.stairs.n)[0]; if (!pad) return { none: true, pads: G.pads.length, terraced: G.lots.filter((l) => l.terraced).length };
    const s = pad.side; P.reset(0, -400, 0); P.p.teleport(s * 4.6, pad.zc, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0); P.hold(['KeyW']); let steps = 0; const g = { y: 0, surface: '' }; L.ground.sample(s * 4.6, pad.zc, g); const y0 = g.y;
    const upd = P.p.step.bind(P.p); P.p.step = (...a) => { const r = upd(...a); if (P.p.stepDelta !== 0) steps++; return r; };      // count per fixed tick (the loop runs 2 ticks per frame)
    P.run(10, 1 / 60); P.p.step = upd;
    return { none: false, n: pad.stairs.n, steps, rise: P.p.y - y0, d: Math.abs(P.p.x), d1: pad.d1, side: s, terraced: G.lots.filter((l) => l.terraced).length }; });
  check('a front walk with stairs can be climbed to the door: step events match the risers, and it ends level with the porch', !upStairs.none && upStairs.steps >= upStairs.n - 1 && upStairs.d > upStairs.d1 - 1.0 && upStairs.rise > 0.5, JSON.stringify(upStairs));

  const wall = await E(() => { const P = window.__P; const L = P.app.lab; const G = L.grade; let pick = null; for (const l of G.lots) { if (!l.terraced) continue; const z = l.zPlateau; if (G.wallHeight(l.side, z) > 0.45 && !G.wallGaps(l.side).some(([a, b]) => z > a - 2 && z < b + 2)) { pick = { side: l.side, z }; break; } } if (!pick) return { none: true };
    P.reset(0, -400, 0); P.p.teleport(pick.side * 4.6, pick.z, pick.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0); P.hold(['KeyW', 'ShiftLeft']); const g = { y: 0, surface: '' }; L.ground.sample(pick.side * 4.6, pick.z, g); const y0 = g.y; let maxRise = 0;
    P.run(6, 1 / 60, () => { maxRise = Math.max(maxRise, P.p.y - y0); });
    return { none: false, d: Math.abs(P.p.x), maxRise, wallH: G.wallHeight(pick.side, pick.z) }; });
  check('a retaining wall blocks the player (cannot be walked or sprinted up)', !wall.none && wall.d < 5.3 && wall.maxRise < 0.3, JSON.stringify(wall));

  // ---- comfort controls
  const comfort = await E(() => { const P = window.__P; const run = (m) => { P.reset(0, 40, 0); P.p.teleport(0, 40, 0, 0); P.app.settings.camera.motion = m; P.play.refreshComfort(); P.hold(['KeyW', 'ShiftLeft']); let mx = 0, mr = 0, my = 0; P.run(10, 1 / 60, (i) => { const ph = i % 120; if (ph === 30 || ph === 90) P.play.input.injectMouse(150, 0); else if (ph === 60) P.play.input.injectMouse(-300, 0); mx = Math.max(mx, Math.abs(P.play.motion.offX)); mr = Math.max(mr, Math.abs(P.play.motion.roll)); my = Math.max(my, Math.abs(P.play.motion.offY)); }); return { mx, mr, my }; };
    const full = run({ master: 100, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: false });
    const zero = run({ master: 0, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: false });
    const red = run({ master: 100, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: true }); return { full, zero, red }; });
  check('with all comfort sliders at 0, sprinting and turning produce ZERO camera motion', comfort.zero.mx === 0 && comfort.zero.mr === 0 && comfort.zero.my < 1e-9, JSON.stringify(comfort.zero));
  check('default sprint roll stays under the 3° cap', comfort.full.mr <= 3 * Math.PI / 180 + 1e-9, `${(comfort.full.mr * 180 / Math.PI).toFixed(2)}°`);
  check('reduce-motion preset is much calmer than default (roll < 0.5° cap, no sway)', comfort.red.mr <= 0.5 * Math.PI / 180 + 1e-9 && comfort.red.mx === 0 && comfort.red.my < comfort.full.my, `roll ${(comfort.red.mr * 180 / Math.PI).toFixed(2)}°, bob ${(comfort.red.my * 100).toFixed(1)} vs ${(comfort.full.my * 100).toFixed(1)} cm`);

  // ---- keys: F toggles the flashlight; pause blocks movement
  const keys = await E(() => { const P = window.__P; P.reset(); const f0 = P.app.lab.flashlight.on; P.play.input.injectKey('KeyF', true); P.play.input.injectKey('KeyF', false); P.play.update(1 / 60); const f1 = P.app.lab.flashlight.on;
    P.play.input.injectKey('KeyF', true); P.play.input.injectKey('KeyF', false); P.play.update(1 / 60); const f2 = P.app.lab.flashlight.on; return { f0, f1, f2 }; });
  check('F toggles the flashlight (on → off → on)', keys.f0 === true && keys.f1 === false && keys.f2 === true);
  const paused = await E(() => { const P = window.__P; P.reset(); P.hold(['KeyW']); P.play.setPaused(true); const z0 = P.p.z; P.run(2); const z1 = P.p.z; P.play.setPaused(false); return { moved: Math.abs(z1 - z0) }; });
  check('while paused (Esc / pointer lock lost) the player does not move even with keys held', paused.moved === 0);

  // ---- lens modulation while sprinting (capped at Documentary 100 %; disabled by reduce-motion)
  const lens = await E(() => { const P = window.__P; const app = P.app; P.reset(0, 40, 0); P.p.teleport(0, 40, 0, 0); app.settings.camera.intensity = 60; app.settings.camera.preset = 'documentary'; app.applyAll(); const idle = app.effectiveLens().distortion;
    P.hold(['KeyW', 'ShiftLeft']); P.run(4); const sprint = app.effectiveLens().distortion; P.hold([]); P.run(5); const after = app.effectiveLens().distortion;
    app.settings.camera.motion.reduceMotion = true; P.hold(['KeyW', 'ShiftLeft']); P.p.teleport(0, 40, 0, 0); P.run(4); const reduced = app.effectiveLens().distortion; app.settings.camera.motion.reduceMotion = false; app.settings.camera.intensity = 100; P.p.teleport(0, 40, 0, 0); P.run(4); const cap = app.effectiveLens().distortion; app.settings.camera.intensity = 60; return { idle, sprint, after, reduced, cap }; });
  check('sprinting increases the lens effect, and it relaxes again when you stop', lens.sprint > lens.idle * 1.2 && Math.abs(lens.after - lens.idle) < 1e-3, JSON.stringify({ idle: +lens.idle.toFixed(4), sprint: +lens.sprint.toFixed(4), after: +lens.after.toFixed(4) }));
  check('reduce-motion disables the sprint lens effect', Math.abs(lens.reduced - lens.idle) < 1e-3);
  check('sprint modulation never exceeds Documentary 100 % (≤ 4 % distortion — your "no excessive fisheye" rule)', lens.cap <= 0.0401, lens.cap.toFixed(4));

  // ---- pause menu and view-model
  const ui = await E(() => { const P = window.__P; P.reset(); P.play.setPaused(true); const shown = document.getElementById('pause').style.display; const hasSliders = document.querySelectorAll('#pm-sliders input[type=range]').length; P.play.setPaused(false); const hidden = document.getElementById('pause').style.display;
    const v = P.play.view; return { shown, hidden, hasSliders, torch: v.scene.children.length > 2, head: v.headPos.toArray().map((x) => +x.toFixed(3)) }; });
  check('pause menu appears when paused (with 6 comfort sliders) and hides on resume', ui.shown === 'flex' && ui.hidden === 'none' && ui.hasSliders === 6, JSON.stringify(ui));
  const beam = await E(() => { const P = window.__P; P.reset(); P.hold(['KeyW']); P.run(1); const g = P.app.lab.flashlight.group; const v = P.play.view; return { same: Math.hypot(g.position.x - v.headPos.x, g.position.y - v.headPos.y, g.position.z - v.headPos.z) }; });
  check('the flashlight beam originates at the torch in the hand (follows the view-model)', beam.same < 1e-9, `${beam.same}`);

  // ---- the licensed hand really grips the torch (contact-fitted), and the second hand is optional
  const grip = await E(() => { const P = window.__P; const v = P.play.view; v.setTwoHands(false); const one = v.hands.length; const st = v.hands[0].stats; const mirrored = v.hands[0].mirror; v.setTwoHands(true); const two = v.hands.length; const st2 = v.hands[1].stats; v.setTwoHands(false);
    return { one, two, st, st2, mirrored, palmMin: v.hands[0].spec.minPalmTouch }; });
  check('one right hand by default; the supporting (mirrored) hand is optional', grip.one === 1 && grip.two === 2 && grip.mirrored === false);
  check('grip: the skin touches the barrel (≥ 60 vertices within 3 mm) and does not sink into it (≤ 12 vertices > 1.5 mm inside)', grip.st.touch >= 60 && grip.st.pen <= 12, JSON.stringify(grip.st));
  check('grip: fingers AND palm are in contact, not just fingertips', grip.st.fingerTouch >= 25 && grip.st.palmTouch >= grip.palmMin, `fingers ${grip.st.fingerTouch}, palm ${grip.st.palmTouch}`);
  check('support hand also touches the barrel without sinking in', grip.st2.touch >= 40 && grip.st2.pen <= 15, JSON.stringify(grip.st2));

  // ---- a window that cannot capture the mouse (embedded pane, sandboxed frame) must not log unhandled errors, and must say why
  const lockDeny = await E(async () => {
    const P = window.__P; const errs = []; const onRej = (ev) => errs.push(String(ev.reason)); window.addEventListener('unhandledrejection', onRej);
    const proto = HTMLElement.prototype, orig = proto.requestPointerLock; const canvas = document.querySelector('canvas'); const inp = P.play.input; const out = {};
    const settle = () => new Promise((r) => setTimeout(r, 250));
    try {
      let calls = 0; inp.lockBlocked = false; P.play.menu.setNotice(null);
      proto.requestPointerLock = function () { calls++; return Promise.reject(new DOMException('The root document of this element is not valid for pointer lock.', 'WrongDocumentError')); };
      canvas.click(); await settle(); canvas.click(); await settle();
      out.perm = { calls, blocked: inp.lockBlocked, notice: P.play.menu.notice };
      // transient refusal (the browser's short cool-down after Esc): no permanent block, no notice, retried on the next click
      let calls2 = 0; inp.lockBlocked = false; P.play.menu.setNotice(null);
      proto.requestPointerLock = function () { calls2++; return Promise.reject(new DOMException('The user has exited the lock before this request was completed.', 'SecurityError')); };
      canvas.click(); await settle(); canvas.click(); await settle();
      out.transient = { calls: calls2, blocked: inp.lockBlocked, notice: P.play.menu.notice };
    } finally { proto.requestPointerLock = orig; window.removeEventListener('unhandledrejection', onRej); inp.lockBlocked = false; P.play.menu.setNotice(null); }
    out.errs = errs; return out;
  });
  check('a window that cannot lock the mouse: no unhandled errors, asks once, shows a notice (not retried forever)', lockDeny.errs.length === 0 && lockDeny.perm.calls === 1 && lockDeny.perm.blocked === true && /mouse capture/i.test(lockDeny.perm.notice), JSON.stringify(lockDeny));
  check('a transient lock refusal (just pressed Esc) is not treated as permanent and shows no notice', lockDeny.transient.blocked === false && lockDeny.transient.notice === '' && lockDeny.transient.calls === 2, JSON.stringify(lockDeny.transient));

  // ---- a REAL keyboard F press (DOM event, as a player would) toggles the torch exactly once in play mode
  const realF = await E(async () => { const P = window.__P; P.reset(); P.p.teleport(0, 40, 0, 0); const fl = P.app.lab.flashlight; fl.setOn(true); const before = fl.on;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f', bubbles: true })); P.run(2); const after = fl.on; return { before, after }; });
  check('a real keyboard F press toggles the flashlight once (no double toggle with the Lab key handler)', realF.before === true && realF.after === false, JSON.stringify(realF));

  // ---- cost and allocations
  const cost = await E(() => { const P = window.__P; P.reset(); P.hold(['KeyW', 'ShiftLeft']); P.run(8); P.play.stepCostUs = 0; for (let i = 0; i < 120; i++) { P.p.teleport(4.4, 16, 0, 0); P.run(0.5, 1 / 60); } return P.play.stepCostUs; });
  check('fixed-step block costs < 300 µs per rendered frame (plan budget 0.3 ms)', cost < 300, `${cost.toFixed(1)} µs`);
  const heap = await E(async () => { const P = window.__P; P.reset(); P.hold(['KeyW', 'ShiftLeft']); P.run(5); window.gc(); await new Promise((r) => setTimeout(r, 50)); window.gc(); const h0 = performance.memory.usedJSHeapSize;
    for (let k = 0; k < 40; k++) { P.p.teleport(4.4, 30, 0, 0); P.run(5, 1 / 60); } window.gc(); await new Promise((r) => setTimeout(r, 50)); window.gc(); return (performance.memory.usedJSHeapSize - h0) / 1024; });
  check('no per-frame allocations: JS heap growth over 200 s of simulated play < 256 KB (after GC)', heap < 256, `${heap.toFixed(1)} KB`);
  check('console is clean', messages.length === 0, messages.slice(0, 3).join(' | '));
});
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
