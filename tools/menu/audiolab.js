/**
 * Sound lab: hear every sound of the menu and the opening, adjust the levels, and measure them. No game is started, so it opens instantly.
 *   npm run dev   then open   http://localhost:5173/tools/menu/audiolab.html
 * Also drives the automatic measurements (tools/menu/audio-measure.mjs) through window.audioLab.
 */
import { AudioEngine } from '/src/audio/AudioEngine.ts';
import { Ambience, LampVoices } from '/src/audio/Ambience.ts';
import { analyze, encodeWav16 } from '/src/audio/analyze.ts';
import { renderBed, renderSound } from '/src/audio/offline.ts';
import { noiseBuffer, SOUND_NAMES, SOUNDS } from '/src/audio/synth.ts';
import { UiSounds } from '/src/audio/UiSounds.ts';
import { defaultSettings } from '/src/core/Settings.ts';
import { buildIntroScript } from '/src/menu/IntroScript.ts';
import { makePlan } from '/src/menu/IntroShots.ts';
import { labLampPositions, renderIntro } from '/src/menu/introOffline.ts';
import { scheduleScript } from '/src/menu/scheduleScript.ts';

// ---------------------------------------------------------------- the API the measuring tool uses
const b64 = (u8) => { let s = ''; const k = 0x8000; for (let i = 0; i < u8.length; i += k) s += String.fromCharCode.apply(null, u8.subarray(i, i + k)); return btoa(s); };
const pack = (r) => ({ stats: analyze(r.channels, r.sampleRate), wav: b64(encodeWav16(r.channels, r.sampleRate)) });
/** How big is the jump where a noise loop wraps round, compared with the biggest ordinary step inside it (99.9th percentile)? Smaller is a clean seam. */
function seams() {
  const ctx = new OfflineAudioContext(1, 4410, 44100), out = {};
  for (const kind of ['white', 'pink', 'brown']) { const d = noiseBuffer(ctx, kind).getChannelData(0), steps = new Float32Array(d.length - 1); for (let i = 0; i < steps.length; i++) steps[i] = Math.abs(d[i + 1] - d[i]); steps.sort(); out[kind] = { seam: Math.abs(d[0] - d[d.length - 1]), p999: steps[Math.floor(steps.length * 0.999)] }; }
  return out;
}
window.audioLab = {
  ready: true, names: [...SOUND_NAMES], seams,
  sound: async (name, o) => pack(await renderSound(name, o)),
  bed: async (seconds, levels, withLamp) => pack(await renderBed(seconds, levels, withLamp)),
  intro: async (o) => pack(await renderIntro(makePlan({ reduceMotion: !!o.calm, reducedFlashing: !!o.calm }), o.lamps ?? 4)),
};

