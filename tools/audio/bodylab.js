/**
 * Body sound lab: render each scene of src/audio/body/bodyOffline.ts and play it here (npm run dev, then open /tools/audio/bodylab.html).
 * Also drives tools/audio/body-render.mjs through window.bodyLab.
 */
import { SCENES, renderBody } from '/src/audio/body/bodyOffline.ts';
import { analyze, encodeWav16 } from '/src/audio/analyze.ts';
import { TOWN_SCENES, renderTown } from '/src/audio/town/townOffline.ts';
import { HER_SCENES, renderHer } from '/src/audio/her/herOffline.ts';
import { GUN_SCENES, renderGun } from '/src/audio/gun/gunOffline.ts';
import { TORCH_SCENES, renderTorch } from '/src/audio/body/torchOffline.ts';
import { DOOR_SCENES, renderDoor } from '/src/audio/doorOffline.ts';
import { RAIN_SCENES, renderRain } from '/src/audio/town/rainOffline.ts';

const b64 = (u8) => { let s = ''; const k = 0x8000; for (let i = 0; i < u8.length; i += k) s += String.fromCharCode.apply(null, u8.subarray(i, i + k)); return btoa(s); };
/** level second by second, and the loudest 50 ms in each second (dBFS, mono sum) */
function perSecond(r) {
  const sr = r.sampleRate, n = r.channels[0].length, out = [];
  for (let k = 0; k + sr <= n; k += sr) { let e = 0, pk = 0; for (let i = k; i < k + sr; i += 1) { const v = (r.channels[0][i] + r.channels[1][i]) / 2; e += v * v; } const w = Math.round(sr * 0.05);
    for (let j = k; j + w <= k + sr; j += w) { let f = 0; for (let i = j; i < j + w; i++) { const v = (r.channels[0][i] + r.channels[1][i]) / 2; f += v * v; } pk = Math.max(pk, f / w); }
    out.push([10 * Math.log10(e / sr + 1e-12), 10 * Math.log10(pk + 1e-12)]); }
  return out;
}
window.bodyLab = {
  ready: true, names: Object.keys(SCENES),
  towns: Object.keys(TOWN_SCENES),
  town: async (name) => { const r = await renderTown(name); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)) }; },
  hers: Object.keys(HER_SCENES),
  her: async (name) => { const r = await renderHer(name); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)), log: r.log }; },
  guns: Object.keys(GUN_SCENES),
  gun: async (name) => { const r = await renderGun(name); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)), log: r.log }; },
  doors: Object.keys(DOOR_SCENES),
  door: async (name, built) => { const r = await renderDoor(name, built); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)), log: r.log }; },
  rains: Object.keys(RAIN_SCENES),
  rain: async (name, bed = 1) => { const r = await renderRain(name, bed); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)), log: r.log }; },
  torches: Object.keys(TORCH_SCENES),
  torch: async (name) => { const r = await renderTorch(name); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)), log: r.log }; },
  render: async (name, bed) => { const r = await renderBody(name, bed); return { stats: analyze(r.channels, r.sampleRate), seconds: perSecond(r), wav: b64(encodeWav16(r.channels, r.sampleRate)) }; },
};
const list = document.getElementById('list');
for (const n of Object.keys(SCENES)) {
  const b = document.createElement('button'); b.textContent = n; b.style.margin = '4px';
  b.onclick = async () => { const r = await renderBody(n, 1), ctx = new AudioContext(), buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate); r.channels.forEach((c, i) => buf.copyToChannel(c, i)); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); };
  list.appendChild(b);
}
for (const n of Object.keys(TOWN_SCENES)) {
  const b = document.createElement('button'); b.textContent = 'town: ' + n; b.style.margin = '4px';
  b.onclick = async () => { const r = await renderTown(n), ctx = new AudioContext(), buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate); r.channels.forEach((c, i) => buf.copyToChannel(c, i)); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); };
  list.appendChild(b);
}
for (const n of Object.keys(HER_SCENES)) {
  const b = document.createElement('button'); b.textContent = 'her: ' + n; b.style.margin = '4px';
  b.onclick = async () => { const r = await renderHer(n), ctx = new AudioContext(), buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate); r.channels.forEach((c, i) => buf.copyToChannel(c, i)); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); };
  list.appendChild(b);
}
for (const n of Object.keys(TORCH_SCENES)) {
  const b = document.createElement('button'); b.textContent = 'torch: ' + n; b.style.margin = '4px';
  b.onclick = async () => { const r = await renderTorch(n), ctx = new AudioContext(), buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate); r.channels.forEach((c, i) => buf.copyToChannel(c, i)); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); };
  list.appendChild(b);
}
for (const n of Object.keys(DOOR_SCENES)) {
  const b = document.createElement('button'); b.textContent = 'door: ' + n; b.style.margin = '4px';
  b.onclick = async () => { const r = await renderDoor(n), ctx = new AudioContext(), buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate); r.channels.forEach((c, i) => buf.copyToChannel(c, i)); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); };
  list.appendChild(b);
}
