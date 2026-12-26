/**
 * Rain on the windows and on the wet road (src/world/WindowGlass.ts, materials.ts LAMP_SPEC) in a real browser: the lit house seen from its
 * front walk, a few metres off and close to a pane, in heavy rain and with none; the console is checked for shader errors. Writes PNGs.
 *   node tools/atmosphere/rain-window-shots.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/rain'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
for (const [name, rain] of [['heavy', 'heavy'], ['dry', '0']]) {
  await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&explore=0&env=night&rain=${rain}` }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
    const shots = await page.evaluate(async () => {
      const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt; app.paused = true; play.input.locked = true; play.setPaused(false);
      const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
      const png = () => { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); };
      for (let i = 0; i < 300 && !H.goal; i++) { step(2); await new Promise((r) => setTimeout(r, 20)); } H.hunt.wait = 1e6; const g = H.goal; if (!g) return null; H.finalGoal = () => g;   // (so standing at its front walk does not end the run)
      const hx = g.house.x - g.x, hz = g.house.z - g.z, L = Math.hypot(hx, hz), ux = hx / L, uz = hz / L, p = play.player;
      const out = {};
      for (const [k, back, pitch, turn] of [['house', 9, 0.1, 0], ['pane', 3.6, 0.08, 0.42]]) {
        p.teleport(g.x - ux * (back - 1.5), g.z - uz * (back - 1.5), Math.atan2(-ux, -uz) + turn, pitch); play.body.fresh = true;
        for (let i = 0; i < 60; i++) { step(2); await new Promise((r) => setTimeout(r, 15)); }
        out[k] = png();
      }
      return out;
    });
    check(!!shots, `${name}: the lit house was found`); if (!shots) return;
    for (const [k, u] of Object.entries(shots)) writeFileSync(resolve(out, `window-${name}-${k}.png`), Buffer.from(u.split(',')[1], 'base64'));
    const bad = messages.filter((m) => /error|ERROR/.test(m) && /shader|GLSL|compile/i.test(m)); check(bad.length === 0, `${name}: no shader errors (${bad.slice(0, 2).join(' | ')})`);
  });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
