/**
 * How she handles the saw. The saw leads: each pose says where it is and how it is turned relative to her chest, and both arms then reach for it (two-bone IK),
 * so the elbows bend and straighten under its weight. On the first model (hand and saw are one surface) each hand keeps exactly the grip it was modelled with. On the
 * separate saw (armSaw.ts) a hand keeps its place on its handle but may turn about it, the way that bends the wrist least. The spine winds and leans, the motor shakes,
 * the head cocks. Applied by the animator after the walk, before the hair.
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { RigBones } from '../characters/animation/RigBones';
import { solveTwoBone } from '../characters/animation/LegIK';
import type { Held, HandGrip } from './armSaw';

export interface SawPose {
  /** 0 hanging as modelled, 0.45 carried, 1 held out at you, 2 overhead, below 0 = swung down past rest */
  lift: number;
  /** 0..1 motor vibration */ shake: number;
  /** 0..1 one haul on the pull cord */ yank: number;
  /** degrees the torso is wound to her left (+) or right */ twist: number;
  /** degrees the torso leans forward */ lean: number;
  /** degrees the head is cocked */ headTilt: number;
}
export const restPose = (): SawPose => ({ lift: 0, shake: 0, yank: 0, twist: 0, lean: 0, headTilt: 0 });

/**
 * lift, then the saw's move from its modelled place in chest space (left, up, forward; metres), then where the BAR points: azimuth from straight ahead toward her left and
 * elevation above level (degrees; past 90 it points up and back; null = as modelled), then its roll about that direction.
 */
export const SAW_KEYS: Array<[number, number, number, number, number | null, number | null, number]> = [
  [-0.4, -0.03, 0.03, 0.09, 14, -52, 0],
  [0, 0.0, 0.035, 0.0, null, null, 0],
  [0.45, 0.0, 0.11, 0.04, 34, -14, 0],
  [1, -0.02, 0.21, 0.1, 30, 20, 0],
  [2, -0.03, 0.72, 0.02, -40, 135, -40],
];
export interface SawPlace { x: number; y: number; z: number; az: number; el: number; roll: number }
/** `az0`, `el0`: where the bar points as modelled. */
export function sawPlace(lift: number, az0: number, el0: number, out: SawPlace = { x: 0, y: 0, z: 0, az: 0, el: 0, roll: 0 }): SawPlace {
  const K = SAW_KEYS, l = Math.max(K[0]![0], Math.min(K[K.length - 1]![0], lift)); let i = 1; while (i < K.length - 1 && l > K[i]![0]) i++;
  const a = K[i - 1]!, b = K[i]!, k = (l - a[0]) / (b[0] - a[0]), mix = (from: number, to: number): number => from + (to - from) * k;
  out.x = mix(a[1], b[1]); out.y = mix(a[2], b[2]); out.z = mix(a[3], b[3]); out.az = mix(a[4] ?? az0, b[4] ?? az0); out.el = mix(a[5] ?? el0, b[5] ?? el0); out.roll = mix(a[6], b[6]); return out;
}

