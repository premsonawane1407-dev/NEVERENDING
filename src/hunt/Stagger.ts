/**
 * Her stagger when something hits her (a door slammed into her, the revolver), as physics instead of a clip. No free motion capture of a real blow
 * reaction has a licence this public repository can take (CMU, ACCAD, SFU, Bandai Namco, LAFAN1 and KIT were checked: docs/EXPANSION/STAGGER.md), so
 * the body works it out the way balance does:
 *
 *  - Her centre of mass (CoM) is a linear inverted pendulum over her feet (height `com`, so omega = sqrt(g / com)). A blow changes its velocity by
 *    the momentum it carries over her mass.
 *  - She keeps her balance by moving her centre of pressure inside the area under her feet (the ankle strategy). Put on the "capture point", the
 *    extrapolated centre of mass XCoM = CoM + v / omega (Hof, Gazendam & Sinke 2005; Pratt et al. 2006), it brings the CoM to rest there.
 *  - When the XCoM is outside her feet she cannot stop on them: she takes a step, after a short delay, and puts the foot down just past where
 *    the XCoM will be when it lands (Hof 2008: foot at XCoM plus a small margin). A push to the side is caught with the foot on that side; a push
 *    back or forward with the foot that bears less weight (the one further from where she is going), which may then need a second step.
 *  - Her trunk is a damped spring on the hips: thrown the way it was pushed, then bent against the fall (the hip strategy, Horak and Nashner
 *    1986). Her knees give on the blow (the pelvis drops), more for a shot, which hurts more than it pushes.
 *  - Once still she squares her feet up under her with small settling steps, and the stagger hands the legs back to her stance.
 *
 * A bullet carries almost no push (a .38 Special: about 2.6 N s against her 95 kg is under 3 cm/s; MythBusters busted the shot that throws a body
 * back): what a shot does is fold her (the hunt's stagger pose) and buckle her knees, and the fold drives her weight forward over her toes, so she
 * may catch it with a step forward.
 *
 * Numbers only (world x / z metres, yaw radians with 0 = toes toward +z, her left is +x of her own frame): no three.js. HuntHost moves her by
 * `x`, `z` and staggerPose.ts lays it on her bones.
 */
export type Side = 'Left' | 'Right';
export interface StaggerFoot { x: number; z: number; yaw: number; /** height of the foot above its place while it steps (m) */ lift: number }
export type Blow = 'door' | 'shot';

export const STAGGER = {
  /** her mass (kg) and the height of her centre of mass (m) */ mass: 95, com: 1.0, g: 9.81,
  /** a step starts no sooner than this after the blow (s): compensatory steps start in a quarter to two fifths of a second (Borrelli et al. 2019) */ delay: 0.2,
  /** a recovery step's swing (s), and a settling step's */ swing: 0.36, settleSwing: 0.4,
  /** how high a recovery step lifts the foot (m), and a settling step */ lift: 0.085, settleLift: 0.045,
  /** past the XCoM by this much (m) */ margin: 0.05, /** the longest step (m from the other foot; about a quarter of her height) */ reach: 0.55,
  /** the feet never closer side to side than this (m, her own frame) */ track: 0.12,
  /** the area under a foot, from the ankle: toes ahead, heel behind, half its width (m) */ toe: 0.17, heel: 0.07, half: 0.055,
  /** the trunk on the hips: natural frequency (Hz), damping ratio, how fast a blow throws it (deg/s per m/s of push), the hip strategy (deg per m/s of fall) */
  trunkHz: 1.8, trunkZeta: 0.45, throw: 420, hip: 18,
  /** the knees give: drop at once for a blow (m per m/s of push, plus a base), and for a shot; how fast it comes and goes (s) */ dropPer: 0.09, dropBase: 0.03, dropShot: 0.12, dropIn: 0.1, dropOut: 0.7,
  /** a shot: how fast the fold sends her weight forward (m/s) */ fold: 0.34,
  /**
   * a step is taken before the capture point leaves her feet, once it is this close to their edge and still going (m, m/s): people step early, often
   * while the CoM is still well inside their feet (Maki & McIlroy 1997, the change-in-support strategy)
   */
  early: 0.06, earlySpeed: 0.2,
  /** at rest when the CoM is slower than this (m/s) and its XCoM inside her feet; a foot more than `settle` (m) from her stance then steps */ rest: 0.04, settle: 0.035,
  /** a stagger hands the legs back over this long (s) */ fade: 0.22,
  /** never faster than this (m/s), and the stagger gives up once her centre of mass is this far from her feet (m): past that she would fall, which is not modelled */ maxSpeed: 1.2, lost: 0.7,
};
const C = STAGGER;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => t * t * (3 - 2 * t);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Pt { x: number; z: number }
interface Step { side: Side; t: number; time: number; from: StaggerFoot; to: StaggerFoot; recovery: boolean }

