/**
 * Plays the music MusicPlan asks for, on the engine's music bus (its own slider in Settings > Sound). The tracks are the CC0 recordings in
 * public/assets/audio/music/ (tools/assets/music.mjs; credits in assets/manifest.json and CREDITS).
 *
 * Each layer streams from an <audio> element through a MediaElementAudioSourceNode into its own gain: long ambient loops would take over 100 MB
 * each decoded into memory, and streaming starts at once. A layer's element is only created when it is first wanted, plays while its gain is
 * above silence and pauses a few seconds after it reaches silence (keeping its place, so a drone that comes back carries on).
 * One-shot cues (the arrival, finding evidence) play over the loops, which duck while they last.
 * MenuMusic is the main menu's own quiet loop (a soft piano), on the menu's engine; it fades out when the game begins.
 */
import type { AudioEngine } from './AudioEngine';
import { MUSIC_TRACKS, type MusicRole } from './music.data';
import { MusicPlan, type LoopRole, type MusicInput } from './MusicPlan';

const BASE = import.meta.env.BASE_URL;
const trackIds = (role: MusicRole): string[] => Object.entries(MUSIC_TRACKS).filter(([, t]) => t.role === role).map(([id]) => id);

interface Voice { el: HTMLAudioElement; gain: GainNode; idle: number; playing: boolean }

export class Music {
  readonly plan: MusicPlan;
  private readonly voices = new Map<string, Voice>();
  private readonly explore = trackIds('explore');
  private readonly loops: Record<Exclude<LoopRole, 'explore'>, string | undefined> = { safe: trackIds('safe')[0], tension: trackIds('tension')[0], hunt: trackIds('hunt')[0] };
  private cueLeft = 0; private cue_: { id: string; role: 'prologue' | 'story' } | null = null; private muted = false;

  constructor(private readonly engine: AudioEngine, rand: () => number = Math.random) { this.plan = new MusicPlan(rand, this.explore.length); }

  private voice(id: string, loop: boolean): Voice | null {
    let v = this.voices.get(id); if (v) return v;
    if (typeof Audio === 'undefined') return null;
    const el = new Audio(`${BASE}assets/audio/music/${id}.ogg`); el.loop = loop; el.preload = 'auto'; el.crossOrigin = 'anonymous';
    const ctx = this.engine.ctx, src = ctx.createMediaElementSource(el), gain = ctx.createGain(); gain.gain.value = 0;
    const bus = this.engine.buses.music; src.connect(gain); gain.connect(bus.dry);
    const send = ctx.createGain(); send.gain.value = 0.12; gain.connect(send); send.connect(bus.wet);               // a touch of the street's fog reverb, so it sits in the same space
    v = { el, gain, idle: 0, playing: false }; this.voices.set(id, v); return v;
  }

  private drive(id: string | undefined, loop: boolean, level: number, dt: number): void {
    if (!id) return; const v = level > 0.001 ? this.voice(id, loop) : this.voices.get(id); if (!v) return;
    v.gain.gain.setTargetAtTime(this.muted ? 0 : level, this.engine.ctx.currentTime, 0.08);
    if (level > 0.001 && !this.muted) { v.idle = 0; if (!v.playing) { v.playing = true; void v.el.play().catch(() => { v.playing = false; }); } }
    else if (v.playing && (v.idle += dt) > 3) { v.el.pause(); v.playing = false; }
  }

  /** Per frame while playing. */
  frame(dt: number, i: MusicInput): void {
    // the arrival theme gives way the moment she appears: danger is not ducked under a title
    const about = i.state !== 'none' && i.state !== 'dormant' && i.state !== 'dead';
    if (this.cue_?.role === 'prologue' && about && this.cueLeft > 0) { const v = this.voices.get(this.cue_.id); v?.gain.gain.setTargetAtTime(0, this.engine.ctx.currentTime, 0.8); this.cueLeft = 0; this.plan.cueOn = false; const was = this.cue_; if (v) setTimeout(() => { if (this.cue_ === was) { v.el.pause(); v.playing = false; } }, 4000); }
    if (i.hush && this.cue_ && this.cueLeft > 0) { const v = this.voices.get(this.cue_.id); v?.gain.gain.setTargetAtTime(0, this.engine.ctx.currentTime, 0.6); this.cueLeft = 0; this.plan.cueOn = false; const was = this.cue_; if (v) setTimeout(() => { if (this.cue_ === was) { v.el.pause(); v.playing = false; } }, 3000); }   // a story moment wants silence: the cue fades too
    if (this.cueLeft > 0) { this.cueLeft -= dt; this.plan.cueOn = this.cueLeft > 0; }
    const m = this.plan.update(i, dt);
    this.explore.forEach((id, n) => this.drive(id, true, m.exploreLevels[n] ?? 0, dt));
    this.drive(this.loops.safe, true, m.safe, dt); this.drive(this.loops.tension, true, m.tension, dt); this.drive(this.loops.hunt, true, m.hunt, dt);
  }

