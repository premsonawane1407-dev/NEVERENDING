/**
 * End-to-end check of the Stage 1 sighting demo in the real streamed city (the game with ?sighting), headless Edge on the dedicated GPU.
 *   node tools/characters/sighting-e2e.mjs [--model calm|hunter|chainsaw] [--spots 6] [--shots] [--seed 7001]
 * For each of several streets, the player stands on the right-hand sidewalk looking along the street (odd-numbered streets: walks forward), the sighting is triggered, and the whole
 * encounter is simulated at 60 Hz exactly as the frame loop does it (play update, world update, the onFrame hooks), checking:
 *   - she appears out of sight (>= 58 m, fog), and never pops in view
 *   - no frame moves her more than a running stride (no teleport), her feet are on the ground
 *   - she never stands inside a solid (house, garage, wall, fence, tree, car, bush, prop, pole, mailbox) while walking or running
 *   - she is removed only when the player cannot see her (outside the view, beyond the fog's reach, or behind a house / wall / tree)
 *   - the encounter completes: approach -> watch -> flee -> gone
 *   - time spent planning the escape, console clean
 * --shots saves captures/char/sight_*.png (emerging from the fog, approaching, watching, running).
 */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d), model = opt('--model', 'calm'), SPOTS = +opt('--spots', 6), SEED = opt('--seed', ''), shots = a.includes('--shots'), noWarm = a.includes('--nocharwarm'), trace = a.includes('--trace'), only = opt('--only', '');
const query = `?sighting${model === 'calm' ? '' : '=' + model}&only=walk&nogui&nohud&fresh${noWarm ? '&nocharwarm' : ''}&world=city${SEED ? '&seed=' + SEED : ''}`;
let failed = 0; const check = (ok, name, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); if (!ok) failed++; };