/** the convex hull of points (Andrew's monotone chain), anticlockwise in x/z */
function hull(p: Pt[]): Pt[] {
  const s = [...p].sort((a, b) => a.x - b.x || a.z - b.z); if (s.length < 3) return s;
  const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lo: Pt[] = [], up: Pt[] = [];
  for (const q of s) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (let i = s.length - 1; i >= 0; i--) { const q = s[i]!; while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** the point of a convex polygon (anticlockwise) nearest to q, and whether q is inside; `edge.d` is how far q is from the nearest edge (m) */
function nearest(poly: Pt[], q: Pt, out: Pt, edge?: { d: number }): boolean {
  let inside = true, best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, ex = b.x - a.x, ez = b.z - a.z;
    if (ex * (q.z - a.z) - ez * (q.x - a.x) < 0) inside = false;
    const L = ex * ex + ez * ez, t = L > 0 ? clamp(((q.x - a.x) * ex + (q.z - a.z) * ez) / L, 0, 1) : 0, px = a.x + ex * t, pz = a.z + ez * t, d = (q.x - px) ** 2 + (q.z - pz) ** 2;
    if (d < best) { best = d; out.x = px; out.z = pz; }
  }
  if (edge) edge.d = Math.sqrt(best);
  if (inside) { out.x = q.x; out.z = q.z; }
  return inside;
}

export class Stagger {
  /** 0 = not staggering; eases to 1 at a blow and back to 0 once she stands square again */ weight = 0;
  /** where her centre of mass is over the ground (world), and how fast it goes */ x = 0; z = 0; vx = 0; vz = 0;
  /** the feet (world) */ readonly feet: Record<Side, StaggerFoot> = { Left: { x: 0, z: 0, yaw: 0, lift: 0 }, Right: { x: 0, z: 0, yaw: 0, lift: 0 } };
  /** the trunk's bend over the hips, her own frame (degrees): forward (+), toward her left (+) */ pitch = 0; roll = 0;
  /** how far her knees have let the pelvis down (m), and how far it leans over the foot that carries her while the other steps (m, + her left) */ drop = 0; shift = 0;
  /** recovery and settling steps since the blow */ steps = 0;
  onStep: ((side: Side, hard: boolean) => void) | null = null;
  /** her centre of pressure (world): where under her feet she pushes from */ readonly cop: Pt = { x: 0, z: 0 };

  private active = false; private since = 0; private still = 0; private step: Step | null = null;
  private pv = 0; private rv = 0; private dropTo = 0; private dropHold = 0; private fold = 0; private foldX = 0; private foldZ = 0;
  /** each foot's place in her stance, in her own frame (x her left, z ahead) */ private readonly stance: Record<Side, Pt> = { Left: { x: 0.11, z: 0 }, Right: { x: -0.11, z: 0 } };
  private readonly _p: Pt = { x: 0, z: 0 }; private readonly _q: Pt = { x: 0, z: 0 }; private readonly _e = { d: 0 };

  get omega(): number { return Math.sqrt(C.g / C.com); }
  /** the extrapolated centre of mass (the capture point) */
  xcom(out: Pt = { x: 0, z: 0 }): Pt { const w = this.omega; out.x = this.x + this.vx / w; out.z = this.z + this.vz / w; return out; }
  get busy(): boolean { return this.weight > 0 || this.active; }
  /** the stagger moves her: her root should follow `x`, `z` */
  get driving(): boolean { return this.active; }
  get stepping(): Side | null { return this.step?.side ?? null; }

  /**
   * Start from how she stands now: her root (x, z, yaw) and each foot's ankle (world). Called by `blow` when she was not already staggering. The
   * stance is kept as each foot's place in her own frame, so the settling steps put them back where her standing pose wants them.
   */
  private begin(x: number, z: number, yaw: number, left: Pt, right: Pt): void {
    this.x = x; this.z = z; this.vx = this.vz = 0; this.pitch = this.roll = this.pv = this.rv = 0; this.drop = this.shift = 0; this.steps = 0; this.step = null; this.since = 0; this.still = 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [S, f] of [['Left', left], ['Right', right]] as const) {
      const dx = f.x - x, dz = f.z - z; this.stance[S].x = dx * c - dz * s; this.stance[S].z = dx * s + dz * c;
      const F = this.feet[S]; F.x = f.x; F.z = f.z; F.yaw = yaw; F.lift = 0;
    }
    this.active = true;
  }

  /**
   * A blow. `dirX`, `dirZ`: the way it pushes her (world, unit, level). `dv`: the change it makes to her CoM's velocity (m/s). 'shot': the push is
   * the bullet's (tiny); she folds forward and her knees give. (x, z, yaw, feet): how she stands now, used when she was not already staggering.
   */
  blow(kind: Blow, dirX: number, dirZ: number, dv: number, x: number, z: number, yaw: number, left: Pt, right: Pt): void {
    if (!this.active) this.begin(x, z, yaw, left, right);
    this.since = 0; this.still = 0;
    const L = Math.hypot(dirX, dirZ) || 1, ux = dirX / L, uz = dirZ / L;
    this.vx += ux * dv; this.vz += uz * dv;
    const v = Math.hypot(this.vx, this.vz); if (v > C.maxSpeed) { this.vx *= C.maxSpeed / v; this.vz *= C.maxSpeed / v; }
    // the trunk is thrown the way it was pushed (her own frame: the push's forward and leftward parts)
    const s = Math.sin(yaw), c = Math.cos(yaw), fwd = ux * s + uz * c, side = ux * c - uz * s;
    this.pv += C.throw * dv * fwd; this.rv += C.throw * dv * side;
    this.dropTo = Math.max(this.dropTo, kind === 'shot' ? C.dropShot : C.dropBase + C.dropPer * dv); this.dropHold = kind === 'shot' ? 0.45 : 0.15;
    if (kind === 'shot') { this.fold = 0.32; this.foldX = s; this.foldZ = c; }   // she folds over the wound: her weight goes forward over her toes for about a third of a second
  }

  /** the area under her feet as a polygon (both feet, or the one she stands on while the other steps) */
  private support(): Pt[] {
    const pts: Pt[] = [];
    for (const S of ['Left', 'Right'] as const) {
      if (this.step?.side === S) continue;
      const f = this.feet[S], s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      for (const [a, b] of [[C.toe, C.half], [C.toe, -C.half], [-C.heel, C.half], [-C.heel, -C.half]] as const) pts.push({ x: f.x + s * a + c * b, z: f.z + c * a - s * b });
    }
    return hull(pts);
  }

  /** where the stance wants a foot now (world), from her root */
  private stanceAt(S: Side, rx: number, rz: number, yaw: number, out: Pt): Pt {
    const p = this.stance[S], s = Math.sin(yaw), c = Math.cos(yaw); out.x = rx + p.x * c + p.z * s; out.z = rz - p.x * s + p.z * c; return out;
  }

  /**
   * One frame. (rx, rz, yaw): her root now (the hunt may turn her while she reels; her root follows the CoM, HuntHost moves it). Returns nothing:
   * read x, z (where the CoM went), feet, pitch, roll, drop, shift and weight.
   */
  update(dt: number, yaw: number): void {
    if (!this.active) { this.weight = Math.max(0, this.weight - dt / C.fade); return; }
    this.weight = Math.min(1, this.weight + dt / 0.06); this.since += dt;
    const w = this.omega, xi = this.xcom(this._q);
    // the shot's fold drives her weight forward for a moment
    if (this.fold > 0) { const k = Math.min(dt, this.fold); this.fold -= k; this.vx += this.foldX * C.fold * (k / 0.32); this.vz += this.foldZ * C.fold * (k / 0.32); }
    // the centre of pressure: as near the capture point as her feet allow
    const poly = this.support(), inside = nearest(poly, xi, this.cop, this._e);
    if (this.step && !this.step.recovery) {
      // a settling step is slow and chosen: her weight was put over the other foot first, so nothing falls (the pelvis shift shows it)
      this.vx = this.vz = 0; this.cop.x = this.x; this.cop.z = this.z;
    } else {
      // the pendulum: the CoM falls away from the centre of pressure
      const ax = w * w * (this.x - this.cop.x), az = w * w * (this.z - this.cop.z);
      this.vx += ax * dt; this.vz += az * dt; this.x += this.vx * dt; this.z += this.vz * dt;
    }
    const mxf = (this.feet.Left.x + this.feet.Right.x) / 2, mzf = (this.feet.Left.z + this.feet.Right.z) / 2;
    if (Math.hypot(this.x - mxf, this.z - mzf) > C.lost) { this.release(); return; }
    // the trunk: a damped spring, pushed by the blow and bent against the fall (hip strategy: falling back, she bends forward)
    const s = Math.sin(yaw), c = Math.cos(yaw), vf = this.vx * s + this.vz * c, vl = this.vx * c - this.vz * s;
    const om = 2 * Math.PI * C.trunkHz, aimP = clamp(-C.hip * vf, -20, 20), aimR = clamp(-C.hip * vl, -15, 15);
    this.pv += (-om * om * (this.pitch - aimP) - 2 * C.trunkZeta * om * this.pv) * dt; this.pitch += this.pv * dt;
    this.rv += (-om * om * (this.roll - aimR) - 2 * C.trunkZeta * om * this.rv) * dt; this.roll += this.rv * dt;
    // the knees: down fast, held a moment, then up again
    if (this.dropHold > 0) { this.dropHold -= dt; this.drop += (this.dropTo - this.drop) * Math.min(1, dt / C.dropIn); }
    else { this.dropTo = 0; this.drop += (0 - this.drop) * Math.min(1, dt / C.dropOut); }

    const st = this.step;
    if (st) {
      st.t = Math.min(1, st.t + dt / st.time);
      if (st.recovery) {
        // a recovery step keeps aiming at where the capture point will be when it lands (the other foot still holds the centre of pressure)
        const left = st.time * (1 - st.t), g = Math.exp(w * left), px = this.cop.x + (xi.x - this.cop.x) * g, pz = this.cop.z + (xi.z - this.cop.z) * g;
        this.aim(st.side, px, pz, yaw, st.to);
      }
      const f = this.feet[st.side], k = ease(st.t);
      f.x = st.from.x + (st.to.x - st.from.x) * k; f.z = st.from.z + (st.to.z - st.from.z) * k; f.yaw = st.from.yaw + wrap(st.to.yaw - st.from.yaw) * k;
      f.lift = (st.recovery ? C.lift : C.settleLift) * Math.sin(Math.PI * st.t);
      this.shift = (st.side === 'Left' ? -1 : 1) * 0.025 * Math.sin(Math.PI * Math.min(1, st.t * 1.3));
      if (st.t >= 1) { f.lift = 0; this.step = null; this.steps++; this.onStep?.(st.side, st.recovery); }
      return;
    }
    this.shift += (0 - this.shift) * Math.min(1, dt * 10);
    const speed = Math.hypot(this.vx, this.vz);
    if (this.steps >= 4) { this.vx *= Math.exp(-dt * 4); this.vz *= Math.exp(-dt * 4); }   // (never more than a few: by then a real person has caught it or gone down)
    const close = inside && this._e.d < C.early && speed > C.earlySpeed && this.steps === 0;
    if ((!inside || close) && this.since >= C.delay) { this.startRecovery(xi, yaw); return; }
    if (inside && speed < C.rest) {
      // at rest: the CoM drifts over the middle of her feet as she straightens, then the feet square up under her root one at a time
      this.still += dt; this.vx *= Math.exp(-dt * 6); this.vz *= Math.exp(-dt * 6);
      const mx = (this.feet.Left.x + this.feet.Right.x) / 2, mz = (this.feet.Left.z + this.feet.Right.z) / 2, k = Math.min(1, dt * 2.5);
      this.x += (mx - this.x) * k; this.z += (mz - this.z) * k;
      if (this.still < 0.25) return;
      const a = this.stanceAt('Left', this.x, this.z, yaw, this._p), dl = Math.hypot(a.x - this.feet.Left.x, a.z - this.feet.Left.z), al = Math.abs(wrap(yaw - this.feet.Left.yaw));
      const b = this.stanceAt('Right', this.x, this.z, yaw, { x: 0, z: 0 }), dr = Math.hypot(b.x - this.feet.Right.x, b.z - this.feet.Right.z), ar = Math.abs(wrap(yaw - this.feet.Right.yaw));
      const offL = Math.max(dl / C.settle, al / 0.35), offR = Math.max(dr / C.settle, ar / 0.35);
      if (Math.max(offL, offR) >= 1) {
        const S: Side = offL >= offR ? 'Left' : 'Right', to = S === 'Left' ? a : b, f = this.feet[S];
        this.step = { side: S, t: 0, time: C.settleSwing, from: { ...f }, to: { x: to.x, z: to.z, yaw, lift: 0 }, recovery: false };
        return;
      }
      if (this.still > 0.45 && this.dropTo === 0 && this.drop < 0.01 && Math.abs(this.pitch) < 1.5 && Math.abs(this.roll) < 1.5) this.active = false;   // square again: the stance has her back
    }
  }

  /** the foot that catches her: the one on the side she falls to when it is to the side, else the one bearing less weight (further from the XCoM) */
  private startRecovery(xi: Pt, yaw: number): void {
    const s = Math.sin(yaw), c = Math.cos(yaw), mx = (this.feet.Left.x + this.feet.Right.x) / 2, mz = (this.feet.Left.z + this.feet.Right.z) / 2;
    const dx = xi.x - mx, dz = xi.z - mz, lat = dx * c - dz * s, fwd = dx * s + dz * c;
    let side: Side;
    if (Math.abs(lat) > Math.abs(fwd) * 0.8) side = lat > 0 ? 'Left' : 'Right';
    else side = Math.hypot(xi.x - this.feet.Left.x, xi.z - this.feet.Left.z) >= Math.hypot(xi.x - this.feet.Right.x, xi.z - this.feet.Right.z) ? 'Left' : 'Right';
    const f = this.feet[side], to: StaggerFoot = { x: f.x, z: f.z, yaw: f.yaw, lift: 0 };
    const g = Math.exp(this.omega * C.swing), px = this.cop.x + (xi.x - this.cop.x) * g, pz = this.cop.z + (xi.z - this.cop.z) * g;
    this.aim(side, px, pz, yaw, to);
    this.step = { side, t: 0, time: C.swing, from: { ...f }, to, recovery: true };
  }

  /** the landing place for a recovery step: just past the capture point (the ankle a little further, since she lands on it), within reach of the other foot, never across it */
  private aim(side: Side, px: number, pz: number, yaw: number, out: StaggerFoot): void {
    const o = this.feet[side === 'Left' ? 'Right' : 'Left'];
    let dx = px - this.x, dz = pz - this.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let tx = px + dx * C.margin, tz = pz + dz * C.margin;
    // keep it on its own side of the other foot (her own frame), a track's width apart
    const s = Math.sin(yaw), c = Math.cos(yaw), sg = side === 'Left' ? 1 : -1;
    let lat = (tx - o.x) * c - (tz - o.z) * s; const fwd = (tx - o.x) * s + (tz - o.z) * c;
    if (sg * lat < C.track) lat = sg * C.track;
    let L = Math.hypot(lat, fwd); const k = L > C.reach ? C.reach / L : 1; L *= k;
    tx = o.x + (lat * k) * c + (fwd * k) * s; tz = o.z - (lat * k) * s + (fwd * k) * c;
    out.x = tx; out.z = tz; out.yaw = yaw + clamp(wrap(Math.atan2(dx, dz) - yaw), -0.25, 0.25) * 0.4; out.lift = 0;
  }

  /** a wall stopped her root short of the CoM: put the CoM back where she is and take away the speed into the wall */
  stopAt(x: number, z: number): void {
    const ex = this.x - x, ez = this.z - z, e = Math.hypot(ex, ez); if (e < 1e-4) return;
    if (e > 0.15) {
      // not a wall in her way: something moved her as a whole (pushed clear of a solid, put somewhere): her feet go with her, and the stagger ends
      for (const S of ['Left', 'Right'] as const) { this.feet[S].x -= ex; this.feet[S].z -= ez; }
      this.x = x; this.z = z; this.release(); return;
    }
    const nx = ex / e, nz = ez / e, into = this.vx * nx + this.vz * nz; if (into > 0) { this.vx -= nx * into; this.vz -= nz * into; }
    this.x = x; this.z = z;
  }

  /** stop at once (she is gone, caught or teleported) */
  clear(): void { this.active = false; this.weight = 0; this.step = null; this.vx = this.vz = 0; this.pitch = this.roll = this.pv = this.rv = 0; this.drop = this.dropTo = this.shift = 0; this.fold = 0; }
  /** something else takes her body (she walks or runs on): the legs go back to the gait over the fade */
  release(): void { this.active = false; this.step = null; }
}

/**
 * How hard a door leaf hits her: the change it makes to her CoM's velocity (m/s). The leaf is a rod about its hinge, so at `r` metres from the hinge
 * it strikes like a mass of I / r^2 = m L^2 / (3 r^2); `edge` is how fast that point of the leaf moves (m/s); a soft, nearly dead collision
 * (restitution 0.2). A hollow interior door is about 11 kg, a solid outside door about 27 kg.
 */
export function doorPush(edge: number, r: number, width: number, outer: boolean): number {
  const m = outer ? 27 : 11, rr = clamp(r, 0.25 * width, width), eff = (m * width * width) / (3 * rr * rr);
  return ((1 + 0.2) * eff * edge) / (C.mass + eff);
}
/** a .38 Special round's push on her (m/s): 10.2 g at about 250 m/s */
export const SHOT_PUSH = (0.0102 * 250) / C.mass;
