/**
 * Throwing something to draw her away (plan stage 4c; the owner's directive, part 6 "throwing distractions", test 6 "the player can distract
 * the antagonist with an object"). The small things in the furnished houses (an alarm clock, a picture frame, a kettle, a pot, a candlestick)
 * can be picked up (the use key) and thrown (G) where the player is looking. It flies on a real arc (thrown underarm to overarm, about
 * 9 m/s, gravity 9.81), stops at a wall, and where it lands it makes a noise into the sound record (gameplay/SoundEvents.ts): a crash she
 * hears and goes to look at (hunt/Hunt.ts: a sound she places with an error, then suspicious, then investigating). It is not the player's
 * noise: it tells her where it fell, not where they are.
 *
 * References: Splinter Cell (2002 on; bottles and cans thrown to pull a guard away), The Last of Us (2013; bottles and bricks), Hitman
 * (2016; coins); and the physics of a thrown object: a person throws a small object at 8 to 12 m/s (a casual overarm throw), so 8.5 m/s at
 * about 15 degrees above the view carries 6 to 12 m on level ground, a room or two or across a garden.
 */
import { Object3D, Vector3 } from 'three';
import type { LabApp } from '../lab/LabApp';
import { THROWABLE, type Pickable } from '../world/interiors/Furnisher';

export const THROW = {
  /** launch speed (m/s) and how far above the view it leaves (rad) */ speed: 8.5, lift: 0.26,
  /** how near a small thing must be to be offered (m) */ offer: 2.2, reach: 1.3,
  /** of its speed along the floor, what is left after striking a wall (a small hard thing against plaster keeps little: it drops near the wall) */ rebound: 0.12,
  /** the noise where it lands, by what it is (0..1) and as which kind */
  loud: { standing_picture_frame_01: 1, vintage_electric_kettle: 0.9, pot_enamel_01: 0.95, alarm_clock_01: 0.75, wooden_candlestick: 0.65 } as Record<string, number>,
  breaks: new Set(['standing_picture_frame_01']),
  key: 'KeyG',
};

export interface Throwing {
  /** what the player has in hand (a model name), or null */ readonly holding: string | null;
  /** for sound: as it leaves the hand, and where it lands (world), how loud */
  onThrow?: (model: string) => void;
  onLand?: (model: string, x: number, y: number, z: number, loud: number) => void;
  /** per played frame, with the keys pressed (GameplayHost); `held`: the player is held (nothing can be thrown) */
  frame(dt: number, pressed: readonly string[], n: number, held: boolean): void;
}

interface Flying { obj: Object3D; model: string; pos: Vector3; vel: Vector3; spin: Vector3; t: number; /** where it first struck a wall: the crash is heard there */ hit?: { x: number; y: number; z: number } }

