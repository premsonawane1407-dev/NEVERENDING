import GUI from 'three/addons/libs/lil-gui.module.min.js';
import type { LabApp } from './LabApp';
import { POSES } from '../world/Lab';
import type { FogPresetName } from '../world/materials';

/** Camera Lab control panel (dev tool; the shipped game UI is separate vanilla TS in a later phase). */
export function buildUI(app: LabApp): GUI {
  const gui = new GUI({ title: 'Camera Lab', width: 300 });
  const s = app.settings;
  const refresh = (): void => app.applyAll();
  const custom = (): void => { app.touchCustom(); refresh(); };

  gui.add({ play: () => { gui.hide(); app.play.enter(); } }, 'play').name('▶ PLAY (walk the street)');
  app.play.onExit = () => gui.show();
  const view = gui.addFolder('View');
  const v = { mode: app.mode, pose: 0, walk: true, flashlight: true };
  view.add(v, 'mode', { 'Lab (post chain)': 'lab', 'Raw (no post)': 'raw' }).name('Render mode').onChange((m: 'lab' | 'raw') => { app.mode = m; refresh(); });
  view.add(v, 'pose', Object.fromEntries(POSES.map((p, i) => [p.name, i]))).name('Camera pose').onChange((i: number) => app.setPose(Number(i)));
  view.add(v, 'walk').name('Walk (off = fly)').onChange((w: boolean) => { app.cam.mode = w ? 'walk' : 'fly'; });
  view.add(v, 'flashlight').name('Flashlight (F)').onChange((o: boolean) => app.lab.flashlight.setOn(o));
  view.add({ path: false }, 'path').name('Auto-walk path').onChange((o: boolean) => { app.path.on = o; });

  const cam = gui.addFolder('Camera (Q4)');
  cam.add(s.camera, 'preset', { Documentary: 'documentary', Bodycam: 'bodycam' }).onChange(refresh);
  cam.add(s.camera, 'intensity', 0, 100, 1).name('Effect intensity %').onChange(refresh);
  cam.add(s.camera, 'circularMask').name('Circular mask (Bodycam)').onChange(refresh);
  cam.add(s.camera, 'letterbox').name('Letterbox (Bodycam)').onChange(refresh);
  cam.add(s.camera, 'timestampOverlay').name('Timestamp / REC overlay').onChange(refresh);
  const fx = gui.addFolder('Lens effects (per-effect)');
  for (const k of Object.keys(app.fx) as Array<keyof typeof app.fx>) fx.add(app.fx, k).onChange(refresh);
  const gr = gui.addFolder('Exposure & grade');
  gr.add(app.grade, 'exposureBias', -2, 2, 0.05).name('Exposure bias (EV)').onChange(refresh);
  gr.add(app.grade, 'keyValue', 0.04, 0.4, 0.005).name('Exposure key').onChange(refresh);
  gr.add(app.grade, 'saturation', 0.4, 1.3, 0.01).onChange(refresh);
  gr.add(app.grade, 'contrast', 0.8, 1.4, 0.01).onChange(refresh);

  const env = gui.addFolder('Atmosphere');
  const e = { fog: app.lab.fogPreset as FogPresetName, creature: false, creatureDist: 40 };
  env.add(e, 'fog', ['light', 'medium', 'heavy']).name('Fog density').onChange((f: FogPresetName) => app.setFog(f));
  const placeCreature = (): void => { app.lab.standIn.group.visible = e.creature; { const cx = 0.6, cz = app.lab.camera.position.z - e.creatureDist; app.lab.standIn.place(cx, cz, app.lab.groundY(cx, cz)); } };
  env.add(e, 'creature').name('Stand-in creature').onChange(placeCreature);
  env.add(e, 'creatureDist', 15, 140, 1).name('Creature distance (m)').onChange(placeCreature);

  const gfx = gui.addFolder('Graphics (Q3)');
  gfx.add(s.graphics, 'preset', ['low', 'medium', 'high', 'custom']).listen().onChange((p: string) => { if (p !== 'custom') { app.setGraphicsPreset(p as 'low' | 'medium' | 'high'); gfx.controllersRecursive().forEach((c) => c.updateDisplay()); } });
  gfx.add(s.graphics, 'renderScale', 0.5, 1, 0.05).name('Render resolution').onChange(custom);
  gfx.add(s.graphics, 'shadowQuality', ['off', 'low', 'medium', 'high']).name('Shadows').onChange(custom);
  gfx.add(s.graphics, 'textureQuality', ['low', 'high']).name('Textures').onChange(custom);
  gfx.add(s.graphics, 'postProcessIntensity', 0, 100, 1).name('Post-processing %').onChange(custom);
  gfx.add(s.graphics, 'fogQuality', ['low', 'medium', 'high']).name('Fog quality').onChange(custom);
  gfx.add(s.graphics, 'atmosphere', ['off', 'low', 'medium', 'high']).name('Volumetric light').onChange(custom);
  gfx.add(s.graphics, 'creatureLodDistance', 0.5, 2, 0.05).name('Creature LOD dist ×').onChange(custom);
  gfx.add(s.graphics, 'antialiasing', ['off', 'msaa4']).name('Anti-aliasing').onChange(custom);
  gui.add(s.accessibility, 'reducedFlashing').name('Reduced flashing').onChange(refresh);
  gui.close(); gui.open();
  return gui;
}