export interface Grip { pos: Vector3; quat: Quaternion }
/** the saw relative to the chest, each hand relative to the saw, and the point midway between the hands (chest space), all as modelled */
export interface Hold { saw: Grip; left: Grip; right: Grip; mid: Vector3; upper: { Left: number; Right: number }; fore: { Left: number; Right: number }; wrist: { Left: Quaternion; Right: Quaternion } }
const HOLDS = new WeakMap<RigBones, Hold>();
function bindWorld(rig: RigBones, name: string): Grip {
  const chain: Object3D[] = []; for (let o: Object3D | null = rig.get(name); o && o !== rig.root; o = o.parent) chain.push(o);
  const pos = new Vector3(), quat = new Quaternion();
  for (let i = chain.length - 1; i >= 0; i--) { const n = chain[i]!; pos.add((rig.bindPos.get(n.name) ?? n.position).clone().applyQuaternion(quat)); quat.multiply(rig.bindQuat.get(n.name) ?? n.quaternion); }
  return { pos, quat };
}
const relative = (parent: Grip, child: Grip): Grip => { const inv = parent.quat.clone().invert(); return { pos: child.pos.clone().sub(parent.pos).applyQuaternion(inv), quat: inv.multiply(child.quat) }; };
export function holdOf(rig: RigBones): Hold {
  let h = HOLDS.get(rig);
  if (!h) {
    const chest = bindWorld(rig, 'Spine2'), saw = bindWorld(rig, 'Chainsaw'), held = rig.get('Chainsaw').userData['held'] as Held | undefined;
    const arm = (side: 'Left' | 'Right') => ({ up: bindWorld(rig, `${side}Arm`), fore: bindWorld(rig, `${side}ForeArm`), hand: bindWorld(rig, `${side}Hand`) });
    const l = arm('Left'), r = arm('Right');
    // where the hand would sit on the forearm with the wrist as modelled: forearm rotation -> hand rotation
    const wrist = (a: ReturnType<typeof arm>): Quaternion => a.fore.quat.clone().invert().multiply(a.hand.quat);
    h = {
      saw: held ? held.rest : relative(chest, saw), left: relative(saw, l.hand), right: relative(saw, r.hand),
      mid: held ? held.rest.mid : relative(chest, { pos: l.hand.pos.clone().add(r.hand.pos).multiplyScalar(0.5), quat: new Quaternion() }).pos,
      upper: { Left: l.up.pos.distanceTo(l.fore.pos), Right: r.up.pos.distanceTo(r.fore.pos) }, fore: { Left: l.fore.pos.distanceTo(l.hand.pos), Right: r.fore.pos.distanceTo(r.hand.pos) },
      wrist: { Left: wrist(l), Right: wrist(r) },
    };
    HOLDS.set(rig, h);
  }
  return h;
}

const DEG = Math.PI / 180, _X = new Vector3(1, 0, 0), _Y = new Vector3(0, 1, 0), _Z = new Vector3(0, 0, 1);
const _place: SawPlace = { x: 0, y: 0, z: 0, az: 0, el: 0, roll: 0 };
/** the rotation that takes +z to the direction with this azimuth and elevation */
function aimQuat(azDeg: number, elDeg: number, out: Quaternion): Quaternion { return out.setFromAxisAngle(_Y, azDeg * DEG).multiply(_aimX.setFromAxisAngle(_X, -elDeg * DEG)); }
const _aimX = new Quaternion(), _aim0 = new Quaternion(), _bar = new Vector3();
const _cq = new Quaternion(), _turn = new Quaternion(), _q = new Quaternion(), _sq = new Quaternion(), _pq = new Quaternion(), _fq = new Quaternion(), _tw = new Quaternion();
const _cp = new Vector3(), _sp = new Vector3(), _mid = new Vector3(), _hl = new Vector3(), _hr = new Vector3(), _sh = new Vector3(), _pole = new Vector3(), _d = new Vector3(), _fix = new Vector3(), _axis = new Vector3();

