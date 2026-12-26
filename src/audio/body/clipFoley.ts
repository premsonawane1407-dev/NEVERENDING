/**
 * The sounds of a move that plays a motion-capture clip (player/MocapClips.ts): when the feet leave the ground and when they come down, read from each clip's
 * own hips. Times are seconds into the clip, found where the hips rise fastest (take-off) and where their fall is stopped hardest after the top of the leap
 * (landing: the largest upward acceleration), from the baked clips in public/assets/clips (the CMU motion capture; tools note in STAGE5_SOUND.md).
 */
export type ClipMoment = 'takeoff' | 'land' | 'land-heavy';
export const CLIP_MOMENTS: Record<string, Array<[number, ClipMoment]>> = {
  'jump-forward': [[1.07, 'takeoff'], [1.57, 'land-heavy']],
  'run-jump-over': [[0.53, 'takeoff'], [1.13, 'land-heavy']],
  'run-over': [[0.73, 'takeoff'], [1.57, 'land']],
  stumble: [[0.67, 'land']],
};
let last: { name: string; t: number } | null = null;
/** Once a frame with the clip playing now (ClipLayer.current): calls `fire` for each moment passed since the last frame. */
export function clipFoley(now: { name: string; t: number } | null, fire: (m: ClipMoment) => void): void {
  if (!now) { last = null; return; }
  const from = last && last.name === now.name && last.t <= now.t ? last.t : now.t - 1e-3;
  for (const [at, m] of CLIP_MOMENTS[now.name] ?? []) if (at > from && at <= now.t) fire(m);
  last = { name: now.name, t: now.t };
}
