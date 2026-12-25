/**
 * The motion-capture clips the person you play can perform (public/assets/clips, baked from the CMU Graphics Lab Motion Capture Database by
 * tools/characters/bake-bvh.mjs; credits in public/assets/clips/CREDITS.md). Each is loaded the first time it is wanted and fitted to her skeleton.
 * `?clips` in the address lets keys 1 to 7 play them in third person, to look at them (nothing in play starts them yet).
 */
import { ClipLayer, MASKS, type FittedClip, type PlayOptions } from '../characters/animation/ClipLayer';
import { loadBakedClip } from '../characters/animation/BakedClip';

/** name, whether it moves her (its travel moves the body), and how it blends */
export const MOCAP: ReadonlyArray<{ name: string; drives: boolean; fadeIn: number; fadeOut: number }> = [
  { name: 'jump-forward', drives: true, fadeIn: 0.2, fadeOut: 0.35 },
  { name: 'stumble', drives: true, fadeIn: 0.12, fadeOut: 0.4 },
  { name: 'run-jump-over', drives: true, fadeIn: 0.2, fadeOut: 0.3 },
  { name: 'run-over', drives: true, fadeIn: 0.2, fadeOut: 0.3 },
  { name: 'duck-under', drives: true, fadeIn: 0.2, fadeOut: 0.3 },
  { name: 'startle-duck', drives: false, fadeIn: 0.1, fadeOut: 0.5 },
  { name: 'look-around', drives: false, fadeIn: 0.4, fadeOut: 0.6 },
];

export function clipsGalleryRequested(): boolean { return typeof location !== 'undefined' && /[?&]clips\b/.test(location.search); }

export class MocapClips {
  private readonly fitted = new Map<string, Promise<FittedClip>>();
  constructor(private readonly layer: ClipLayer, private readonly base = import.meta.env.BASE_URL) {}

  /** the clip, loaded and fitted (once) */
  get(name: string): Promise<FittedClip> {
    let p = this.fitted.get(name);
    if (!p) { p = loadBakedClip(`${this.base}assets/clips/${name}.json`).then(({ clip, skeleton }) => this.layer.fit(name, clip, skeleton)); this.fitted.set(name, p); }
    return p;
  }

  /** load and fit them all now, so a move can start at once */
  preload(): void { for (const m of MOCAP) void this.get(m.name).then((c) => { this.ready.set(m.name, c); }); }
  private readonly ready = new Map<string, FittedClip>();
  /** play a clip that is already loaded, at once (`at`: line the leap's top up on something this far ahead, m); false if it is not loaded yet */
  playNow(name: string, opts: PlayOptions = {}, at?: number): boolean {
    const m = MOCAP.find((c) => c.name === name), c = this.ready.get(name); if (!m || !c) return false;
    if (at !== undefined) { const top = c.apex(); opts = { from: c.timeAt(top.z - at), ...opts }; }   // (a vault: start where the leap's top comes over the fence)
    this.layer.play(c, { fadeIn: m.fadeIn, fadeOut: m.fadeOut, drives: m.drives, mask: MASKS.keepTorch, ...opts }); return true;
  }

  /** play one of MOCAP by name (the torch arm stays hers) */
  async play(name: string, opts: PlayOptions = {}): Promise<void> {
    const m = MOCAP.find((c) => c.name === name); if (!m) throw new Error(`no clip ${name}`);
    const c = await this.get(name); this.layer.play(c, { fadeIn: m.fadeIn, fadeOut: m.fadeOut, drives: m.drives, mask: MASKS.keepTorch, ...opts });
  }
}