/** `time` drives the vibration. The rig must already be posed for this frame (walk, breathing, gaze). */
export function applySawPose(rig: RigBones, s: SawPose, time: number): void {
  if (!rig.has('Chainsaw') || !rig.has('LeftArm') || !rig.has('RightArm') || !rig.has('LeftHand') || !rig.has('RightHand')) return;
  const hold = holdOf(rig), lean = s.lean - 7 * s.yank, motor = s.shake * (Math.sin(time * 173) * 0.62 + Math.sin(time * 239 + 1.1) * 0.38);
  for (const [bone, k] of [['Spine', 0.3], ['Spine1', 0.35], ['Spine2', 0.35]] as const) rig.add(bone, lean * k, s.twist * k, motor * 0.12 * k);
  rig.add('Neck', -lean * 0.3, -s.twist * 0.3, s.headTilt * 0.4); rig.add('Head', -lean * 0.35, -s.twist * 0.35, s.headTilt * 0.6);   // her eyes stay on you while the body bends and winds
  // the shoulders come up with the weight as it goes overhead
  const high = Math.max(0, Math.min(1, s.lift - 1)); if (high > 0) { if (rig.has('LeftShoulder')) rig.add('LeftShoulder', 0, 0, 16 * high); if (rig.has('RightShoulder')) rig.add('RightShoulder', 0, 0, -16 * high); }
  rig.update();
  const chest = rig.get('Spine2'); chest.getWorldPosition(_cp); chest.getWorldQuaternion(_cq);
  // where the bar points as modelled (chest space); measured from the mesh, with this model's own value as the fallback
  const bar = rig.get('Chainsaw').userData.bar as { base: Vector3; tip: Vector3 } | undefined;
  if (bar) _bar.subVectors(bar.tip, bar.base).applyQuaternion(hold.saw.quat).normalize(); else _bar.set(0.72, -0.4, 0.56).normalize();
  const az0 = Math.atan2(_bar.x, _bar.z) / DEG, el0 = Math.asin(_bar.y) / DEG, p = sawPlace(s.lift, az0, el0, _place);
  // aimed about her own axes (as if she stood square), then carried round with the chest
  aimQuat(p.az + s.twist * 0.45, p.el + 20 * s.yank - motor * 0.7, _turn).multiply(_q.setFromAxisAngle(_Z, (p.roll + motor * 0.9) * DEG)).multiply(aimQuat(az0, el0, _aim0).invert());
  _mid.copy(hold.mid); _mid.x += p.x; _mid.y += p.y + 0.09 * s.yank + motor * 0.0022; _mid.z += p.z - 0.03 * s.yank;
  const held = rig.get('Chainsaw').userData['held'] as Held | undefined;
  if (held) _mid.y += held.raise * Math.max(0, Math.min(1, s.lift / 0.9));
  _sp.copy(hold.saw.pos).sub(hold.mid).applyQuaternion(_turn).add(_mid).applyQuaternion(_cq).add(_cp);
  _sq.copy(_cq).multiply(_turn).multiply(hold.saw.quat);
  // never ask for more than the arms have: draw the saw back toward her until both grips are within reach
  for (let pass = 0; pass < 6; pass++) {
    _fix.set(0, 0, 0); let worst = 0;
    for (const side of ['Left', 'Right'] as const) {
      rig.get(`${side}Arm`).getWorldPosition(_sh); _d.copy(held ? held.handles[side].at : (side === 'Left' ? hold.left : hold.right).pos).applyQuaternion(_sq).add(_sp).sub(_sh);
      const over = _d.length() - (hold.upper[side] + hold.fore[side]) * 0.99 - (held ? PALM : 0);   // a handle may sit a palm's length past the wrist
      if (over > 0) { _fix.addScaledVector(_d.normalize(), -over * 0.75); worst = Math.max(worst, over); }
    }
    if (worst <= 0.0005) break; _sp.add(_fix);
  }
  const saw = rig.get('Chainsaw');
  saw.parent!.worldToLocal(saw.position.copy(_sp)); saw.parent!.getWorldQuaternion(_pq); saw.quaternion.copy(_pq.invert()).multiply(_sq);
  if (held) {
    for (const side of ['Left', 'Right'] as const) {
      _hl.copy(held.handles[side].at).applyQuaternion(_sq).add(_sp); _hr.copy(held.handles[side].along).applyQuaternion(_sq);
      holdHandle(rig, side, _hl, _hr, held.hands[side], hold, high);
    }
  } else {
    _hl.copy(hold.left.pos).applyQuaternion(_sq).add(_sp); _hr.copy(hold.right.pos).applyQuaternion(_sq).add(_sp);
    reach(rig, 'Left', _hl, hold, high); reach(rig, 'Right', _hr, hold, high);
  }
  rig.update();
}

/** about how far past the wrist a gripped handle's centre line lies */
const PALM = 0.06;
const SLANT = 35 * (Math.PI / 180);
const _al = new Vector3();
const _m = new Matrix4(), _f = new Vector3(), _fd = new Vector3(), _third = new Vector3(), _w = new Vector3(), _hq = new Quaternion(), _bq = new Quaternion();
/** the rotation with its x along `x`, its y along `y` (both unit, square to each other) */
function frame(x: Vector3, y: Vector3, out: Quaternion): Quaternion { return out.setFromRotationMatrix(_m.makeBasis(x, y, _third.crossVectors(x, y))); }
function elbowPole(side: 'Left' | 'Right', high: number): Vector3 {
  const out = side === 'Left' ? 1 : -1;
  // elbows down, out and back while the saw is low; out and forward once it is over her head
  return _pole.set(out * (0.55 + 0.45 * high), -1 + 0.9 * high, -0.45 + 0.9 * high).applyQuaternion(_cq);
}

