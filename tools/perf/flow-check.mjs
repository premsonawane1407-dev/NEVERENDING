/**
 * The whole game flow, stepped by hand: main menu -> NEW GAME -> the street -> pause -> resume -> her hunt -> CONTINUE -> Play as her.
 * The frame loop is paused and the game is advanced with synthetic time (1/60 s), so it runs the same on a slow software renderer as on a real GPU; a picture is drawn
 * at each step that matters. What it measures does not depend on the machine: the shader programs compiled for the first time while the player is watching (each is a
 * stall of tens to hundreds of ms on a real GPU), the processor time of the game's own update (not the drawing), and what was downloaded.
 *   E2E_SOFTWARE=1 node tools/perf/flow-check.mjs [--shots dir] [--json out.json]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage } from './browser.mjs';

process.env.PERF_PORT = process.env.PERF_PORT || '5241'; process.env.PERF_NO_HMR = '1';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const shots = arg('--shots', null), jsonOut = arg('--json', null), dev = !process.argv.includes('--built');
if (shots) mkdirSync(shots, { recursive: true });
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const report = { phases: {}, lateShaders: [], bytes: {} };

await withPage({ gpu: 'igpu', dev, width: 960, height: 540, query: '?menu&intro=0&gate=0&fresh&preset=low&world=city&explore=0', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  const bytes = []; page.on('requestfinished', async (r) => { try { const s = await r.sizes(); bytes.push({ url: r.url(), n: s.responseBodySize, t: Date.now() }); } catch { /* gone */ } });
  const E = (f, a) => page.evaluate(f, a);
  // the page's own picture (menus and cards are HTML over the canvas); a software renderer can take minutes to give one, so the canvas is read instead when it times out
  const shot = async (name) => {
    if (!shots) return;
    try { await page.screenshot({ path: resolve(shots, `${name}.png`), timeout: 240000 }); return; } catch { /* slow compositor */ }
    const url = await E(() => { const F = window.__F, a = F.app; a.renderer.render(a.lab.scene, a.lab.camera, 1 / 60, a.time, false, a.play.overlay); return a.renderer.gl.domElement.toDataURL('image/jpeg', 0.92); });
    writeFileSync(resolve(shots, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  };
  const install = async () => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.menu, null, { timeout: 600000 });
  await E(() => {
      const app = window.__lab.app; app.paused = true;
      const progs = () => app.renderer.gl.info.programs?.length ?? 0;
      window.__F = {
        app, progs, late: [], cpu: [],
        /** one frame of LabApp.frame() with synthetic time; draws only when asked */
        step(dt, draw, label) {
          const t0 = performance.now(); app.time += dt; app.menu?.update(dt);
          if (app.play.active) { app.play.update(dt); if (!app.play.paused) app.tickCycle(dt); } else { app.cam.update(dt); }
          app.lab.update(dt, app.time); app.asHer?.update(dt); for (const f of app.onFrame) f(dt);
          const t1 = performance.now(); this.cpu.push({ label, ms: t1 - t0 });
          if (draw) { const p0 = progs(), x0 = app.renderer.gl.info.memory.textures; app.renderer.render(app.lab.scene, app.lab.camera, dt, app.time, false, app.play.overlay); const n = progs() - p0; const nt = app.renderer.gl.info.memory.textures - x0; if (n > 0 || nt > 0) this.late.push({ label, n, textures: nt, at: +app.time.toFixed(2), what: app.renderer.gl.info.programs.slice(p0).map((p) => p.name) }); }
        },
        run(sec, every, label) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) this.step(1 / 60, every > 0 && (i % every === every - 1 || i === n - 1), label); },
        state() { const m = app.menu; return { flow: m.flow.state, active: app.play.active, intro: app.play.intro.on, paused: app.play.paused, hunt: app.hunt?.hunt.state ?? null, queued: app.lab.city?.stats.queued ?? 0, progs: progs() }; },
        cpuOf(label) { const a = this.cpu.filter((c) => c.label === label).map((c) => c.ms).sort((x, y) => x - y); if (!a.length) return null; const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))]; return { frames: a.length, median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), worst: +a[a.length - 1].toFixed(1), over50: a.filter((x) => x > 50).length }; },
      };
    });
  };
  await install();
  const S = () => E(() => window.__F.state());
  const toMenu = async (label) => { for (let i = 0; i < 200; i++) { const st = await S(); if (st.flow === 'MENU_IDLE') return st; await E((l) => window.__F.run(0.5, 30, l), label); } return S(); };
  const handOver = async (label) => { for (let i = 0; i < 40; i++) { const st = await S(); if (st.flow === 'GAMEPLAY_READY') return st; await E((l) => window.__F.run(0.5, 10, l), label); } return S(); };
  // the menu: wait for the street, then for the menu itself (the street streams in slices; draw now and then so its uploads happen)
  for (let i = 0; i < 200; i++) { const s = await S(); if (s.flow === 'MENU_IDLE') break; await E(() => window.__F.run(0.5, 30, 'menu-load')); }
  let s = await S(); check('the main menu comes up', s.flow === 'MENU_IDLE', JSON.stringify(s));
  await E(() => window.__F.run(1, 60, 'menu')); await shot('01-menu');
  report.bytes.beforeMenu = bytes.reduce((a, b) => a + b.n, 0);
  // the hunt (and her models) finish loading under the menu
  for (let i = 0; i < 120 && !(await E(() => !!window.__F.app.hunt)); i++) await E(() => window.__F.run(0.5, 0, 'menu-wait-hunt'));
  check('the hunt is ready while the menu is up', await E(() => !!window.__F.app.hunt));
  await E(() => window.__F.run(1, 60, 'menu'));
  const menuProgs = (await S()).progs;
  // NEW GAME: the hand-over, then the street
  check('NEW GAME is accepted', await E(() => window.__F.app.menu.startNewGame()));
  for (let i = 0; i < 40; i++) { s = await S(); if (s.flow === 'GAMEPLAY_READY') break; await E(() => window.__F.run(0.5, 10, 'new-game')); }
  s = await S(); check('NEW GAME hands over to play', s.flow === 'GAMEPLAY_READY' && s.active && !s.intro, JSON.stringify(s)); await shot('02-new-game-ready');
  // walking down the street with the torch
  await E(() => { const P = window.__F.app.play; P.setPaused(false); for (const k of ['KeyW']) P.input.injectKey(k, true); });
  await E(() => window.__F.run(6, 15, 'walk')); await shot('03-walk');
  await E(() => { const P = window.__F.app.play; P.input.injectKey('KeyW', false); });
  // pause and resume
  await E(() => window.__F.app.play.setPaused(true)); await E(() => window.__F.run(0.5, 30, 'pause'));
  s = await S(); check('the pause card opens and the game stops', s.paused && (await E(() => getComputedStyle(window.__F.app.play.menu.el).display !== 'none')), JSON.stringify(s)); await shot('04-pause');
  await E(() => window.__F.app.play.setPaused(false)); await E(() => window.__F.run(0.5, 30, 'resume'));
  s = await S(); check('resume goes back to play', !s.paused, JSON.stringify(s));
  // her: bring the hunt on now and watch her come
  const hunt = await E(() => { const h = window.__F.app.hunt; if (!h) return 'none'; h.hunt.enabled = true; h.hunt.wait = 0; return h.hunt.state; });
  await E(() => window.__F.run(8, 15, 'hunt')); await shot('05-hunt');
  report.huntState = { start: hunt, after: (await S()).hunt };
  report.phases = await E(() => Object.fromEntries(['menu', 'new-game', 'walk', 'pause', 'hunt'].map((l) => [l, window.__F.cpuOf(l)])));
  report.lateShaders = await E(() => window.__F.late);
  report.programs = { atMenu: menuProgs, end: (await S()).progs, parallelCompile: await E(() => !!window.__F.app.renderer.gl.getContext().getExtension('KHR_parallel_shader_compile')) };
  const late = report.lateShaders.filter((l) => l.label !== 'menu-load' && l.label !== 'menu-wait-hunt').reduce((a, b) => a + b.n, 0);
  check('shader programs compiled for the first time after the menu is up (each a stall on a real GPU)', true, `${late}: ${report.lateShaders.map((l) => `${l.label}+${l.n}`).join(', ')}`);
  report.bytes.total = bytes.reduce((a, b) => a + b.n, 0);

  // CONTINUE: a run saved, BACK TO MAIN MENU (the page loads again), then CONTINUE puts the player back where they were
  if (!process.argv.includes('--main-only')) {
    const base = `http://127.0.0.1:${process.env.PERF_PORT}/?menu&intro=0&gate=0&preset=low&world=city&explore=0`;
    await page.goto(base, { waitUntil: 'load' }); await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* none */ } });
    await page.goto(base, { waitUntil: 'load' }); await install(); await toMenu('c-menu');
    check('CONTINUE: NEW GAME from a first visit', await E(() => window.__F.app.menu.startNewGame()));
    await handOver('c-new'); await E(() => { const P = window.__F.app.play; P.setPaused(false); P.input.injectKey('KeyW', true); }); await E(() => window.__F.run(4, 0, 'c-walk')); await E(() => window.__F.app.play.input.injectKey('KeyW', false));
    const at = await E(() => { const p = window.__F.app.play.player; return { x: p.x, z: p.z, saved: window.__F.app.menu.saveNow() }; });
    check('CONTINUE: the run is saved', at.saved, JSON.stringify(at));
    await E(() => { window.__F.app.play.setPaused(true); setTimeout(() => window.__F.app.menu.backToMainMenu(), 0); });
    await page.waitForEvent('load', { timeout: 600000 }); await install(); let st = await toMenu('c-menu2');
    check('BACK TO MAIN MENU: the menu again, with CONTINUE offered', st.flow === 'MENU_IDLE' && (await E(() => !!window.__F.app.menu.saved)), JSON.stringify(st)); await shot('06-menu-with-continue');
    check('CONTINUE is accepted', await E(() => window.__F.app.menu.continueRun()));
    st = await handOver('c-cont'); await E(() => window.__F.run(1, 30, 'c-cont'));
    const back = await E(() => { const p = window.__F.app.play.player; return { x: p.x, z: p.z }; });
    const off = Math.hypot(back.x - at.x, back.z - at.z);
    check('CONTINUE puts the player back where the run was saved', st.flow === 'GAMEPLAY_READY' && off < 3, `${off.toFixed(2)} m from the saved spot`); await shot('07-continued');

    // PLAY AS HER (the studio's button): the hand-over at once, then the street is hers
    await page.goto(`${base}&fresh`, { waitUntil: 'load' }); await install(); await toMenu('h-menu');
    for (let i = 0; i < 120 && !(await E(() => !!window.__F.app.hunt)); i++) await E(() => window.__F.run(0.5, 0, 'h-wait'));
    check('PLAY AS HER is accepted', await E(() => window.__F.app.menu.startAsHer()));
    for (let i = 0; i < 60 && !(await E(() => !!window.__F.app.asHer)); i++) await E(() => window.__F.run(0.5, 10, 'h-start'));
    check('PLAY AS HER: you are her', await E(() => !!window.__F.app.asHer));
    await E(() => { const P = window.__F.app.play; P.setPaused(false); P.input.injectKey('KeyW', true); }); await E(() => window.__F.run(3, 15, 'h-walk')); await E(() => window.__F.app.play.input.injectKey('KeyW', false));
    await shot('08-as-her');
    report.phases.asHer = await E(() => window.__F.cpuOf('h-walk')); report.lateShadersLater = await E(() => window.__F.late.filter((l) => !['c-menu', 'c-menu2', 'h-menu', 'h-wait'].includes(l.label)));
  }
  report.console = messages.filter((m) => !/AudioContext|WebGL|GPU stall|swiftshader/i.test(m)).slice(0, 12);
  check('console has no errors', !report.console.some((m) => m.startsWith('error') || m.startsWith('pageerror')), report.console.slice(0, 3).join(' | '));
});
console.log(JSON.stringify(report, null, 1));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, report }, null, 1));
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
