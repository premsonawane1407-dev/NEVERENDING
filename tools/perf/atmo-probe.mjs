/** Component isolation: which part of the atmosphere changes the global picture?  node tools/perf/atmo-probe.mjs [--bodycam] */
import { root, withPage } from './browser.mjs';
const POSES = [{ n: 'far fog', x: -0.8, z: -52, yaw: 0, pitch: 0, flash: true }, { n: 'street', x: 3.2, z: 16, yaw: 0, pitch: 0.02, flash: false }, { n: 'abandoned', x: 0.5, z: -190, yaw: 0, pitch: 0, flash: true }];
const VARIANTS = {
  'off': `lab.atmosphere.setQuality('off'); lab.flashlight.setVolumetric(false);`,
  'high': ``,
  'no street lamps': `for (const l of lab.atmosphere.lights) if (l.tag==='street') l.enabled = false;`,
  'no porch': `for (const l of lab.atmosphere.lights) if (l.tag==='porch') l.enabled = false;`,
  'no lamps': `for (const l of lab.atmosphere.lights) l.enabled = false;`,
  'no sun': `lab.atmosphere.preset.shaft = 0;`,
  'no flash': `lab.atmosphere.flash.scatter = 0;`,
  'no lamps/sun/flash': `for (const l of lab.atmosphere.lights) l.enabled = false; lab.atmosphere.preset.shaft = 0; lab.atmosphere.flash.scatter = 0;`,
  'density field only': `for (const l of lab.atmosphere.lights) l.enabled = false; lab.atmosphere.preset.shaft = 0; lab.atmosphere.flash.scatter = 0; app.renderer.volDebug.gain = 0;`,
};
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  if (process.argv.includes('--bodycam')) await page.evaluate(() => window.__lab.setState({ cam: 'bodycam' }));
  for (const p of POSES) {
    console.log(`\n${p.n}`);
    for (const [name, js] of Object.entries(VARIANTS)) {
      const st = await page.evaluate(({ p, js }) => {
        const L = window.__lab, app = L.app, lab = app.lab, play = app.play; app.paused = true; app.setFog('medium');
        lab.applyEnvironment('dusk'); lab.atmosphere.setQuality('high'); lab.flashlight.setVolumetric(true); lab.atmosphere.clearEvents(); lab.flashlight.setOn(p.flash);
        for (const l of lab.atmosphere.lights) l.enabled = true; lab.atmosphere.flash.scatter = 1.1;
        app.renderer.volDebug.gain = 1; app.renderer.volDebug.only = false;
        play.enter(); play.setPaused(false); play.player.teleport(p.x, p.z, p.yaw, p.pitch); play.motion.reset(); play.loop.reset();
        new Function('L', 'lab', 'app', js)(L, lab, app);
        for (let i = 0; i < 50; i++) { play.update(1 / 60); lab.update(1 / 60, 12 + i / 60); }
        return L.stats();
      }, { p, js });
      console.log('  ' + name.padEnd(22), `mean ${st.meanLuma.toFixed(3)} p5 ${st.p5.toFixed(3)} p95 ${st.p95.toFixed(3)} crush ${st.crushedPct.toFixed(1)}% sat ${st.meanSat.toFixed(3)}`);
    }
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 5).join('\n  ') : '\nconsole: clean');
});
