/**
 * What she can know, and how she comes to know it (the owner's directive, part 4 "Antagonist AI": vision, hearing, memory; plan stage 3,
 * docs/EXPANSION/STAGE3_PERCEPTION.md). Pure logic: no three.js, no audio. `Hunt` feeds it what her eyes and ears could pick up and acts on
 * what comes out; it never reads the player's real position except through these.
 *
 * Sight, after the human visual field and the stealth games that model it:
 * - the field is split into zones (a human field is about 200 degrees across; near-peripheral vision ends at 30 degrees from the line of gaze,
 *   mid-peripheral at 60, far-peripheral beyond, where motion is still seen well and detail is not): focal within 30 degrees, mid out to 60,
 *   far out to 100, and the far zone only notices someone who moves;
 * - nobody is "seen" in one frame: an awareness level builds while she has a line of sight, fast when near, lit and moving, slowly when far, dark
 *   and still (Dishonored's three-stage meter filling "faster the closer you are", Splinter Cell: Blacklist's near and far view cones with their
 *   own build rates, Thief's crouching and light), and it drains away when the view is lost;
 * - crouching makes a smaller, steadier shape (Blacklist counts how many of the body's bones she can see: fewer when crouched); a torch in the
 *   dark is a light pointed at her;
 * - right next to her she knows anyway (Alien: Isolation casts short rays behind the alien so nobody walks up behind it).
 *
 * Hearing: the sound record (src/gameplay/SoundEvents.ts) says what was made where and how far it carries; through walls it carries less. She
 * does not hear an exact position: people place a sound in front of them to about a degree but to the side only to about 15 degrees, and
 * judge distance poorly, more so through a wall. So what she hears is a guess, and the fainter the sound the worse the guess.
 *
 * Memory: the last place she knows of (and how: seen, heard or only told by the director, who knows the rough area, never the spot, as
 * Alien: Isolation's director does), how sure she is of it (fading), and the places she has already looked (so she does not look twice, and
 * sometimes looks in the wrong room).
 */

const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export const SIGHT = {
  /** half-angles of the zones (rad) and what each passes on */
  focal: 30 * DEG, mid: 60 * DEG, far: 100 * DEG, midGain: 0.55, farGain: 0.22, farNeedsSpeed: 0.5,
  /** awareness gained per second at arm's length in the light; it falls with distance to `edge` of the range */
  near: 3.2, edge: 0.18,
  /** how much the posture and the movement show */
  crouch: 0.45, crouchMoving: 0.62, still: 0.55, walk: 1, run: 1.6,
  /** a lit torch pointing her way in the dark: no darkness hides the one holding it */
  torchFacing: 1.35,
  /** where awareness turns into suspicion and into contact (a sighting) */
  suspicious: 0.3, contact: 1,
  /** how fast it drains when she loses the view (per second), and how fast a sighting stays "fresh" */
  drain: 0.22,
  /** within this she knows someone is there, wherever she looks (m); moving, a little further */
  touch: 1.4, touchMoving: 2.2,
};

export interface SightInput {
  /** metres to the player */ d: number;
  /** angle between her gaze and the player (rad, 0 = straight ahead) */ off: number;
  /** how far she can see now, given the light (m) */ range: number;
  /** 0 standing .. 1 fully crouched */ crouch: number;
  speed: number; sprinting: boolean;
  /** the torch is on and pointing roughly at her (in the dark it gives them away from any distance in range) */ torchAtHer: boolean;
  /** 0 dusk .. 1 blackout */ dark: number;
}

/** How fast she becomes aware of the player per second, if she has a line of sight (0: she cannot notice them from here). */
export function sightRate(i: SightInput): number {
  const S = SIGHT;
  if (i.d < S.touch || (i.d < S.touchMoving && i.speed > 0.4)) return Infinity;
  if (i.d >= i.range) return 0;
  let zone: number;
  if (i.off <= S.focal) zone = 1;
  else if (i.off <= S.mid) zone = S.midGain;
  else if (i.off <= S.far && i.speed > S.farNeedsSpeed) zone = S.farGain;
  else return 0;
  // the further, the slower: a smooth fall from `near` at arm's length to `edge` at the end of the range
  const u = clamp(i.d / i.range, 0, 1), dist = S.edge + (S.near - S.edge) * (1 - u) * (1 - u);
  const moving = i.speed > 0.4, crouched = i.crouch > 0.5;
  const body = crouched ? (moving ? S.crouchMoving : S.crouch) : 1;
  const motion = !moving ? S.still : i.sprinting ? S.run : S.walk;
  const light = i.torchAtHer ? S.torchFacing : 1 - 0.35 * i.dark;
  return dist * zone * body * motion * light;
}