await withPage({ gpu: 'dgpu', width: shots ? 2400 : 1600, height: shots ? 1350 : 900, query }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.sighting, null, { timeout: 180000 });
  await page.evaluate(() => {
    const L = window.__lab, app = L.app, lab = app.lab, play = app.play, S = app.sighting; app.paused = true; app.setFog('medium'); lab.flashlight.setOn(true);
    const col = lab.collision, world = lab.city.world, TALL = new Set(['house', 'garage', 'wall', 'tree']), stage = app.stage;
    const X = (window.__sx = { S });
    X.step = (dt) => { if (X.track && S.state !== 'waiting') play.player.yaw = Math.atan2(-(S.x - play.player.x), -(S.z - play.player.z));   // the player's eyes follow her (close-up shots)
      play.update(dt); app.time += dt; lab.update(dt, app.time); for (const f of app.onFrame) f(dt); };
    X.hide = []; const hide0 = stage.hide.bind(stage);
    const eyeOf = () => { const c = lab.camera; return { x: c.position.x, z: c.position.z }; };
    const inView = (x, y, z) => { const c = lab.camera, p = c.position.clone().set(x, y + 1, z).project(c); return p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; };
    X.exposed = (x, z) => { const e = eyeOf(), d = Math.hypot(x - e.x, z - e.z); return d <= 58 && !(d >= 1 && col.raycast(e.x, e.z, (x - e.x) / d, (z - e.z) / d, d, TALL) < d - 0.5); };
    X.visibleToPlayer = (x, z) => { const e = eyeOf(), d = Math.hypot(x - e.x, z - e.z); if (d > 58) return false; if (!inView(x, lab.groundY(x, z), z)) return false; return !(col.raycast(e.x, e.z, (x - e.x) / d, (z - e.z) / d, d, TALL) < d - 0.5); };
    stage.hide = () => { X.hide.push({ x: S.x, z: S.z, visible: X.visibleToPlayer(S.x, S.z), exposed: X.exposed(S.x, S.z), dist: Math.hypot(S.x - eyeOf().x, S.z - eyeOf().z), from: S.state }); hide0(); };
    X.inside = (x, z) => { for (const c of col.query(x, z, 1.2)) { if (c.tag === 'edge') continue; if (c.kind === 'circle') { if (Math.hypot(x - c.x, z - c.z) < c.r + 0.2) return c.tag; } else { const px = x - c.cx, pz = z - c.cz, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos; if (Math.abs(lx) < c.hx + 0.2 && Math.abs(lz) < c.hz + 0.2) return c.tag; } } return ''; };
    // long, gently graded streets near the origin
    X.spots = () => {
      const es = world.ensure(-500, -500, 500, 500).filter((e) => { const c = world.ctx(e); return c.eg.sB - c.eg.sA > 140 && c.eg.maxGrade < 0.06 && c.lots.length >= 6; });
      es.sort((p, q) => Math.hypot(p.x0 + p.x1, p.z0 + p.z1) - Math.hypot(q.x0 + q.x1, q.z0 + q.z1)); return es.map((e) => e.id);
    };
    // the player on the right-hand sidewalk, looking along the street (as the game's spawn does); a fresh director state (no cooldown carried over); sighting triggered
    X.begin = async (id, walk) => {
      const { frameToWorld, frameYaw } = await import('/src/city/EdgeField.ts');
      const e = world.index.edges.get(id), eg = world.ctx(e).eg, s = eg.sA + 22, P = { x: 0, z: 0, tx: 0, tz: 0 }; frameToWorld(e, s, 4.4, P);
      play.enter(); play.setPaused(false); play.player.teleport(P.x, P.z, frameYaw(e, s), 0.02); play.motion.reset(); play.loop.reset();
      S.state = 'waiting'; S.count = 0; S.log.length = 0; S.enabled = true; S.v = 0; stage.hide(); X.hide.length = 0; S.street = null; S.waitT = 0; S.travel = 0; S.needTravel = 6; S.needTime = 3; S.force = false;
      for (let k = 0; k < 600; k++) X.step(1 / 60);                                                                   // let the streets around load
      X.render(); X.timedRender(); X.timedRender();                                                                  // the new street's own first draw (textures, shaders) is paid before she appears, so the timing below is hers alone
      S.trigger(); play.input.injectKey('KeyW', !!walk); return { e, P };
    };
    X.runUntil = (pred, maxSec) => { let t = 0; for (; t < maxSec; t += 1 / 60) { X.step(1 / 60); if (pred()) break; } return t; };
    X.render = () => app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.view);
    // wall-clock cost of one full render (gl.finish): the first one after she appears carries any shader compile
    const gl = document.querySelector('canvas').getContext('webgl2'); X.timedRender = () => { const t = performance.now(); X.render(); gl.finish(); return performance.now() - t; };
    X.dist = () => Math.hypot(S.x - lab.camera.position.x, S.z - lab.camera.position.z);
    // her screen rectangle (pixels), for close-up crops
    X.box = () => { const c = lab.camera, behind = c.position.clone().set(S.x, 0, S.z).applyMatrix4(c.matrixWorldInverse).z > -0.5;  if (behind) return null;
       W = innerWidth, H = innerHeight; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [dx, dy, dz] of [[-.5, 0, 0], [.5, 0, 0], [-.5, 1.8, 0], [.5, 1.8, 0], [0, 0, -.5], [0, 0, .5]]) { const p = c.position.clone().set(S.x + dx, lab.groundY(S.x, S.z) + dy, S.z + dz).project(c); x0 = Math.min(x0, (p.x * 0.5 + 0.5) * W); x1 = Math.max(x1, (p.x * 0.5 + 0.5) * W); y0 = Math.min(y0, (1 - (p.y * 0.5 + 0.5)) * H); y1 = Math.max(y1, (1 - (p.y * 0.5 + 0.5)) * H); } return { x0, y0, x1, y1, W, H }; };
    X.lab = lab; X.play = play; X.stage = stage;
  });
  const ids = await page.evaluate(() => window.__sx.spots());
  console.log(`streets found: ${ids.length}; using ${Math.min(SPOTS, ids.length)}`);
  check(ids.length >= 3, 'enough long streets near the origin to test on', String(ids.length));

  const rows = [];
  for (let i = 0; i < Math.min(SPOTS, ids.length); i++) {
    if (only && !only.split(',').includes(String(i))) continue;
    const r = await page.evaluate(async ({ id, walk, trace }) => {
      const X = window.__sx, S = X.S, lab = X.lab, play = X.play, stage = X.stage;
      const { e, P } = await X.begin(id, walk);
      const out = { tr: [], id, len: e.len, walk, spawned: false, spawnDist: 0, spawnVisible: null, maxStep: 0, groundErr: 0, idle: 0, firstRender: 0, otherRender: 0, solid: [], states: [], hide: null };
      let last = null, t = 0, prev = S.state; const count0 = S.count;
      for (; t < 180; t += 1 / 60) {
        X.step(1 / 60);
        if (S.state !== prev) { out.states.push(`${prev}>${S.state}@${t.toFixed(1)}s`); if (S.state === 'approach') { out.spawned = true; out.spawnDist = X.dist(); out.spawnVisible = X.visibleToPlayer(S.x, S.z); out.firstRender = X.timedRender(); out.otherRender = Math.max(X.timedRender(), X.timedRender(), X.timedRender()); } prev = S.state; }
        if (S.state !== 'waiting') {
          const cur = { x: S.x, z: S.z }; if (last) out.maxStep = Math.max(out.maxStep, Math.hypot(cur.x - last.x, cur.z - last.z)); last = cur;
          if (S.state === 'flee' && S.v < 0.2 && X.exposed(S.x, S.z)) out.idle += 1 / 60;                          // standing still in the open while running away: a stuck state
          out.groundErr = Math.max(out.groundErr, Math.abs(stage.anchor.position.y - lab.groundY(S.x, S.z)));
          const tag = X.inside(S.x, S.z); if (tag && out.solid.length < 4) out.solid.push(`${tag}@${S.x.toFixed(1)},${S.z.toFixed(1)} ${S.state}`);
        } else last = null;
        if (trace && S.state !== 'approach' && S.state !== 'waiting' && Math.round(t * 60) % 30 === 0) out.tr.push(`${t.toFixed(1)}s ${S.state} pos ${S.x.toFixed(1)},${S.z.toFixed(1)} v ${S.v.toFixed(1)} d ${X.dist().toFixed(0)} vis ${X.visibleToPlayer(S.x, S.z)} wp ${S.wi}/${S.way.length} replans ${S.replans} hid ${S.hiddenT.toFixed(1)} player ${play.player.x.toFixed(1)},${play.player.z.toFixed(1)}`);
        if (S.count > count0) break;
      }
      play.input.injectKey('KeyW', false);
      return { ...out, tEnd: +t.toFixed(1), plan: S.lastPlan, planMs: +S.lastPlanMs.toFixed(1), hide: X.hide[0] ?? null, count: S.count, final: S.state, log: S.log.map((l) => `${l.t}s ${l.state}: ${l.note}`) };
    }, { id: ids[i], walk: i % 2 === 1, trace });
    rows.push(r); if (trace) console.log(r.tr.join('\n'));
    console.log(`street ${r.id} (${r.len.toFixed(0)} m, player ${r.walk ? 'walks' : 'stands'}): ${r.states.join('  ')} | plan ${r.plan} ${r.planMs} ms | maxStep ${r.maxStep.toFixed(3)} | removed at ${r.hide ? `${r.hide.dist.toFixed(0)} m, exposed=${r.hide.exposed}` : 'never'} | idle ${r.idle.toFixed(1)} s | solids ${r.solid.length}`);
  }

  if (shots) await shootSequence(page, ids[0]);
  console.log('');
  check(rows.every((r) => r.spawned), 'a sighting started on every street', rows.map((r) => (r.spawned ? 'y' : 'n')).join(''));
  check(rows.every((r) => r.spawned && r.spawnDist >= 58 && r.spawnVisible === false), 'she appears out of the player\'s sight (>= 58 m away, fog), never in view', rows.map((r) => r.spawnDist.toFixed(0)).join(', '));
  check(rows.every((r) => r.maxStep < 0.075), 'no teleport: the largest move in one frame stays below a running stride (her 3.8 m/s run is 6.3 cm a frame at 60 Hz)', `max ${Math.max(...rows.map((r) => r.maxStep)).toFixed(3)} m`);
  check(rows.every((r) => r.groundErr < 0.35), 'her feet follow the ground (street grade) within 35 cm', `max ${Math.max(...rows.map((r) => r.groundErr)).toFixed(2)} m`);
  check(rows.every((r) => r.solid.length === 0), 'she never stands inside a solid while walking or running', rows.flatMap((r) => r.solid).join(' | ') || 'none');
  check(rows.every((r) => r.count === 1 && r.final === 'waiting'), 'the encounter completes: approach, watch, flee, gone', rows.map((r) => r.states.length).join(','));
  check(rows.every((r) => r.hide && r.hide.exposed === false && r.hide.visible === false && r.hide.dist >= 8), 'she is removed only when a house / wall / tree or the fog hides her from where the player stands (not merely out of view), and not at his feet', rows.map((r) => (r.hide ? r.hide.dist.toFixed(0) + 'm' : '-')).join(', '));
  check(rows.every((r) => r.planMs < 30), 'planning the escape is a one-off under 30 ms', `max ${Math.max(...rows.map((r) => r.planMs))} ms; plans: ${rows.map((r) => r.plan).join(', ')}`);
  check(rows.every((r) => r.firstRender < 60), 'the first frame after she appears carries no shader-compile stall (< 60 ms)', `first renders ${rows.map((r) => r.firstRender.toFixed(0)).join(', ')} ms; the next frames ${rows.map((r) => r.otherRender.toFixed(0)).join(', ')} ms`);
  check(rows.every((r) => r.idle < 3), 'she never stands still in the open for more than 3 s while running away (no stuck state)', rows.map((r) => r.idle.toFixed(1)).join(', '));
  check(rows.every((r) => r.tEnd < 175), 'no encounter hangs (each ends within 3 minutes of game time)', rows.map((r) => r.tEnd).join(', '));
  check(messages.length === 0, 'console is clean', messages.slice(0, 3).join(' | '));
  for (const r of rows) console.log(`  [${r.id}] ${r.log.join('  ·  ')}`);
});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed'); process.exit(failed ? 1 : 0);

