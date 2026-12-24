/**
 * End-to-end check of the Stage 1 site encounters (wall peek, hiding behind a tree, a dark doorway) in the real streamed city, headless Edge on the dedicated GPU.
 *   node tools/characters/site-e2e.mjs [--model calm|hunter|chainsaw|crying] [--spots 6] [--kinds peek,hide,doorway] [--shots]
 * For each of several streets and each kind: the player stands on the right-hand sidewalk looking along the street, the encounter is triggered, then (once she is placed) the player
 * turns to her and walks up. Checks: she is placed out of the player's view (never pops in), no frame moves her more than a running stride, her feet follow the ground, she is removed only
 * when nothing can see her, the encounter completes, console clean. Coverage: which kinds found a site on how many streets.
 * --shots saves captures/char/site_<kind>_<n>.png (placed, then when she notices him).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d), model = opt('--model', 'calm'), SPOTS = +opt('--spots', 6), KINDS = opt('--kinds', 'peek,hide,doorway').split(','), shots = a.includes('--shots');
const ENV = opt('--env', ''), query = `?sighting${model === 'calm' ? '' : '=' + model}&nogui&nohud&fresh&world=city&only=peek,hide,doorway${ENV ? '&env=' + ENV : ''}`;
let failed = 0; const check = (ok, name, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); if (!ok) failed++; };
if (shots) mkdirSync('captures/char', { recursive: true });
const TAG = ENV ? `_${ENV}` : '';

await withPage({ gpu: 'dgpu', width: 1600, height: 900, query }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.sighting, null, { timeout: 180000 });
  await page.evaluate(() => {
    const L = window.__lab, app = L.app, lab = app.lab, play = app.play, S = app.sighting, T = S.site; app.paused = true; app.setFog('medium'); lab.flashlight.setOn(true); S.enabled = false;
    const col = lab.collision, world = lab.city.world, TALL = new Set(['house', 'garage', 'wall', 'tree']), stage = app.stage, X = (window.__sx = { T });
    const eye = () => { const c = lab.camera; return { x: c.position.x, z: c.position.z }; };
    const inView = (x, y, z) => { const c = lab.camera, p = c.position.clone().set(x, y + 1, z).project(c); return p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; };
    X.exposed = (x, z) => { const e = eye(), d = Math.hypot(x - e.x, z - e.z); return d <= 58 && !(d >= 1 && col.raycast(e.x, e.z, (x - e.x) / d, (z - e.z) / d, d, TALL) < d - 0.5); };
    // any of five points across her width (and two heights) in view with a clear line
    X.seen = (x, z) => { const e = eye(), dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d; for (let i = -2; i <= 2; i++) for (const h of [0.4, 1.5]) { const sx = x + px * i * 0.125, sz = z + pz * i * 0.125, dd = Math.hypot(sx - e.x, sz - e.z); if (dd > 58 || !inView(sx, lab.groundY(sx, sz) + h - 1, sz)) continue; if (!(dd >= 1 && col.raycast(e.x, e.z, (sx - e.x) / dd, (sz - e.z) / dd, dd, TALL) < dd - 0.5)) return true; } return false; };
    X.gone = []; const hide0 = stage.hide.bind(stage); stage.hide = () => { X.gone.push({ exposed: X.exposed(T.x, T.z), seen: X.seen(T.x, T.z), from: T.state }); hide0(); };
    X.step = (dt) => { play.update(dt); app.time += dt; lab.update(dt, app.time); for (const f of app.onFrame) f(dt); };
    X.spots = () => { const es = world.ensure(-500, -500, 500, 500).filter((e) => { const c = world.ctx(e); return c.eg.sB - c.eg.sA > 140 && c.eg.maxGrade < 0.06 && c.lots.length >= 6; }); es.sort((p, q) => Math.hypot(p.x0 + p.x1, p.z0 + p.z1) - Math.hypot(q.x0 + q.x1, q.z0 + q.z1)); return es.map((e) => e.id); };
    X.begin = async (id) => {
      const { frameToWorld, frameYaw } = await import('/src/city/EdgeField.ts'); const e = world.index.edges.get(id), eg = world.ctx(e).eg, s = eg.sA + 22, P = { x: 0, z: 0, tx: 0, tz: 0 }; frameToWorld(e, s, 4.4, P);
      play.enter(); play.setPaused(false); play.player.teleport(P.x, P.z, frameYaw(e, s), 0.02); play.motion.reset(); play.loop.reset(); stage.hide(); X.gone.length = 0;
      T.state = 'waiting'; T.enabled = false; T.count = 0; T.log.length = 0; T.waitT = 0; T.travel = 0; T.needTravel = 0; T.needTime = 0; T.force = false; T.v = 0; T.way = [];
      for (let k = 0; k < 600; k++) X.step(1 / 60); X.gone.length = 0;                                              // let the streets around load
      play.input.injectKey('KeyW', false);
    };
    // a close-up of her screen position (she is a few dozen pixels tall at 30 m), enlarged 3x
    X.crop = (cv) => { const c = lab.camera, W = cv.width, H = cv.height, g = lab.groundY(T.x, T.z), pr = (y) => { const v = c.position.clone().set(T.x, y, T.z).project(c); return [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H]; }, a = pr(g), b = pr(g + 1.75), h = Math.max(120, Math.abs(a[1] - b[1]) * 2.2), w = h * 4 / 3, cx = a[0], cy = (a[1] + b[1]) / 2, x0 = Math.max(0, Math.min(W - w, cx - w / 2)), y0 = Math.max(0, Math.min(H - h, cy - h / 2)), o = document.createElement('canvas'); o.width = 960; o.height = 720; const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cv, x0, y0, w, h, 0, 0, 960, 720); return o.toDataURL('image/jpeg', 0.9); };
    X.render = () => app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.view);
  });
  const ids = await page.evaluate(() => window.__sx.spots()); console.log(`streets found: ${ids.length}; using ${Math.min(SPOTS, ids.length)}`);
  check(ids.length >= 3, 'enough long streets near the origin to test on', String(ids.length));
  if (a.includes('--director')) {                                                                                  // both systems on, the player walks a street for six minutes of game time
    const r = await page.evaluate(async ({ id, minutes }) => {
      const X = window.__sx, T = X.T, S = window.__lab.app.sighting, play = window.__lab.app.play, lab = window.__lab.app.lab; await X.begin(id);
      const { frameToWorld, frameYaw } = await import('/src/city/EdgeField.ts'), world = lab.city.world, e = world.index.edges.get(id), eg = world.ctx(e).eg, PP = { x: 0, z: 0, tx: 0, tz: 0 }; let ss = eg.sA + 22;
      S.enabled = true; T.enabled = true; S.state = 'waiting'; S.count = 0; S.waitT = 0; S.travel = 0; S.needTravel = 8; S.needTime = 5; S.log.length = 0; T.count = 0; T.log.length = 0;
      const ev = [], out = { overlap: 0, steps: 0 }; let ps = 'waiting', pt = 'waiting'; play.input.injectKey('KeyW', false);
      for (let t = 0; t < minutes * 60; t += 1 / 60) {
        // the player strolls the right-hand sidewalk at walking pace (a stuck test player would starve the travel counter), looping back at the end of the street
        ss += 1.6 / 60; if (ss > eg.sB - 25) ss = eg.sA + 22; frameToWorld(e, ss, 4.4, PP); play.player.teleport(PP.x, PP.z, frameYaw(e, ss) + Math.sin(t * 0.3) * 0.6, 0.02);
        // the player strolls and glances about: turn his head slowly side to side so that sites are seen/unseen
        X.step(1 / 60); out.steps++;
        if (S.state !== 'waiting' && T.state !== 'waiting') out.overlap++;
        if (out.steps % 1200 === 0) ev.push(`[${(t | 0)}s p=(${play.player.x | 0},${play.player.z | 0}) S.travel=${S.travel | 0}/${S.needTravel | 0} S.waitT=${S.waitT | 0}/${S.needTime | 0} T.travel=${T.travel | 0}/${T.needTravel | 0} T.waitT=${T.waitT | 0}/${T.needTime | 0}]`);
        if (S.state !== ps) { ev.push(`${t.toFixed(0)}s walk:${ps}>${S.state}`); ps = S.state; } if (T.state !== pt) { ev.push(`${t.toFixed(0)}s ${T.kind}:${pt}>${T.state}`); pt = T.state; }
      }
      play.input.injectKey('KeyW', false); out.walk = S.count; out.site = T.count; out.ev = ev; out.kinds = T.log.map((l) => l.note.split(',')[0]).filter((n) => /house|tree|corner|front/.test(n)); return out;
    }, { id: ids[0], minutes: +opt('--minutes', 6) });
    console.log('  events:', r.ev.join('  '));
    check(r.overlap === 0, 'the two encounter systems never run at the same time', String(r.overlap) + ' frames');
    check(r.walk + r.site >= 3, 'several encounters happen in six minutes (not one, not a flood)', 'walk ' + r.walk + ', site ' + r.site);
    check(r.walk >= 1 && r.site >= 1, 'both kinds take part', 'walk ' + r.walk + ', site ' + r.site);
    check(messages.length === 0, 'console is clean', messages.slice(0, 3).join(' | '));
    return;
  }
  const rows = [];
  for (let i = 0; i < Math.min(SPOTS, ids.length); i++) for (const kind of KINDS) {
    const r = await page.evaluate(async ({ id, kind, SHOTS }) => {
      const X = window.__sx, T = X.T, lab = window.__lab.app.lab, play = window.__lab.app.play;
      await X.begin(id); T.enabled = true; T.trigger(kind); const out = { shots: [], id, kind, placed: false, placedSeen: null, dist: 0, note: '', maxStep: 0, groundErr: 0, done: false, gone: null, secs: 0, noticed: false };
      let t = 0, last = null;
      for (; t < 25 && T.state === 'waiting'; t += 1 / 60) X.step(1 / 60);
      if (T.state === 'waiting') { T.force = false; return out; }                                                    // no site of this kind on this street (or only in view)
      out.placed = true; out.note = T.log[0].note; out.placedSeen = X.seen(T.x, T.z); out.dist = Math.hypot(T.x - lab.camera.position.x, T.z - lab.camera.position.z);
      for (t = 0; t < 150 && !(T.count > 0); t += 1 / 60) {
        const d = Math.hypot(T.x - play.player.x, T.z - play.player.z); if (t > 1.5 && d > 5) { play.player.yaw = Math.atan2(-(T.x - play.player.x), -(T.z - play.player.z)); play.input.injectKey('KeyW', true); } else play.input.injectKey('KeyW', false);
        X.step(1 / 60); if (!out.nd && T.log.some((l) => l.note.startsWith('noticed'))) out.nd = { d: +Math.hypot(T.x - play.player.x, T.z - play.player.z).toFixed(1), at: +t.toFixed(1), seen: X.seen(T.x, T.z), note: T.log.find((l) => l.note.startsWith('noticed')).note, player: [play.player.x | 0, play.player.z | 0], her: [T.x | 0, T.z | 0] }; if (SHOTS && T.state !== 'waiting') { const cv = document.querySelector('canvas'), nt = T.log.some((l) => l.note.startsWith('noticed')), F = (out.fl ??= {}), snap = (k) => { F[k] = 1; X.render(); out.shots.push(cv.toDataURL('image/jpeg', 0.88)); out.shots.push(X.crop(cv)); }; if (!F.a && (nt || (X.seen(T.x, T.z) && d < 22))) snap('a'); else if (F.a && !F.b && nt) snap('b'); else if (F.b && !F.c && T.state === 'retreat' && T.retreatT > 0.8) snap('c'); }
        if (T.state !== 'waiting') { if (last) out.maxStep = Math.max(out.maxStep, Math.hypot(T.x - last.x, T.z - last.z)); last = { x: T.x, z: T.z }; out.groundErr = Math.max(out.groundErr, Math.abs(window.__lab.app.stage.anchor.position.y - lab.groundY(T.x, T.z))); }
      }
      play.input.injectKey('KeyW', false); out.done = T.count > 0; out.secs = +t.toFixed(1); out.gone = X.gone.at(-1) ?? null; out.noticed = T.log.some((l) => l.note.startsWith('noticed')); const NP = new Set(['house', 'garage', 'wall', 'tree', 'car', 'pole', 'bush', 'fence', 'prop', 'mailbox', 'edge']); const near = lab.collision.query(T.x, T.z, 3).map((c) => c.kind === 'circle' ? `${c.tag}:c(${(c.x - T.x).toFixed(1)},${(c.z - T.z).toFixed(1)} r${c.r})` : `${c.tag}:b(${(c.cx - T.x).toFixed(1)},${(c.cz - T.z).toFixed(1)} h${c.hx}x${c.hz} rot${(Math.atan2(c.sin, c.cos)).toFixed(2)})`);
      const rays = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; rays.push(lab.collision.raycast(T.x, T.z, Math.sin(a), Math.cos(a), 5, NP).toFixed(1)); }
      out.dbg = { nd: out.nd, near, rays: rays.join(' '), state: T.state, way: T.way.length, wi: T.wi, v: +T.v.toFixed(2), exposed: X.exposed(T.x, T.z), d: +Math.hypot(T.x - play.player.x, T.z - play.player.z).toFixed(1), at: [T.x | 0, T.z | 0], retreatT: +T.retreatT.toFixed(1) }; out.log = T.log.map((l) => `${l.state}@${l.t}`).join(' > ');
      return out;
    }, { id: ids[i], kind, SHOTS: shots });
    if (shots) r.shots.forEach((u, k) => writeFileSync(`captures/char/site${TAG}_${r.kind}_${i}_${k >> 1}${k & 1 ? 'c' : ''}.jpg`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
    rows.push(r); console.log(`  [${r.id}] ${r.kind}: ${r.placed ? `${r.note}, ${r.dist.toFixed(0)} m, ${r.done ? 'done in ' + r.secs + ' s ' + JSON.stringify(r.dbg?.nd) : 'NOT done ' + JSON.stringify(r.dbg)}, noticed=${r.noticed}` : 'no site'}`);
  }
  const placed = rows.filter((r) => r.placed);
  for (const k of KINDS) check(rows.some((r) => r.kind === k && r.placed), `a ${k} site was found on at least one street`, `${rows.filter((r) => r.kind === k && r.placed).length}/${rows.filter((r) => r.kind === k).length}`);
  check(placed.every((r) => r.placedSeen === false), 'she is placed out of the player\'s view (never pops in)', `${placed.filter((r) => r.placedSeen !== false).length} seen`);
  check(placed.every((r) => r.maxStep < 0.075), 'no teleport: the largest move in one frame stays below a running stride (3.8 m/s = 6.3 cm a frame)', `max ${Math.max(0, ...placed.map((r) => r.maxStep)).toFixed(3)} m`);
  check(placed.every((r) => r.groundErr < 0.35), 'her feet follow the ground within 35 cm', `max ${Math.max(0, ...placed.map((r) => r.groundErr)).toFixed(2)} m`);
  check(placed.every((r) => r.done), 'every encounter completes', `${placed.filter((r) => !r.done).length} did not`);
  check(placed.every((r) => r.gone && !r.gone.seen), 'she is removed only when nothing can see her (no part of her in view)', placed.filter((r) => r.gone && r.gone.seen).map((r) => r.kind + '@' + r.id).join(', '));
  check(placed.filter((r) => r.noticed).length >= placed.length * 0.7, 'most of them notice the player who walks up to them', `${placed.filter((r) => r.noticed).length}/${placed.length}`);
  check(messages.length === 0, 'console is clean', messages.slice(0, 3).join(' | '));
});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed'); process.exit(failed ? 1 : 0);
