/**
 * Render the score against the street (src/audio/Music.ts, MusicPlan.ts, Ambience.ts) in a real browser, for the owner's ears: each scene runs MusicPlan
 * with a scripted state timeline in an OfflineAudioContext, plays the real music files through gains that follow the plan, puts the street's bed under them
 * at the default Settings > Sound levels (master 90, ambience 80, music 70), saves a WAV and prints the loudness of the music against the street.
 * The 'before' scene is the street as it was before 2026-12-27: the wind 5 dB louder and no music while exploring.
 *   PERF_PORT=5239 PERF_NO_HMR=1 node tools/audio/music-render.mjs [--out captures/audio/music]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/music'); mkdirSync(OUT, { recursive: true });

const SCENES = {
  before_the_windy_street: { seconds: 40, oldWind: true, steps: [[0, 'dormant', 0]] },
  after_the_street_alone_softer_wind: { seconds: 40, noMusic: true, steps: [[0, 'dormant', 0]] },
  explore_bed_1_unsolved_investigation: { seconds: 60, track: 0, steps: [[0, 'dormant', 0]] },
  explore_bed_2_echoes_of_the_past: { seconds: 60, track: 1, steps: [[0, 'dormant', 0]] },
  explore_bed_3_fading_light: { seconds: 60, track: 2, steps: [[0, 'dormant', 0]] },
  one_bed_ends_a_breath_then_the_next: { seconds: 75, track: 0, skipTo: 'end of bed', steps: [[0, 'dormant', 0]] },
  she_comes_then_gives_up: { seconds: 85, track: 0, steps: [[0, 'dormant', 0], [22, 'stalk', 0.25], [30, 'stalk', 0.6], [38, 'stalk', 0.85], [44, 'leave', 0.2], [50, 'dormant', 0]] },
  main_menu: { seconds: 50, menu: true, steps: [] },
};

await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  for (const [name, sc] of Object.entries(SCENES)) {
    const r = await page.evaluate(async ({ sc }) => {
      const { offlineHost } = await import('/src/audio/offline.ts'), { Ambience } = await import('/src/audio/Ambience.ts'), { mulberry32 } = await import('/src/audio/rng.ts');
      const { MusicPlan, PACE } = await import('/src/audio/MusicPlan.ts'), { MUSIC_TRACKS } = await import('/src/audio/music.data.ts'), { analyze, encodeWav16 } = await import('/src/audio/analyze.ts');
      const g = (pct) => (pct / 100) ** 2, SR = 44100, { ctx, host } = offlineHost(sc.seconds, SR);
      // the street, through the ambience bus at its default level (the old wind was 0.24 against today's 0.135)
      const amb = { dry: ctx.createGain(), wet: ctx.createGain() }; amb.dry.gain.value = amb.wet.gain.value = g(80) * g(90); amb.dry.connect(host.buses.ambience.dry); amb.wet.connect(host.buses.ambience.wet);
      const bedHost = { ...host, buses: { ...host.buses, ambience: amb } };
      const bed = new Ambience(bedHost, mulberry32(5)); bed.start(); bed.set({ presence: 1, wind: sc.oldWind ? 0.24 / 0.135 : 1, hum: 0.5, rumble: 0 }, 0.001, 0);
      // gusts, as the live street has them (Ambience.update) at the same times in each scene
      const rng = mulberry32(9); for (let t = 3 + rng() * 6; t < sc.seconds - 3; t += 9 + rng() * 12) { const k = 1.5 + rng() * 0.7; ctx.suspend(t).then(() => { bed.gust(k); void ctx.resume(); }).catch(() => undefined); }
      const music = { dry: ctx.createGain(), wet: ctx.createGain() }; music.dry.gain.value = g(70) * g(90); music.wet.gain.value = g(70) * g(90) * 0.12; music.dry.connect(host.buses.music.dry); music.wet.connect(host.buses.music.wet);
      const load = async (id) => ctx.decodeAudioData(await (await fetch(`/assets/audio/music/${id}.ogg`)).arrayBuffer());
      const ids = (role) => Object.entries(MUSIC_TRACKS).filter(([, t]) => t.role === role).map(([id]) => id);
      const voice = async (id) => { const s = ctx.createBufferSource(); s.buffer = await load(id); s.loop = true; const gn = ctx.createGain(); gn.gain.value = 0; s.connect(gn); gn.connect(music.dry); gn.connect(music.wet); s.start(0); return gn; };
      const log = [];
      if (sc.menu) { const gn = await voice(ids('menu')[0]); gn.gain.setTargetAtTime(0.6, 0.5, 2.2); log.push('menu piano fades in at 0.5 s'); }
      else if (!sc.oldWind && !sc.noMusic) {
        const explore = ids('explore'), plan = new MusicPlan(() => 0.5, explore.length); plan.mix.exploreTrack = sc.track ?? 0;
        const layers = { explore: await Promise.all(explore.map(voice)), tension: await voice(ids('tension')[0]), hunt: await voice(ids('hunt')[0]) };
        const dt = 0.05; let t0 = 0;
        if (sc.skipTo === 'end of bed') { const bedLen = PACE.bedMin + (PACE.bedMax - PACE.bedMin) * 0.5; for (t0 = 0; t0 < PACE.settle + bedLen - 12; t0 += dt) plan.update({ fear: 0, state: 'dormant', safe: false }, dt); log.push(`starts ${t0.toFixed(0)} s into exploring, 12 s before the bed ends`); }
        let si = 0, state = 'dormant', fear = 0, last = '';
        for (let t = 0; t < sc.seconds; t += dt) {
          while (si < sc.steps.length && sc.steps[si][0] <= t) { [, state, fear] = sc.steps[si]; si++; log.push(`${t.toFixed(0)} s: ${state}${fear ? ` (closeness ${fear})` : ''}`); }
          const m = plan.update({ fear, state, safe: false }, dt);
          m.exploreLevels.forEach((v, n) => layers.explore[n].gain.setValueAtTime(v, t)); layers.tension.gain.setValueAtTime(m.tension, t); layers.hunt.gain.setValueAtTime(m.hunt, t);
          const cur = `bed ${m.exploreTrack + 1}`; if (cur !== last) { log.push(`${t.toFixed(0)} s: ${cur} is current`); last = cur; }
        }
      } else log.push(sc.oldWind ? 'the street as it was: louder wind, no music while exploring' : 'the street now, softer wind, no music');
      const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.5; l.positionZ.value = 0; l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1;
      const b = await ctx.startRendering(), ch = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice());
      const per = []; for (let s = 0; s + SR <= ch[0].length; s += SR) { let e = 0; for (const c of ch) for (let i = s; i < s + SR; i++) e += c[i] * c[i]; per.push(10 * Math.log10(e / (SR * ch.length) + 1e-12)); }
      const bin = encodeWav16(ch, SR); let str = ''; const u = new Uint8Array(bin.buffer ?? bin); for (let i = 0; i < u.length; i += 0x8000) str += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return { stats: analyze(ch, SR), per, log, wav: btoa(str) };
    }, { sc });
    writeFileSync(resolve(OUT, `${name}.wav`), Buffer.from(r.wav, 'base64'));
    console.log(`${name.padEnd(38)} peak ${r.stats.peakDb.toFixed(1).padStart(6)} dB  loudness ${r.stats.rmsDb.toFixed(1).padStart(6)} dB${r.stats.clipped ? `  CLIPPED ${r.stats.clipped}` : ''}\n   per second (dB): ${r.per.map((v) => v.toFixed(0)).join(' ')}\n   ${r.log.join('; ')}`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