/** Screenshots of the first street: (A) the whole encounter at normal distance (emerging from the fog, approaching, staring, running away); (B) close-ups of her gait: walking past at ~9 m,
 *  staring at ~11 m, running away (she is told to notice the player only at 11 m, which the real game does not do). Crops are enlarged. */
async function shootSequence(page, id) {
  const sharp = (await import('sharp')).default;
  const snap = async (name) => { await page.evaluate(() => window.__sx.render()); await page.waitForTimeout(150); await page.screenshot({ path: `captures/char/sight_${name}.png` }); console.log('saved captures/char/sight_' + name + '.png'); };
  const crop = async (name, pad = 1.0) => {
    await page.evaluate(() => window.__sx.render()); await page.waitForTimeout(150); const b = await page.evaluate(() => window.__sx.box()); if (!b || b.y1 - b.y0 < 20) { console.log('skipped ' + name + ' (not in view)'); return; } const h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, w = Math.max(h * 0.75, 200) * pad, H = h * 1.35;
    const clip = { x: Math.max(0, Math.round(cx - w / 2)), y: Math.max(0, Math.round(b.y0 - h * 0.12)), width: Math.round(Math.min(w, b.W - Math.max(0, cx - w / 2))), height: Math.round(Math.min(H, b.H - Math.max(0, b.y0 - h * 0.12))) };
    const buf = await page.screenshot({ clip }); await sharp(buf).resize({ width: clip.width * 3, kernel: 'lanczos3' }).png().toFile(`captures/char/sight_${name}.png`); console.log('saved captures/char/sight_' + name + '.png', JSON.stringify(clip));
  };
  const at = (cond, sec = 150) => page.evaluate(([c, m]) => window.__sx.runUntil(new Function('S', 'X', 'return ' + c).bind(null, window.__sx.S, window.__sx), m), [cond, sec]);
  await page.evaluate(async (id) => { await window.__sx.begin(id, false); }, id);
  await at("S.state === 'approach'"); await at("S.state !== 'approach' || X.dist() < 52"); await snap('1_emerging');
  await at("S.state !== 'approach' || X.dist() < 30"); await snap('2_approaching');
  await at("S.state !== 'approach'"); await at('S.watchT > 1.6'); await snap('3_watching');
  await at("S.state === 'flee'"); await at('S.fleeT > 1.4'); await snap('4_running');
  await at("S.fleeT > 3.2 || S.state === 'waiting'"); await snap('5_running_away');
  // (B) close-ups
  await page.evaluate(async (id) => { const X = window.__sx; X.S.cfg.noticeDist = 11; X.S.cfg.lookTime = 1e9; X.track = true; await X.begin(id, false); }, id);
  await at("S.state === 'approach'");
  for (const d of [16, 13, 10]) { await at(`S.state !== 'approach' || X.dist() < ${d}`); await crop(`b1_walking_${d}m`); await at('S.state === "approach" && false', 0.35); await crop(`b1_walking_${d}m_b`); }
  await at("S.state === 'watch'"); await at('S.watchT > 0.9'); await crop('b2_turning'); await at('S.watchT > 2.0'); await crop('b3_staring');
  await at("S.state === 'flee'"); for (const t of [0.5, 1.0, 1.6, 2.4]) { await at(`S.fleeT > ${t}`); await crop(`b4_running_${t}`); }
}
