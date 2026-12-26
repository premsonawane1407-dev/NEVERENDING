import { Vector3 } from 'three';
import type { FingerName } from '../player/HandRig';
import { RELOAD, type Reload } from './reload';
import type { Revolver } from './Revolver';

/**
 * Where the gun, the free left hand, the torch and the loose round are during a check or a reload (src/gun/reload.ts), in the gun's own frame
 * (barrel along -Z, top +Y, right +X), so the first-person view and the third-person figure pose them the same way. The hand's places and finger
 * shapes follow reload footage of a Colt Detective Special (latch back, the fingers through the frame push the cylinder out to the left; the
 * muzzle up and the thumb on the ejector rod; the muzzle down and each round taken between thumb and fingers and pushed home; the palm against the
 * cylinder's side to shut it), and The Last of Us Part II's revolver reload for doing it at a human pace in first person.
 */
type Curl = Record<FingerName, [number, number, number]>;
const FLAT: Curl = { index: [0.25, 0.2, 0.1], middle: [0.28, 0.22, 0.1], ring: [0.3, 0.25, 0.12], pinky: [0.32, 0.28, 0.14], thumb: [0.3, 0.2, 0.1] };
const CUP: Curl = { index: [0.85, 0.95, 0.5], middle: [0.9, 1.05, 0.55], ring: [0.95, 1.1, 0.6], pinky: [1.0, 1.15, 0.65], thumb: [0.05, 0.1, 0.05] };
const PINCH: Curl = { index: [0.75, 0.85, 0.45], middle: [1.1, 1.3, 0.9], ring: [1.3, 1.5, 1.0], pinky: [1.35, 1.5, 1.0], thumb: [0.6, 0.5, 0.3] };

export interface HandKey { at: Vector3; fingers: Vector3; back: Vector3; curl: Curl }
export interface ReloadLook {
  /** 0..1 the gun brought in to the reload hold; its turn there (degrees: muzzle up +, the left side tipped up +) */ hold: number; pitch: number; roll: number;
  crane: number; eject: number;
  /** 0..1 the torch under the left arm */ tuck: number;
  /** 0..1 the torch hand by the cylinder, its light on the chambers (opening, checking) */ torchNear: number;
  /** the torch's place by the cylinder and the point it shines at (gun frame) */ torchAt: Vector3; torchTo: Vector3;
  /** 0..1 the free left hand in use (0: in the coat pocket, out of sight) */ free: number;
  hand: HandKey;
  /** the loose round in the fingers (gun frame, its middle; it lies along the gun's Z) */ round: { show: boolean; at: Vector3 };
}

export const newLook = (): ReloadLook => ({ hold: 0, pitch: 0, roll: 0, crane: 0, eject: 0, tuck: 0, torchNear: 0, torchAt: new Vector3(), torchTo: new Vector3(), free: 0,
  hand: { at: new Vector3(), fingers: new Vector3(0, 1, 0), back: new Vector3(-1, 0, 0), curl: copyCurl(FLAT) }, round: { show: false, at: new Vector3() } });

/** the gun's turn in the hold for each step (degrees) */
export const HOLD = { open: { pitch: -8, roll: 28 }, eject: { pitch: 50, roll: 10 }, load: { pitch: -12, roll: 32 }, close: { pitch: -6, roll: 22 } };

const E = (x: number): number => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
function copyCurl(c: Curl): Curl { return { index: [...c.index], middle: [...c.middle], ring: [...c.ring], pinky: [...c.pinky], thumb: [...c.thumb] }; }
function mixCurl(a: Curl, b: Curl, k: number, out: Curl): void { for (const f of Object.keys(out) as FingerName[]) for (let j = 0; j < 3; j++) out[f][j] = a[f][j]! + (b[f][j]! - a[f][j]!) * k; }

const cyl = new Vector3(), ch = new Vector3(), v = new Vector3();
const keys = { support: mk(), rod: mk(), pocket: mk(), behind: mk(), push: mk() };
function mk(): HandKey { return { at: new Vector3(), fingers: new Vector3(), back: new Vector3(), curl: copyCurl(FLAT) }; }
function set(k: HandKey, at: Vector3, fx: number, fy: number, fz: number, bx: number, by: number, bz: number, curl: Curl): void { k.at.copy(at); k.fingers.set(fx, fy, fz).normalize(); k.back.set(bx, by, bz).normalize(); k.curl = curl; }
function blend(a: HandKey, b: HandKey, k: number, out: HandKey): void {
  out.at.copy(a.at).lerp(b.at, k); out.fingers.copy(a.fingers).lerp(b.fingers, k).normalize(); out.back.copy(a.back).lerp(b.back, k).normalize(); mixCurl(a.curl, b.curl, k, out.curl);
}

