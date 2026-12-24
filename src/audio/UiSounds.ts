/**
 * The menu's sound effects. One call plays one sound on the interface bus, with a little variation each time (see synth.ts) and a short minimum gap between
 * identical sounds, so a mouse swept across the list ticks cleanly instead of buzzing. Silent (and free) while the engine is not running.
 */
import type { AudioEngine } from './AudioEngine';
import { SOUNDS, type SoundName, type SoundOpts } from './synth';

/** Sounds that may repeat very quickly (a slider dragged fast); everything else waits this long (seconds) before the same sound can play again. */
const MIN_GAP: Partial<Record<SoundName, number>> = { hover: 0.03, detent: 0.018, letterTick: 0.012, lampTick: 0.012 };
const DEFAULT_GAP = 0.06;

export class UiSounds {
  private readonly last = new Map<SoundName, number>();
  /** Everything played, in order (diagnostics and tests): [name, time]. */
  readonly log: Array<[SoundName, number]> = [];
  constructor(private readonly engine: AudioEngine, private readonly rng: () => number = Math.random) {}

  /** Play `name` now (or `delay` seconds from now). Returns false if it was skipped (audio not running, or the same sound played a moment ago). */
  play(name: SoundName, opts: { value?: number; gain?: number; delay?: number } = {}): boolean {
    const e = this.engine; if (!e.running) return false;
    const t = e.now + (opts.delay ?? 0), prev = this.last.get(name) ?? -1; if (t - prev < (MIN_GAP[name] ?? DEFAULT_GAP)) return false;
    this.last.set(name, t); const o: SoundOpts = { rng: this.rng }; if (opts.value !== undefined) o.value = opts.value; if (opts.gain !== undefined) o.gain = opts.gain;
    SOUNDS[name](e.ctx, e.buses.ui, t + 0.005, o); this.log.push([name, t]); if (this.log.length > 400) this.log.splice(0, 200);
    return true;
  }
}