/**
 * A hand on a handle of the separate saw. The handle fixes where the palm is and which way the knuckles run; how far the hand has turned about the handle is free,
 * and follows the forearm, so the wrist stays as straight as the handle allows. `at` is the grip's centre (world), `along` the way the index finger lies.
 */
function holdHandle(rig: RigBones, side: 'Left' | 'Right', at: Vector3, along: Vector3, g: HandGrip, hold: Hold, high: number): void {
  elbowPole(side, high);
  rig.get(`${side}Arm`).getWorldPosition(_sh); _f.subVectors(at, _sh).normalize();
  for (let pass = 0; pass < 3; pass++) {
    const lean = _f.dot(along);
    _fd.copy(_f).addScaledVector(along, -lean);
    if (_fd.lengthSq() < 0.03) _fd.set(0, -1, 0.3).applyQuaternion(_cq).addScaledVector(along, -_fd.dot(along));   // the forearm lies along the handle: fingers down
    // a handle may lie across the palm at a slant, as it does in a real grip: the hand leans toward the forearm by that much and the wrist bends that much less
    const tilt = Math.max(-SLANT, Math.min(SLANT, Math.asin(Math.max(-1, Math.min(1, lean)))));
    _fd.normalize().multiplyScalar(Math.cos(tilt)).addScaledVector(along, Math.sin(tilt));
    _al.copy(along).addScaledVector(_fd, -along.dot(_fd)).normalize();
    frame(_fd, _al, _hq).multiply(frame(g.finger, g.along, _bq).invert());
    _w.copy(g.grip).applyQuaternion(_hq).negate().add(at);
    solveTwoBone(rig, `${side}Arm`, `${side}ForeArm`, `${side}Hand`, _w, _pole);
    rig.get(`${side}ForeArm`).getWorldPosition(_sh); _f.subVectors(at, _sh).normalize();
  }
  settleWrist(rig, side, _q.copy(_hq), hold);
}

function reach(rig: RigBones, side: 'Left' | 'Right', target: Vector3, hold: Hold, high: number): void {
  solveTwoBone(rig, `${side}Arm`, `${side}ForeArm`, `${side}Hand`, target, elbowPole(side, high));
  // the hand turns with the handle
  settleWrist(rig, side, _q.copy(_sq).multiply((side === 'Left' ? hold.left : hold.right).quat), hold);
}

/** Turn the hand to `_q` (world); the forearm takes most of the wrist's roll so the skin does not wring at the joint. */
function settleWrist(rig: RigBones, side: 'Left' | 'Right', q: Quaternion, hold: Hold): void {
  const fore = rig.get(`${side}ForeArm`), hand = rig.get(`${side}Hand`);
  fore.getWorldQuaternion(_fq); fore.getWorldPosition(_sh); hand.getWorldPosition(_axis); _axis.sub(_sh).normalize();
  _tw.copy(_fq).multiply(hold.wrist[side]).invert().premultiply(q);   // what the wrist would have to turn
  const along = _tw.x * _axis.x + _tw.y * _axis.y + _tw.z * _axis.z; let angle = 2 * Math.atan2(along, _tw.w); if (angle > Math.PI) angle -= 2 * Math.PI; if (angle < -Math.PI) angle += 2 * Math.PI;
  _tw.setFromAxisAngle(_axis, angle * 0.7); fore.parent!.getWorldQuaternion(_pq); fore.quaternion.copy(_pq.invert()).multiply(_tw).multiply(_fq); rig.update();
  hand.parent!.getWorldQuaternion(_pq); hand.quaternion.copy(_pq.invert()).multiply(q);
}

/** Ease the live pose toward what the hunt asks for: a swing comes down far faster than the saw goes up. */
export function easePose(live: SawPose, want: SawPose, dt: number): void {
  const k = (rate: number): number => 1 - Math.exp(-rate * dt);
  live.lift += (want.lift - live.lift) * k(want.lift < live.lift - 0.5 ? 22 : want.lift > 1.2 ? 12 : 6.5);      // down like a blow, up into the wind-up quickly, otherwise heavy
  live.twist += (want.twist - live.twist) * k(Math.abs(want.twist - live.twist) > 30 ? 20 : 8);
  live.lean += (want.lean - live.lean) * k(9);
  live.headTilt += (want.headTilt - live.headTilt) * k(14);
  live.shake = want.shake; live.yank = want.yank;
}