// ---------------------------------------------------------------- the page
const levels = { ...defaultSettings().audio };
let engine = null, ui = null, bed = null, lamps = null, lampCount = 0;
const $ = (id) => document.getElementById(id), status = $('status'), app = $('app');
async function ensure() {
  if (!engine || engine.ctx.state === 'closed') { engine = new AudioEngine(levels); ui = new UiSounds(engine); engine.setListener(0, 1.5, 0, 0, 0, -1); }
  await engine.resume(); status.textContent = `Audio running (${engine.ctx.sampleRate} Hz).`; return engine;
}
function stopAll() { engine?.dispose(); engine = ui = bed = lamps = null; lampCount = 0; status.textContent = 'Stopped. Click any button to start again.'; }
function section(title) { const h = document.createElement('h2'); h.textContent = title; app.appendChild(h); const r = document.createElement('div'); r.className = 'row'; app.appendChild(r); return r; }
function button(host, label, fn) { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', () => { void fn(); }); host.appendChild(b); return b; }
function slider(host, label, min, max, step, value, on) {
  const l = document.createElement('label'), s = document.createElement('input'), v = document.createElement('span'); s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = value; v.textContent = value; l.append(label, s, v);
  s.addEventListener('input', () => { v.textContent = s.value; on(Number(s.value)); }); host.appendChild(l); return s;
}

let lv = section('Levels (the same three sliders as the SETTINGS page)');
for (const k of ['master', 'ui', 'ambience']) slider(lv, k, 0, 100, 1, levels[k], (v) => { levels[k] = v; engine?.setLevels(levels); });

let r = section('Interface sounds');
const value = slider(r, 'value 0..1 (detent, letter tick)', 0, 1, 0.05, 0.5, () => {});
for (const n of ['hover', 'select', 'back', 'toggleOn', 'toggleOff', 'detent', 'open', 'close', 'denied', 'confirm', 'torchClick']) button(r, n, async () => { await ensure(); ui.play(n, { value: Number(value.value) }); });

r = section('Cues of the opening');
for (const n of ['letterTick', 'lampTick', 'lampStrike', 'riser', 'boom', 'breath', 'cloth', 'farCar', 'farThud', 'farClank', 'farChime']) button(r, n, async () => { await ensure(); SOUNDS[n](engine.ctx, engine.buses.ui, engine.now + 0.01, { rng: Math.random, value: n === 'riser' ? 3.6 : Number(value.value) }); });

r = section('The street: wind, room, hum of the wires, camera rumble, and lamps in 3D');
const bedLv = { wind: 1, hum: 0.5, rumble: 0 }, apply = () => bed?.set({ presence: 1, ...bedLv }, 0.6);
button(r, 'start the street', async () => { await ensure(); if (!bed) { bed = new Ambience(engine); bed.start(); } apply(); });
for (const [k, max] of [['wind', 1.5], ['hum', 1], ['rumble', 1]]) slider(r, k, 0, max, 0.05, bedLv[k], (v) => { bedLv[k] = v; apply(); });
button(r, 'light a lamp (12 m, 24 m, 36 m ... ahead, on the right)', async () => { await ensure(); lamps ??= new LampVoices(engine); const id = lamps.add(3.8, 5.2, -(12 + 12 * lampCount++)); lamps.setLit(id, true); });
button(r, 'flicker the lamps', async () => { await ensure(); if (!lamps) return; for (let i = 0; i < lamps.count; i++) { lamps.setLit(i, false); setTimeout(() => lamps?.setLit(i, true), 90 + i * 40); } });

r = section('The opening: its whole sound, 4 lamps');
const playOpening = async (calm) => {
  stopAll(); await ensure(); const plan = makePlan({ reduceMotion: calm, reducedFlashing: calm }), n = 4;
  bed = new Ambience(engine); bed.start(); bed.set({ presence: 0, wind: 0, hum: 0, rumble: 0 }, 0.001); lamps = new LampVoices(engine); for (const p of labLampPositions(n)) lamps.add(...p);
  scheduleScript(engine, buildIntroScript(plan, n), engine.now + 0.3, { ambience: bed, lamps, rng: Math.random }); status.textContent = `Playing the ${calm ? 'calm ' : ''}opening (${plan.duration} s).`;
};
button(r, 'play the opening (24 s)', () => playOpening(false)); button(r, 'play the calm opening (11 s)', () => playOpening(true)); button(r, 'stop everything', stopAll);

r = section('Measurements');
button(r, 'measure every sound', async () => {
  const table = document.createElement('table'); table.innerHTML = '<tr><th>sound</th><th>peak dB</th><th>loudness dB</th><th>brightness Hz</th><th>lasts s</th><th>low %</th><th>mid %</th><th>high %</th><th></th></tr>'; app.appendChild(table);
  for (const n of SOUND_NAMES) {
    const { stats: s, wav } = await window.audioLab.sound(n, { seed: 1 }), tr = table.insertRow(), f = (x, d = 1) => x.toFixed(d);
    const blob = URL.createObjectURL(new Blob([Uint8Array.from(atob(wav), (c) => c.charCodeAt(0))], { type: 'audio/wav' }));
    tr.innerHTML = `<td>${n}</td><td>${f(s.peakDb)}</td><td>${f(s.rmsDb)}</td><td>${f(s.centroidHz, 0)}</td><td>${f(s.tailS, 2)}</td><td>${f(s.bands.low * 100, 0)}</td><td>${f(s.bands.mid * 100, 0)}</td><td>${f(s.bands.high * 100, 0)}</td><td><a href="${blob}" download="${n}.wav">wav</a></td>`;
  }
});
