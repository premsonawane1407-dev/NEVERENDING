/**
 * Puts an IntroScript (the opening's sound as data) onto the audio side (the offline render for measuring is in introOffline.ts). Two ways to use it:
 *   - live: the director calls `fireEvent` for each event as the opening's clock passes it (the picture is the master clock, so skipping or a dropped frame
 *     never leaves the sound behind);
 *   - up front: `scheduleScript` schedules every event at an absolute audio time at once (the sound lab, and the offline render that measures the whole opening).
 */
import type { AudioHost } from '../audio/AudioEngine';
import { Ambience, LampVoices } from '../audio/Ambience';
import type { Rng } from '../audio/rng';
import { SOUNDS, type SoundOpts } from '../audio/synth';
import type { IntroEvent } from './IntroScript';

export interface ScriptParts { ambience: Ambience; lamps: LampVoices; rng: Rng }

/** Do one event at the absolute audio time `at`. */
export function fireEvent(host: AudioHost, e: IntroEvent, at: number, p: ScriptParts): void {
  switch (e.kind) {
    case 'sound': { const o: SoundOpts = { rng: p.rng }; if (e.value !== undefined) o.value = e.value; if (e.gain !== undefined) o.gain = e.gain; SOUNDS[e.name](host.ctx, host.buses[e.bus], at, o); break; }
    case 'lamp': p.lamps.setLit(e.lamp, e.lit, at); break;
    case 'bed': p.ambience.set(e.levels, e.tc, at); break;
  }
}
/** Schedule the whole script, event time 0 landing on audio time `t0`. */
export function scheduleScript(host: AudioHost, script: readonly IntroEvent[], t0: number, p: ScriptParts): void { for (const e of script) fireEvent(host, e, t0 + e.t, p); }