  /** A one-shot cue ('prologue' on arrival, 'story' on finding evidence): plays once from the start; the loops duck while it lasts. */
  cue(role: 'prologue' | 'story', level = 0.7): void {
    const id = trackIds(role)[0]; if (!id || this.muted) return; const v = this.voice(id, false); if (!v) return;
    v.el.currentTime = 0; v.gain.gain.setValueAtTime(level, this.engine.ctx.currentTime); v.playing = true; void v.el.play().catch(() => { v.playing = false; });
    this.cueLeft = MUSIC_TRACKS[id]!.duration; this.plan.cueOn = true; this.cue_ = { id, role };
    v.el.onended = () => { v.playing = false; this.cueLeft = 0; this.plan.cueOn = false; };
  }

  /** Silence everything at once (the pause card under the menu's engine, which must not be suspended). */
  mute(on: boolean): void {
    this.muted = on; const t = this.engine.ctx.currentTime;
    for (const v of this.voices.values()) { v.gain.gain.setTargetAtTime(0, t, 0.05); if (on && v.playing) { v.el.pause(); v.playing = false; } }
  }

  dispose(): void { for (const v of this.voices.values()) { v.el.pause(); v.el.src = ''; v.gain.disconnect(); } this.voices.clear(); }
}

/** The main menu's music: one soft, mysterious loop under the street's sound, faded in once the menu is showing and out when play begins. */
export class MenuMusic {
  private el: HTMLAudioElement | null = null; private gain: GainNode | null = null; private stopAt = 0;
  private readonly id = trackIds('menu')[0];
  constructor(private readonly engine: AudioEngine) {}
  /** Fade in to `level` (of the music bus) over a few seconds; again is harmless. */
  start(level = 0.6): void {
    if (!this.id || typeof Audio === 'undefined') return;
    const ctx = this.engine.ctx;
    if (!this.el) {
      const el = (this.el = new Audio(`${BASE}assets/audio/music/${this.id}.ogg`)); el.loop = true; el.preload = 'auto'; el.crossOrigin = 'anonymous';
      const src = ctx.createMediaElementSource(el), g = (this.gain = ctx.createGain()); g.gain.value = 0; src.connect(g); g.connect(this.engine.buses.music.dry);
      const send = ctx.createGain(); send.gain.value = 0.12; g.connect(send); send.connect(this.engine.buses.music.wet);
    }
    clearTimeout(this.stopAt); this.gain!.gain.cancelScheduledValues(ctx.currentTime); this.gain!.gain.setTargetAtTime(level, ctx.currentTime, 2.2);
    void this.el.play().catch(() => { /* no sound yet: the next click starts the engine, and start() is called again from the menu at rest */ });
  }
  /** Fade out over about `seconds`, then pause (keeping its place). */
  stop(seconds = 2.5): void {
    if (!this.el || !this.gain) return; const ctx = this.engine.ctx, el = this.el;
    this.gain.gain.cancelScheduledValues(ctx.currentTime); this.gain.gain.setTargetAtTime(0, ctx.currentTime, seconds / 3);
    clearTimeout(this.stopAt); this.stopAt = window.setTimeout(() => el.pause(), seconds * 1000 + 400);
  }
  get playing(): boolean { return !!this.el && !this.el.paused; }
  dispose(): void { clearTimeout(this.stopAt); if (this.el) { this.el.pause(); this.el.src = ''; } this.gain?.disconnect(); this.el = null; this.gain = null; }
}
