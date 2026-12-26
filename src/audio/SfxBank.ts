/**
 * The recorded sound effects (tools/assets/sfx.mjs builds them; sources and credits in assets/manifest.json): one sprite file per bank, fetched and
 * decoded the first time the bank is wanted, then any of its clips played from the decoded buffer at an exact audio time.
 *
 * Picking: never the same clip twice running and, in a bank of five or more, not one of the last two either; within that, at random. This is the
 * "random container with no repeat" of game audio middleware (Wwise, FMOD), the standard answer to the "machine-gun effect" a repeated sample makes
 * (Stevens and Raybould, "The Game Audio Tutorial", 2011, ch. 2; Farnell, "Designing Sound", 2010, ch. 2 on variation). Each play also varies a little in
 * pitch and level (`rate`, `gain`), which the caller chooses.
 * A bank that is not loaded yet (or failed to load) plays nothing and says so (null), so a caller can fall back on the game's built sounds.
 */
import { SFX_BANKS, type SfxBankData } from './sfx.data';
import type { Rng } from './rng';

export type SfxName = keyof typeof SFX_BANKS & string;
export interface SfxPlay { /** linear level */ gain?: number; /** playback rate (pitch and speed together) */ rate?: number; /** this clip, not a picked one */ index?: number; /** skip this far into the clip (s) */ skip?: number; /** stop after this long (s), with a short fade */ length?: number }
export interface SfxVoice { src: AudioBufferSourceNode; gain: GainNode; /** when it ends (audio time) */ end: number; index: number }

/** Where the files are: the site's base (Vite) in the browser, nothing (no loading) under tests. */
const BASE: string = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export class SfxBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  private readonly recent = new Map<string, number[]>();
  constructor(private readonly ctx: BaseAudioContext, private readonly rng: Rng, private readonly banks: Record<string, SfxBankData> = SFX_BANKS, private readonly fetcher: ((url: string) => Promise<ArrayBuffer>) | null = typeof fetch === 'function' ? (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }) : null) {}

  /** Start loading these banks (no wait). */
  preload(...names: string[]): void { for (const n of names) void this.load(n); }
  /** The bank's decoded sprite, once loaded (null if it cannot be). */
  load(name: string): Promise<AudioBuffer | null> {
    const have = this.buffers.get(name); if (have) return Promise.resolve(have);
    let p = this.loading.get(name); if (p) return p;
    const b = this.banks[name]; if (!b || !this.fetcher) return Promise.resolve(null);
    p = this.fetcher(`${BASE}assets/audio/${b.file}`).then((data) => this.ctx.decodeAudioData(data)).then((buf) => { this.buffers.set(name, buf); return buf; })
      .catch((e: unknown) => { console.warn(`[sfx] could not load ${name}`, e); return null; });
    this.loading.set(name, p); return p;
  }
  /** for tests and offline rendering: hand the bank its decoded sprite directly */
  provide(name: string, buf: AudioBuffer): void { this.buffers.set(name, buf); }
  ready(name: string): boolean { return this.buffers.has(name); }
  count(name: string): number { return this.banks[name]?.clips.length ?? 0; }
  length(name: string, index: number): number { return this.banks[name]?.clips[index]?.[1] ?? 0; }

  /** Which clip to play next: no repeat (and none of the last two in a bank of five or more). */
  pick(name: string): number {
    const n = this.count(name); if (n <= 1) return 0;
    const last = this.recent.get(name) ?? [], avoid = new Set(last.slice(-(n >= 5 ? 2 : 1)));
    let i = Math.floor(this.rng() * n); for (let k = 0; k < n && avoid.has(i); k++) i = (i + 1) % n;
    last.push(i); if (last.length > 4) last.shift(); this.recent.set(name, last); return i;
  }

  /** Play one clip of the bank into `to` at audio time `at`. Null when the bank is not loaded yet (and it starts loading). */
  play(name: string, to: AudioNode, at: number, o: SfxPlay = {}): SfxVoice | null {
    const buf = this.buffers.get(name); if (!buf) { void this.load(name); return null; }
    const clips = this.banks[name]!.clips; const index = o.index ?? this.pick(name), c = clips[index]; if (!c) return null;
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), rate = o.rate ?? 1, skip = Math.min(o.skip ?? 0, c[1] * 0.8), len = Math.min(c[1] - skip, o.length ?? Infinity);
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = o.gain ?? 1;
    if (o.length !== undefined && o.length < c[1] - skip) { const end = at + len / rate; g.gain.setValueAtTime(o.gain ?? 1, Math.max(at, end - 0.03)); g.gain.linearRampToValueAtTime(0, end); }
    src.connect(g); g.connect(to); src.start(at, c[0] + skip, len); const end = at + len / rate;
    src.onended = () => { try { src.disconnect(); g.disconnect(); } catch { /* gone */ } };
    return { src, gain: g, end, index };
  }
}
