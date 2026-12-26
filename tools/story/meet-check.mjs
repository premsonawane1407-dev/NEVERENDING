/**
 * The first meeting in a real browser (stage 2b, src/story/FirstEncounter.ts): goes into the house the story chose, stands where one of
 * the meeting's places can be seen from (`?meet=now`: no pieces of evidence needed, a short wait inside), lets it run (footsteps, the door
 * easing open, her standing there), walks toward her until she steps aside, and waits for the door to drift shut. Checks that she was put
 * where the player could not see, that the hunt stayed away all through it, and that the music was hushed; writes PNGs of each moment.
 * Steps the game by hand at 60 fps of game time, like tools/story/story-shots.mjs.
 *   node tools/story/meet-check.mjs [outDir] [--env dusk|night]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/meet');
const env = flag('--env', 'night'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=1&meet=now&scares=0&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story && window.__lab.app.hunt, null, { timeout: 900000 });
  const ev = (f, a) => page.evaluate(f, a);
  const save = async (name) => { const u = await ev(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const her = await ev(async () => {
    const L = window.__lab, app = L.app, play = app.play, lab = app.lab; app.paused = true;
    app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const T = { steps: 0, maxStep: 0, hunt: new Set(), hush: 0, shownSeen: null, last: null };
    window.__shot = {
      T,
      step(n = 1) {
        for (let i = 0; i < n; i++) {
          app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60);
          const f = app.story.first; T.hunt.add(app.hunt.hunt.state); if (app.story.meeting) T.hush++;
          if (f?.herShown) { if (T.last) T.maxStep = Math.max(T.maxStep, Math.hypot(f.x - T.last[0], f.z - T.last[1])); T.last = [f.x, f.z]; } else T.last = null;
        }
      },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
    };
    const s = app.story.story; return s.her ? { ...s.her } : null;
  });
  console.log('her house:', her); if (!her) { check(false, 'the story chose a house'); return; }
  const stages = await ev(async (h) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player;
    p.teleport(h.x + 7, h.z, Math.PI / 2, 0); app.play.body.fresh = true;
    for (let i = 0; i < 600 && !(app.lab.furnisher.furnished(h.key) && app.story.first); i++) { S.step(2); await new Promise((r) => setTimeout(r, 40)); }
    const f = app.story.first; return f ? f.world.stages().map((s) => ({ kind: s.kind, door: s.door, her: s.herRoom, near: s.nearRoom, doorway: s.doorway, wait: s.wait, stand: s.stand })) : [];
  }, her);
  console.log('places she can be met:', stages.length, stages.map((s) => `${s.kind} ${s.door} ${s.her}<-${s.near}`).join(', '));
  check(stages.length > 0, 'her house has places for the meeting');
  // a spot to watch from: 5.5 m back from where she will be seen, through the doorway, standing on the house's floor
  const spot = await ev(async (stages) => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player, g = app.lab.gameplay, f = app.story.first;
    for (const s of stages) {
      const nx = s.doorway.x - s.wait.x, nz = s.doorway.z - s.wait.z, nl = Math.hypot(nx, nz), ux = nx / nl, uz = nz / nl, tx = -uz, tz = ux;     // u: out of her room; t: along the wall
      const tries = [];
      for (const back of [5.5, 4.6, 6.4, 3.8]) for (const [a, b] of [[1, 0], [0.8, 0.6], [0.8, -0.6], [0.3, 0.95], [0.3, -0.95]]) tries.push([s.stand.x + (ux * a + tx * b) * back, s.stand.z + (uz * a + tz * b) * back]);
      for (const [x, z] of tries) {
        const fl0 = g.floors.at(x, z, 2, 1.0); if (!fl0 || fl0.surface === 'concrete') continue;
        p.teleport(x, z, 0, 0); app.play.body.fresh = true; S.step(3); const fl = g.floors.at(p.x, p.z, p.y + 0.3, 1.0);
        if (Math.hypot(p.x - x, p.z - z) > 0.08 || !fl || fl.surface === 'concrete') continue;
        const dx = s.doorway.x - p.x, dz = s.doorway.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = -0.05; S.step(2);
        const c = f.choose(); if (!c || c.door !== s.door || c.kind !== s.kind) continue;
        return { stage: s, at: { x: +p.x.toFixed(2), z: +p.z.toFixed(2) } };
      }
    }
    return null;
  }, stages);
  console.log('watching from:', JSON.stringify(spot)); check(!!spot, 'found somewhere to watch from inside');
  if (!spot) return;
  // let it run: footsteps, the door, her
  const shots = [];
  const stepUntil = async (phase, max) => ev(async ([phase, max]) => { const app = window.__lab.app, S = window.__shot; for (let i = 0; i < max; i++) { S.step(6); if ((app.story.first?.phase ?? '') === phase) return true; await new Promise((r) => setTimeout(r, 5)); } return false; }, [phase, max]);
  const started = await stepUntil('steps', 400);
  if (!started) console.log('not started:', JSON.stringify(await ev(() => { const app = window.__lab.app, f = app.story.first, p = app.play.player; return { phase: f.phase, why: f.why, inside: f.world.inside(), found: f.world.found(), allowed: f.world.allowed(), busy: f.world.busy(), p: [p.x, p.z], hold: app.story.holdHunt }; })));
  check(started, 'the footsteps start'); if (!started) return; await save('1-footsteps'); shots.push('1-footsteps');
  check(await stepUntil('wait', 200), 'she is at the door (put there unseen)');
  const placed = await ev(() => { const app = window.__lab.app, f = app.story.first, st = f.stage; return { stage: `${st.kind} ${st.door}`, inView: f.host.visible(f.x, f.host.ground(f.x, f.z), f.z) }; });
  console.log('meeting at:', placed.stage); check(!placed.inView, 'she was not in the player\'s view when she was put there');
  check(await stepUntil('opening', 300), 'the door eases open'); await ev(() => window.__shot.step(80)); await save('2-door-opening'); shots.push('2-door-opening');
  const stare = await stepUntil('stare', 400); check(stare, 'the player sees her standing there');
  const face = await ev(() => window.__lab.app.stage.activeName); check(face === 'huntress_calm', `she is met as she was that evening, dressed for her date, no saw (${face})`);
  await ev(() => window.__shot.step(120)); await save('3-she-stands'); shots.push('3-she-stands');
  const look = await ev(() => { const app = window.__lab.app, f = app.story.first; return { seen: +f.seen.toFixed(2), x: f.x, z: f.z, phase: f.phase }; });
  console.log('standing:', JSON.stringify(look));
  // walk toward her until she steps aside
  const went = await ev(async () => {
    const app = window.__lab.app, S = window.__shot, p = app.play.player, f = app.story.first; let n = 0;
    while (f.phase === 'stare' && n++ < 600) { const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz); p.yaw = Math.atan2(-dx, -dz); p.teleport(p.x + (dx / d) * 0.02, p.z + (dz / d) * 0.02, p.yaw, p.pitch); S.step(1); }
    return f.phase;
  });
  console.log('after walking toward her:', went); check(went === 'aside' || went === 'after', 'she steps aside when the player comes toward her');
  await ev(() => window.__shot.step(20)); await save('4-steps-aside'); shots.push('4-steps-aside');
  check(await stepUntil('after', 300), 'she is gone (hidden by the wall, or while the player was not looking)');
  await ev(async () => { const app = window.__lab.app, S = window.__shot, p = app.play.player, f = app.story.first, s = f.stage; p.teleport(p.x - (s.doorway.x - p.x) * 0.5, p.z - (s.doorway.z - p.z) * 0.5, p.yaw, p.pitch); S.step(30); });     // step back so the door can shut
  await save('5-doorway-empty'); shots.push('5-doorway-empty');
  check(await stepUntil('done', 400), 'the meeting ends');
  await save('6-door-shut'); shots.push('6-door-shut');
  const T = await ev(() => { const app = window.__lab.app, f = app.story.first, T = window.__shot.T; return { hunt: [...T.hunt], hush: T.hush, maxStep: +T.maxStep.toFixed(3), log: f.log, happened: app.story.story.state.happened('A.encounter'), hold: app.story.holdHunt }; });
  console.log('log:', T.log.join(' | '));
  check(T.hunt.length === 1 && T.hunt[0] === 'dormant', `the hunt stayed away all through it (states seen: ${T.hunt.join(', ')})`);
  check(T.hush > 0, 'the music was hushed for it');
  check(T.maxStep < 0.06, `she walked, never jumped (largest step in a frame ${T.maxStep} m)`);
  check(T.happened, 'it is recorded as happened (it will not happen again this run)');
  check(T.hold, 'the hunt is still held back (the quiet, and the breath after the meeting)');
  console.log('pictures:', shots.map((s) => `${s}.png`).join(', '), 'in', out);
  const errs = messages.filter((m) => /error/i.test(m)).slice(0, 8); if (errs.length) console.log('page errors:', errs);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