export function createThrowing(app: LabApp): Throwing | null {
  const lab = app.lab, gp = lab.gameplay, furnisher = lab.furnisher; if (!furnisher) return null;
  const offered = new Map<string, Pickable>(), lying: Pickable[] = [], flying: Flying[] = [];
  let hand: { model: string; obj: Object3D } | null = null, scan = 0, n = 0;
  const WALLS = new Set(['wall', 'house', 'door', 'garage', 'furniture-tall', 'tree', 'car', 'fence']);
  const at = new Vector3(), dir = new Vector3();
  const pick = (p: Pickable): void => {
    if (hand) return; const fromHouse = furnisher.take(p); const i = lying.indexOf(p); if (i >= 0) lying.splice(i, 1);
    const obj = fromHouse ?? p.obj; obj.removeFromParent(); hand = { model: p.model, obj };
    gp.interactions.remove(`take:${p.id}`); offered.delete(`take:${p.id}`);
    gp.onNote?.(`${cap(THROWABLE[p.model] ?? 'it')} in hand. G to throw.`);
  };
  const offer = (p: Pickable): void => {
    const id = `take:${p.id}`; if (offered.has(id)) return; offered.set(id, p); p.obj.getWorldPosition(at);
    const where = { x: at.x, y: at.y + 0.1, z: at.z };
    gp.interactions.add({ id, ...where, reach: THROW.reach, label: () => (hand ? null : 'Pick up'), use: () => pick(p) });
  };
  const land = (f: Flying): void => {
    const loud = THROW.loud[f.model] ?? 0.7, kind = THROW.breaks.has(f.model) ? 'break' : 'throw', s = f.hit ?? f.pos;   // struck against a wall, the crash is there (as a bottle in The Last of Us shatters where it hits)
    gp.sounds.emit(kind, s.x, s.z, loud, false, 0.6, 'thrown');                                    // where it struck or fell, not where the player is
    api.onLand?.(f.model, s.x, s.y, s.z, loud);
    if (f.model === 'standing_picture_frame_01') app.glass?.scatter(f.pos.x, lab.groundY(f.pos.x, f.pos.z), f.pos.z);   // its glass breaks and stays where it fell (BrokenGlass)
    f.obj.rotation.set(Math.PI / 2 * (Math.random() < 0.5 ? 1 : 0), Math.random() * Math.PI * 2, 0);   // on its side or upright, any way round
    lying.push({ id: `lying${n++}`, model: f.model, obj: f.obj });
  };
  const api: Throwing = {
    get holding() { return hand?.model ?? null; },
    frame(dt, pressed, count, held) {
      const p = app.play.player;
      scan -= dt;
      if (scan <= 0) {
        scan = 0.4; const near = [...furnisher.pickables(p.x, p.z, THROW.offer), ...lying.filter((l) => { l.obj.getWorldPosition(at); return Math.hypot(at.x - p.x, at.z - p.z) < THROW.offer; })];
        const keep = new Set(near.map((q) => `take:${q.id}`)); for (const [id] of offered) if (!keep.has(id)) { gp.interactions.remove(id); offered.delete(id); }
        for (const q of near) offer(q);
      }
      if (hand && !held) for (let i = 0; i < count; i++) if (pressed[i] === THROW.key) {
        const cam = lab.camera; cam.getWorldDirection(dir); const h = Math.hypot(dir.x, dir.z) || 1, up = Math.min(1.2, Math.atan2(dir.y, h) + THROW.lift);
        const o = hand.obj; cam.getWorldPosition(at); o.position.set(at.x + (dir.x / h) * 0.4, at.y - 0.15, at.z + (dir.z / h) * 0.4); lab.scene.add(o);
        flying.push({ obj: o, model: hand.model, pos: o.position.clone(), vel: new Vector3((dir.x / h) * Math.cos(up) * THROW.speed, Math.sin(up) * THROW.speed, (dir.z / h) * Math.cos(up) * THROW.speed), spin: new Vector3(Math.random() * 9 - 4.5, Math.random() * 9 - 4.5, Math.random() * 9 - 4.5), t: 0 });
        api.onThrow?.(hand.model); hand = null; break;
      }
      for (let k = flying.length - 1; k >= 0; k--) {
        const f = flying[k]!; f.t += dt; f.vel.y -= 9.81 * dt;
        const dx = f.vel.x * dt, dz = f.vel.z * dt, d = Math.hypot(dx, dz);
        if (d > 1e-5) { const hit = lab.collision.raycast(f.pos.x, f.pos.z, dx / d, dz / d, d + 0.08, WALLS); if (hit < d + 0.08) { f.hit ??= { x: f.pos.x + (dx / d) * hit, y: f.pos.y, z: f.pos.z + (dz / d) * hit }; f.vel.x *= -THROW.rebound; f.vel.z *= -THROW.rebound; f.vel.y = Math.min(f.vel.y, 0); f.spin.multiplyScalar(0.4); } }   // a wall: it loses its speed against it and drops close by
        f.pos.x += f.vel.x * dt; f.pos.y += f.vel.y * dt; f.pos.z += f.vel.z * dt;
        f.obj.position.copy(f.pos); f.obj.rotation.x += f.spin.x * dt; f.obj.rotation.y += f.spin.y * dt; f.obj.rotation.z += f.spin.z * dt;
        const g = lab.groundY(f.pos.x, f.pos.z);
        if (f.pos.y <= g || f.t > 4) { f.pos.y = g; f.obj.position.copy(f.pos); flying.splice(k, 1); land(f); }
      }
    },
  };
  return api;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
