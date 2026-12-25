/**
 * Feet that stay where they were put while the body turns or shuffles over them, and step, one at a time, when they are left too far behind.
 *
 * Standing, the animator's legs are solved to points in the character's own frame, so a turn on the spot swung both feet round with the body: a skate. Here each
 * foot has a place in the WORLD. The body may turn and drift over it; once a foot is more than a few centimetres or about twenty degrees from where the stance
 * wants it, it takes a step there: lifted, carried on a low arc and put down, the other foot bearing her weight (the pelvis shifts over it). The foot that has
 * the further to go goes first, and the feet take turns, so a turn round on the spot comes out as the two to four alternating steps a person takes
 * (Hase & Stein 1999; Thigpen et al. 2000), and a step quickens with the turn (Akram et al. 2010: turning steps of about 0.3 s).
 * A while after she has come to rest the feet square up with a small settling step if they are left a little uneven.
 *
 * Numbers only (world x / z metres, yaw radians: 0 = toes toward +z), no three.js: HumanAnimator gives it the places and solves the legs to what it returns.
 */
export type Side = 'Left' | 'Right';
export interface FootPlace { x: number; y: number; z: number; yaw: number }
export interface PlantedFoot extends FootPlace { /** height above the place while it steps (m) */ lift: number }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number): number => t * t * (3 - 2 * t);

export const PLANT = {
  /** a foot steps once this far from its place (m) ... */ reach: 0.085,
  /** ... or turned this far from it (radians) */ twist: 0.38,
  /** a step at rest takes this long (s); quicker in a fast turn, never quicker than `quickest` */ stepTime: 0.34, quickest: 0.22,
  /** how high the foot lifts (m) */ lift: 0.055,
  /** how far the pelvis moves over the foot that carries her while the other steps (m) */ shift: 0.022,
  /** after this long without a step, a foot left more than `settle` off squares up (s, m) */ settleAfter: 0.7, settle: 0.03,
};

interface Step { side: Side; t: number; time: number; from: FootPlace }

export class FootPlanter {
  readonly feet: Record<Side, PlantedFoot> = { Left: { x: 0, y: 0, z: 0, yaw: 0, lift: 0 }, Right: { x: 0, y: 0, z: 0, yaw: 0, lift: 0 } };
  /** false until the first update: the feet are then put straight where they are wanted */
  active = false;
  /** sideways shift of the pelvis this frame, toward her left (m, character frame) */
  shift = 0;
  /** steps taken (for tests and footstep sounds) */
  steps = 0;
  onStep: ((side: Side) => void) | null = null;
  private step: Step | null = null; private last: Side = 'Right'; private rest = 0; private lastYaw = 0; private turn = 0;

  /** put the feet down where they are wanted, at once (after a teleport, or when the gait hands the legs back) */
  reset(want: Record<Side, FootPlace>, yaw: number): void {
    for (const s of ['Left', 'Right'] as const) { const f = this.feet[s], w = want[s]; f.x = w.x; f.y = w.y; f.z = w.z; f.yaw = w.yaw; f.lift = 0; }
    this.step = null; this.rest = 0; this.shift = 0; this.lastYaw = yaw; this.turn = 0; this.active = true;
  }

  /** how far a foot is from where the stance wants it, as one number (a step's worth of turn counts as a step's worth of distance) */
  private error(s: Side, want: Record<Side, FootPlace>): number {
    const f = this.feet[s], w = want[s];
    return Math.max(Math.hypot(w.x - f.x, w.z - f.z) / PLANT.reach, Math.abs(wrap(w.yaw - f.yaw)) / PLANT.twist);
  }

  /**
   * `want`: where the standing pose would put each foot now (world). `yaw`: the way the body faces, and (x, z) where it stands, so a step can lead a turn that is
   * still going on (it lands where the foot will be wanted by the time it is down, not where it was wanted when it lifted).
   */
  update(dt: number, want: Record<Side, FootPlace>, x: number, z: number, yaw: number): void {
    if (!this.active) { this.reset(want, yaw); return; }
    if (dt > 0) this.turn += (wrap(yaw - this.lastYaw) / dt - this.turn) * Math.min(1, dt * 12); this.lastYaw = yaw;
    this.shift += (0 - this.shift) * Math.min(1, dt * 10);
    const st = this.step;
    if (st) {
      st.t = Math.min(1, st.t + dt / st.time);
      const f = this.feet[st.side], k = ease(st.t), lead = this.turn * st.time * (1 - st.t) * 0.5;      // where the foot is wanted, turned on by the rest of the turn
      const w = want[st.side], c = Math.cos(lead), s = Math.sin(lead), dx = w.x - x, dz = w.z - z, tx = x + dx * c + dz * s, tz = z - dx * s + dz * c;
      f.x = st.from.x + (tx - st.from.x) * k; f.z = st.from.z + (tz - st.from.z) * k; f.y = st.from.y + (w.y - st.from.y) * k;
      f.yaw = st.from.yaw + wrap(w.yaw + lead - st.from.yaw) * k; f.lift = PLANT.lift * Math.sin(Math.PI * st.t) * (st.t < 0.5 ? 1 : 1 - 0.3 * (st.t - 0.5));
      this.shift = (st.side === 'Left' ? -1 : 1) * PLANT.shift * Math.sin(Math.PI * Math.min(1, st.t * 1.3));   // weight over the other foot
      if (st.t >= 1) { f.lift = 0; this.step = null; this.last = st.side; this.rest = 0; this.steps++; this.onStep?.(st.side); }
      return;
    }
    this.rest += dt;
    const eL = this.error('Left', want), eR = this.error('Right', want);
    // the foot that is further off goes; the one that just stepped waits its turn unless the other has nowhere to go
    let side: Side | null = null;
    const pickL = eL * (this.last === 'Left' ? 0.6 : 1), pickR = eR * (this.last === 'Right' ? 0.6 : 1);
    if (Math.max(eL, eR) >= 1) side = pickL >= pickR ? 'Left' : 'Right';
    else if (this.rest > PLANT.settleAfter) {
      const dl = Math.hypot(want.Left.x - this.feet.Left.x, want.Left.z - this.feet.Left.z), dr = Math.hypot(want.Right.x - this.feet.Right.x, want.Right.z - this.feet.Right.z);
      if (Math.max(dl, dr) > PLANT.settle) side = dl >= dr ? 'Left' : 'Right';
    }
    if (!side) return;
    const f = this.feet[side];
    this.step = { side, t: 0, time: clamp(PLANT.stepTime - Math.abs(this.turn) * 0.035, PLANT.quickest, PLANT.stepTime), from: { x: f.x, y: f.y, z: f.z, yaw: f.yaw } };
  }

  /** a foot is in the air */
  get stepping(): Side | null { return this.step?.side ?? null; }
}