/** Something she heard, as she places it. */
export interface Heard { x: number; z: number; level: number; kind: string; byPlayer: boolean; at: number }

/** How far off her guess of where a sound came from is (m): a faint sound, one off to the side, or one through a wall, is placed badly. */
export function hearingError(level: number, walls: number, side: number): number {
  // the angle error, about 1 degree ahead to about 15 at the side, gives metres at the distance; distance itself is guessed worse
  return clamp((1 - level) * 4.5 + walls * 1.8 + side * 1.5, 0.4, 9);
}

export type KnownBy = 'seen' | 'heard' | 'told' | 'none';

/** What she remembers. Everything fades: confidence halves every `halfLife` seconds. */
export class Memory {
  /** the last place she believes the player was, and where they were heading when she last saw them */
  readonly known = { x: 0, z: 0, dx: 0, dz: 0, at: -1e9, by: 'none' as KnownBy };
  readonly seen = { x: 0, z: 0, at: -1e9 };
  readonly sound = { x: 0, z: 0, at: -1e9, kind: '', level: 0 };
  /** 0..1: how sure she is someone is there */ suspicion = 0;
  /** 0..1: how sure she is of `known` */ confidence = 0;
  /** the places she has already looked, with when */
  readonly searched: Array<{ x: number; z: number; at: number }> = [];
  /** where she is going to look now, if anywhere */ target: { x: number; z: number } | null = null;
  time = 0;
  constructor(readonly halfLife = 14, readonly forgetSearched = 75) {}

  update(dt: number): void {
    this.time += dt; const k = Math.pow(0.5, dt / this.halfLife);
    this.confidence *= k; this.suspicion *= Math.pow(0.5, dt / (this.halfLife * 1.6));
    let j = 0; for (const s of this.searched) if (this.time - s.at < this.forgetSearched) this.searched[j++] = s; this.searched.length = j;
  }
  saw(x: number, z: number, vx: number, vz: number): void {
    const k = this.known; k.x = x; k.z = z; k.at = this.time; k.by = 'seen'; const v = Math.hypot(vx, vz); if (v > 0.3) { k.dx = vx / v; k.dz = vz / v; }
    this.seen.x = x; this.seen.z = z; this.seen.at = this.time; this.confidence = 1; this.suspicion = 1;
  }
  heard(h: Heard): void {
    const s = this.sound; s.x = h.x; s.z = h.z; s.at = this.time; s.kind = h.kind; s.level = h.level;
    this.suspicion = Math.max(this.suspicion, clamp(0.35 + h.level, 0, 1));
    // a sound only moves what she believes when she has nothing better: a fresh sighting outranks a noise
    if (h.byPlayer && (this.known.by !== 'seen' || this.time - this.known.at > 0.1)) { const k = this.known; k.x = h.x; k.z = h.z; k.at = this.time; k.by = 'heard'; k.dx = k.dz = 0; this.confidence = Math.max(this.confidence, 0.35 + 0.5 * h.level); }
  }
  told(x: number, z: number): void { const k = this.known; k.x = x; k.z = z; k.at = this.time; k.by = 'told'; k.dx = k.dz = 0; this.confidence = 0.2; }
  /** seconds since she last knew anything new */ get age(): number { return this.time - this.known.at; }
  looked(x: number, z: number): void { this.searched.push({ x, z, at: this.time }); }
  /** has she already looked here (within `r` m) lately? */
  hasLooked(x: number, z: number, r = 2.2): boolean { return this.searched.some((s) => Math.hypot(s.x - x, s.z - z) < r); }
  forget(): void { this.known.by = 'none'; this.known.at = -1e9; this.seen.at = -1e9; this.sound.at = -1e9; this.suspicion = this.confidence = 0; this.searched.length = 0; this.target = null; }
}

/** The twelve states of her mind, as the directive names them. `Hunt.state` is how her body moves; this is what she is doing. */
export type Mind = 'dormant' | 'wandering' | 'patrol' | 'suspicious' | 'investigating' | 'searching' | 'stalking' | 'pursuing' | 'lostTarget' | 'recovering' | 'attacking' | 'cooldown';