/**
 * Pose everything for the reload's phase now. `rev` must have been posed with the crane as `out.crane` from the frame before (its chambers' places).
 * `pocket`: where the coat pocket the rounds come from is, in the gun's frame (each view knows where the body is: below the picture in first person,
 * the left hip in third).
 */
export function reloadLook(rev: Revolver, r: Reload, out: ReloadLook, pocket?: Vector3): ReloadLook {
  const p = r.phase, u = r.u, full = r.mode === 'check' ? RELOAD.checkOpen : 1;
  rev.cylinderAt(cyl); const L = rev.roundLength;
  // the hand's key places round the cylinder as it is now
  set(keys.support, v.copy(cyl).add(ch.set(0.004, -0.042, 0.004)), 1, 0.15, 0, 0, -1, 0, FLAT);
  set(keys.rod, v.copy(cyl).add(ch.set(-0.012, -0.036, -0.045)), 1, 0.2, 0, 0, -1, -0.3, CUP);
  set(keys.pocket, pocket ? v.copy(pocket) : v.copy(cyl).add(ch.set(-0.07, -0.24, 0.17)), 0, 1, 0, -1, 0, 0, PINCH);
  set(keys.push, v.copy(cyl).add(ch.set(-0.042, 0.006, 0.004)), 0, 0.25, -1, -1, 0, 0, FLAT);
  const target = r.chamber >= 0 ? rev.chamberAt(r.chamber, ch) : ch.copy(cyl);
  const behind = v.copy(target).add(new Vector3(0, 0, L + 0.014));
  set(keys.behind, new Vector3(-0.02, -0.03, 0.06).add(behind), 0.25, 0.35, -1, -0.8, 0.2, 0.3, PINCH);
  out.round.show = false; out.eject = 0; out.torchNear = 0; out.tuck = 0; out.free = 0;
  const pose = (a: { pitch: number; roll: number }): void => { out.pitch = a.pitch; out.roll = a.roll; };
  switch (p) {
    case 'none': out.hold = 0; out.crane = 0; pose({ pitch: 0, roll: 0 }); break;
    case 'open': out.hold = E(u / 0.6); out.crane = full * E((u - 0.35) / 0.65); out.torchNear = E(u); pose(HOLD.open); break;
    case 'look': out.hold = 1; out.crane = full; out.torchNear = 1; pose(HOLD.open); break;
    case 'tuck': out.hold = 1; out.crane = 1; out.torchNear = 1 - E(u / 0.7); out.tuck = E(u); out.free = E((u - 0.3) / 0.7); blend(keys.pocket, keys.support, E((u - 0.3) / 0.7), out.hand); pose(HOLD.open); break;
    case 'eject': {
      out.hold = 1; out.crane = 1; out.tuck = 1; out.free = 1; pose(HOLD.eject);
      out.eject = u < 0.3 ? 0 : u < 0.5 ? E((u - 0.3) / 0.2) : u < 0.75 ? 1 : 1 - E((u - 0.75) / 0.2);
      blend(keys.support, keys.rod, E(u / 0.3), out.hand); break;
    }
    case 'fetch': {
      out.hold = 1; out.crane = 1; out.tuck = 1; out.free = 1; pose(HOLD.load);
      if (u < 0.45) blend(keys.support, keys.pocket, E(u / 0.45), out.hand); else { blend(keys.pocket, keys.behind, E((u - 0.45) / 0.55), out.hand); out.round.show = true; }
      break;
    }
    case 'insert': {
      out.hold = 1; out.crane = 1; out.tuck = 1; out.free = 1; pose(HOLD.load); out.round.show = true;
      // up behind the chamber, then thumbed in to its rim
      const k = E((u - 0.35) / 0.55); blend(keys.behind, keys.behind, 0, out.hand); out.hand.at.addScaledVector(new Vector3(0, 0, -1), (L + 0.012) * k);
      break;
    }
    case 'close': {
      out.hold = r.mode === 'check' ? 1 - E(u) : 1; out.crane = full * (1 - E(u)); out.tuck = r.mode === 'check' ? 0 : 1; out.free = r.mode === 'check' ? 0 : 1; pose(HOLD.close);
      if (r.mode === 'check') out.torchNear = 1 - E(u); else blend(keys.support, keys.push, E(u / 0.5), out.hand);
      break;
    }
    case 'untuck': out.hold = 1 - E(u); out.crane = 0; out.tuck = 1 - E(u); out.free = 1 - E(u / 0.7); blend(keys.push, keys.pocket, E(u / 0.7), out.hand); pose(HOLD.close); break;
  }
  if (out.round.show) out.round.at.copy(out.hand.at).sub(new Vector3(-0.02, -0.03, 0.06));
  // the torch by the cylinder: left of it and behind, shining on its back face
  out.torchAt.copy(cyl).add(v.set(-0.05, -0.07, 0.05)); out.torchTo.copy(cyl).add(v.set(0, 0, L * 0.5));
  return out;
}
