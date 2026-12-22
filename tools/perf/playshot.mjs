/**
 * First-person still: node tools/perf/playshot.mjs <out.png> [--x 4.4 --z 16 --yaw 0 --pitch 0] [--keys W,Shift --secs 3] [--flash on|off] [--fog medium] [--w 1920 --h 1080]
 * --bodycam   use the Bodycam preset instead of Documentary
 * --flat      flat ground (A/B against the terrain)
 * --world city [--seed 7001] [--at x,z,yaw]   the streamed city (default position = its spawn street, or --at world metres + yaw radians)
 * --env dusk|day|night   environment preset;  --vol off|low|medium|high   volumetric light quality
 * --js "code"  run JavaScript (it may await) in the page before the shot (e.g. lab.atmosphere.pushEvent(...)); `L` = window.__lab, `lab` = app.lab
 * --vmcam x,y,z   inspect the hand/torch from another viewpoint (camera space metres; the overlay camera looks at the rig)
 * --grip main|support:key=value,...   override grip parameters (psi,phi,z,depth) before shooting
 * Enters play mode (unpaused), optionally walks for --secs holding --keys with synthetic frames, then renders one deterministic frame.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from './browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0] ?? 'perf-results/play.png'); mkdirSync(dirname(out), { recursive: true });
const city = opt('--world', null) === 'city', at = opt('--at', null);
const o = { city, at: at ? at.split(',').map(Number) : null, x: +opt('--x', 4.4), z: +opt('--z', 16), yaw: +opt('--yaw', 0), pitch: +opt('--pitch', 0.02), keys: (opt('--keys', '') || '').split(',').filter(Boolean), secs: +opt('--secs', 0), flash: opt('--flash', 'on'), fog: opt('--fog', 'medium'), mouse: opt('--mouse', null), vmcam: opt('--vmcam', null), grip: opt('--grip', null), js: opt('--js', null) };
await withPage({ gpu: opt('--gpu', 'dgpu'), width: +opt('--w', 1920), height: +opt('--h', 1080), query: '?nogui&nohud&fresh' + (a.includes('--flat') ? '&flat' : '') + (city ? '&world=city' + (opt('--seed', null) ? '&seed=' + opt('--seed') : '') : '') + (opt('--env', null) ? '&env=' + opt('--env') : '') + (opt('--vol', null) ? '&vol=' + opt('--vol') : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  if (a.includes('--bodycam')) await page.evaluate(() => window.__lab.setState({ cam: 'bodycam' }));
  const stats = await page.evaluate(async (o) => {
    const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.setFog(o.fog); app.lab.flashlight.setOn(o.flash === 'on');
    if (o.js) await new (Object.getPrototypeOf(async function () {}).constructor)('L', 'lab', 'app', o.js)(L, app.lab, app);   // (the code may await, e.g. loading a character)
    if (o.city) { const sp = app.lab.spawn; const at = o.at ?? [sp.x, sp.z, sp.yaw]; o.x = at[0]; o.z = at[1]; o.yaw = at[2]; app.lab.city.preload(o.x, o.z); }
    play.enter(); play.setPaused(false); play.player.teleport(o.x, o.z, o.yaw, o.pitch); play.motion.reset(); play.loop.reset();
    const map = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD', Shift: 'ShiftLeft' };
    for (const k of Object.values(map)) play.input.injectKey(k, false); for (const k of o.keys) play.input.injectKey(map[k], true);
    if (o.mouse) { const [dx, dy] = o.mouse.split(',').map(Number); play.input.injectMouse(dx, dy); }
    for (let i = 0; i < Math.round(o.secs * 60); i++) play.update(1 / 60);
    if (!o.secs) play.update(1 / 60);
    if (o.vmcam) { const v = play.view; const [x, y, z] = o.vmcam.split(',').map(Number); v.camera.position.set(x, y, z); v.camera.lookAt(v.rig.position.x, v.rig.position.y, v.rig.position.z); v.camera.updateMatrixWorld(true); }
    return L.stats();
  }, o);
  await page.waitForTimeout(500); const clip = opt('--clip', null); await page.screenshot({ path: out, ...(clip ? { clip: (([x, y, w, h]) => ({ x, y, width: w, height: h }))(clip.split(',').map(Number)) } : {}) });
  console.log('saved', out); console.log(`stats: luma ${stats.meanLuma.toFixed(3)} sat ${stats.meanSat.toFixed(3)}`); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
