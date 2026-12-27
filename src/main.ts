/**
 * THE NEVERENDING — Camera Lab entry (Phase 1). Boots the Lab street, control panel, and the `window.__lab` API that
 * the Playwright harness uses for deterministic stills, luma statistics and performance capture.
 */
import { LabApp } from './lab/LabApp';
import { menuFlags } from './menu/entry';
import { takeBackToMenu } from './core/SaveGame';
import { POSES } from './world/Lab';

declare global { interface Window { __lab?: unknown } }

const canvas = document.getElementById('view') as HTMLCanvasElement;
const info = document.getElementById('info');
const app = new LabApp();
const q = new URLSearchParams(location.search);
// ?menu: the cinematic opening and the main menu. The black "loading" gate goes up before the (long) load; the director is built once the street exists.
const flags = menuFlags(location.search);
// BACK TO MAIN MENU loads the page again: then the menu opens without the opening (it has been seen; the click to begin is still needed for sound)
if (flags.menu) { let ss: Storage | null = null; try { ss = window.sessionStorage; } catch { /* no session storage */ } if (takeBackToMenu(ss)) flags.intro = false; }
const menuUiP = flags.menu ? import('./menu/MenuUI').then((m) => new m.MenuUI()) : null;

app.init(canvas).then(async () => {
  if (info) info.style.display = 'none';
  // the developer panel (lil-gui) is only for the Lab's own addresses, so players never download it: its own chunk, loaded when asked for
  if (!q.has('nogui') && !q.has('play') && !flags.menu) void import('./lab/LabUI').then((m) => m.buildUI(app));
  if ((q.has('hud') === false && q.has('nohud')) || (flags.menu && !q.has('hud'))) { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; }
  if (menuUiP) { const [ui, { MenuDirector }] = await Promise.all([menuUiP, import('./menu/MenuDirector')]); app.menu = new MenuDirector(app, ui, flags); }
  if (q.has('twohands')) app.play.view.setTwoHands(true);
  if (q.has('play')) { app.play.enter(); const h = document.getElementById('hud'); if (h) h.style.display = 'none'; }
  window.__lab = {
    app, poses: POSES.map((p) => p.name), menu: app.menu,
    ready: true,
    gpu: (() => { const g = app.renderer.gl.getContext(); const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? String(g.getParameter(d.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })(),
    info: () => ({ buildMs: app.buildMs, ...app.lab.stats, render: { calls: app.renderer.gl.info.render.calls, triangles: app.renderer.gl.info.render.triangles }, memory: app.renderer.gl.info.memory, gpuTimer: app.renderer.perf.gpuTimerAvailable }),
    still: (t?: number) => app.still(t), resume: () => app.resume(), stats: () => app.stats(),
    setPose: (i: number) => app.setPose(i), setFog: (f: 'light' | 'medium' | 'heavy') => app.setFog(f),
    /** One-call deterministic state for captures. Awaits texture reloads; returns luma stats of the resulting still. */
    setState: async (s: { mode?: 'lab' | 'raw'; cam?: 'documentary' | 'bodycam'; intensity?: number; mask?: boolean; letterbox?: boolean; timestamp?: boolean; fog?: 'light' | 'medium' | 'heavy'; pose?: number; preset?: 'low' | 'medium' | 'high'; creature?: number | null; flashlight?: boolean; fx?: Partial<typeof app.fx>; t?: number }) => {
      if (s.preset) { app.setGraphicsPreset(s.preset); await app.lab.setTextureQuality(app.settings.graphics.textureQuality); }
      app.mode = s.mode ?? 'lab'; app.settings.camera.preset = s.cam ?? 'documentary'; app.settings.camera.intensity = s.intensity ?? 60;
      app.settings.camera.circularMask = !!s.mask; app.settings.camera.letterbox = !!s.letterbox; app.settings.camera.timestampOverlay = !!s.timestamp;
      Object.assign(app.fx, { distortion: true, chromaticAberration: true, vignette: true, grain: true, dust: true, autoExposure: true }, s.fx ?? {});
      app.setFog(s.fog ?? 'medium'); app.setPose(s.pose ?? 0); app.lab.flashlight.setOn(s.flashlight ?? true);
      const c = s.creature; app.lab.standIn.group.visible = c != null; if (c != null) { const cz = app.lab.camera.position.z - c; app.lab.standIn.place(0.6, cz, app.lab.groundY(0.6, cz)); }
      app.applyAll(); app.lab.frozenTime = s.t ?? 12; const st = app.stats(); return st;
    },
    perfReset: () => app.renderer.perf.reset(), perf: () => app.renderer.perf.snapshot(),
  };
}).catch((e) => { if (info) info.textContent = 'Lab failed to start: ' + String(e?.message ?? e); console.error(e); });
