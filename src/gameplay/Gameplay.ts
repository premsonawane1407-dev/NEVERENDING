/**
 * The world's interactive layer (stage 1 of docs/EXPANSION/PLAN.md): doors that open, the floors inside houses, the things a button press
 * can mean, the noises they make (for hearing: SoundEvents) and what the player changed (WorldState). The city's streets hand their doors,
 * floors and handles over as they stream in (Lab.cityUnitLoaded) and take them back when they go. No three.js beyond what the doors' own
 * meshes need: positions and rules.
 */
import type { Collider, CollisionWorld } from '../physics/Collision2D';
import type { Unit } from '../city/RoadMesh';
import type { DoorSet } from '../world/interiors/DoorMesh';
import type { Body, Door, DoorEvent, DoorSound } from '../world/interiors/Door';
import { Floors, type FloorRect } from './Floors';
import { Interactions, REACH, type Interactable } from './Interaction';
import { SoundEvents } from './SoundEvents';
import { WorldState } from './WorldState';

export interface DoorRec { door: Door; set: DoorSet; col: Collider | null; item: Interactable; /** who moved it last ('player' when unset) */ by?: 'her' | 'story' }
interface UnitRec { doors: DoorRec[]; floors: FloorRect[]; knobs: string[] }

export interface Actor { x: number; y: number; z: number; /** the view's heading, atan2(dz, dx) */ look: number; r: number }

export class Gameplay {
  readonly sounds = new SoundEvents();
  readonly interactions = new Interactions();
  readonly floors = new Floors();
  readonly state = new WorldState();
  private readonly units = new Map<Unit, UnitRec>();
  private readonly sets = new Set<DoorSet>();
  /** every door loaded now, by id */ readonly doors = new Map<string, DoorRec>();
  /** a door made a noise (the audio side plays it): world position of the door's middle */
  onDoorSound: ((sound: DoorSound, loud: number, outer: boolean, x: number, y: number, z: number) => void) | null = null;
  /** the player used a door (open, close or tried locked): its id and where its handle is (world), for a hand reaching to it */ onDoorUse: ((id: string, x: number, y: number, z: number, opening: boolean) => void) | null = null;
  /** a short caption for the player ("Locked") */ onNote: ((text: string) => void) | null = null;
  private readonly box = { cx: 0, cz: 0, hx: 0, hz: 0, rot: 0 }; private readonly c = { x: 0, z: 0 };
  /** something is held up to examine (src/gameplay/Examine): the player stands still while it is */
  examining = false;
  /** the player (and later her) as circles, for doors that must not swing through anyone */
  readonly bodies: Body[] = [];
  /** her body, while she is out there (hunt/HuntHost.ts): doors stop against her, and one slammed into her hits her */
  her: Body | null = null;
  /** the player is in a hurry (running): a door they shut is slammed, not eased to */
  hurry = false;
  /**
   * Doors with something pushed against them (gameplay/Barricade.ts): the piece stands in the leaf's swing as a body it cannot pass, and
   * she has to shove it (`shoves` left) before the door gives. `onForced` is told each shove and when it gives.
   */
  readonly blocks = new Map<string, { body: Body; shoves: number; nx: number; nz: number }>();
  onForced?: (id: string, gave: boolean) => void;
  /** gaps in board fences on the streets loaded now (gameplay/Squeeze.ts) */
  readonly gaps = new Map<string, NonNullable<Unit['gaps']>[number]>();
  /** a door swung hard into her: its id and how fast it was going (rad/s) */
  /**
   * A door leaf swung hard into her: `speed` its turn (rad/s); `push` the way it pushes her (unit, level: from the leaf toward her), how fast the leaf
   * moved where it met her (m/s), how far that is from the hinge, the leaf's width (m) and whether it is an outside door.
   */
  onHitHer?: (id: string, speed: number, push: { dx: number; dz: number; edge: number; r: number; width: number; outer: boolean }) => void;

  constructor(private readonly collision: CollisionWorld) {}

  unitLoaded(u: Unit): void {
    for (const g of u.gaps ?? []) this.gaps.set(g.id, g);
    if (!u.doors && !u.floors?.length && !u.knobs?.length) return;
    const rec: UnitRec = { doors: [], floors: [], knobs: [] };
    for (const f of u.floors ?? []) rec.floors.push(this.floors.add(f));
    if (u.doors) {
      const set = u.doors; this.sets.add(set);
      for (const door of set.doors) {
        const s = this.state.door(door.spec.id); if (s) { door.angle = door.target = s.angle; door.locked = s.locked; door.dirty = true; }
        const h = door.handle({ x: 0, z: 0 });
        const item: Interactable = { id: door.spec.id, x: h.x, y: door.spec.y + 1.0, z: h.z, reach: REACH, label: () => (door.locked ? 'Locked' : door.target > 0 ? 'Close' : 'Open'), use: () => this.useDoor(r) };
        const r: DoorRec = { door, set, col: null, item }; this.place(r); this.interactions.add(item); this.doors.set(door.spec.id, r); rec.doors.push(r);
      }
      set.sync(true);
    }
    for (const k of u.knobs ?? []) {
      this.interactions.add({ id: k.id, x: k.x, y: k.y, z: k.z, reach: REACH * 0.85, label: () => 'Locked', use: () => { this.sounds.emit('rattle', k.x, k.z, 0.45, true); this.onDoorSound?.('rattle', 0.45, true, k.x, k.y, k.z); this.onNote?.('Locked'); } });
      rec.knobs.push(k.id);
    }
    this.units.set(u, rec);
  }
  unitUnloaded(u: Unit): void {
    for (const g of u.gaps ?? []) this.gaps.delete(g.id);
    const rec = this.units.get(u); if (!rec) return; this.units.delete(u);
    for (const f of rec.floors) this.floors.remove(f);
    for (const r of rec.doors) { this.state.setDoor(r.door.spec.id, { angle: r.door.target > 0 ? r.door.target : r.door.angle, locked: r.door.locked }); if (r.col) { this.byCol.delete(r.col); this.collision.remove(r.col); } this.interactions.remove(r.item.id); this.doors.delete(r.door.spec.id); this.sets.delete(r.set); }
    for (const id of rec.knobs) this.interactions.remove(id);
  }

  private place(r: DoorRec): void { if (r.col) { this.byCol.delete(r.col); this.collision.remove(r.col); } const b = r.door.box(this.box); r.col = this.collision.addBox(b.cx, b.cz, b.hx, b.hz, b.rot, 'door'); this.byCol.set(r.col, r); }
  private readonly byCol = new Map<Collider, DoorRec>();

  /** A shut door leaf someone can get through by opening it (not locked): for her paths (hunt/NavGrid.ts `pass`). An open one stands where it stands. */
  passable(c: Collider): boolean { const r = this.byCol.get(c); return !!r && !r.door.locked && !r.door.open; }
  /**
   * Her hand on a door (hunt/Hunt.ts): the nearest door whose leaf is within `reach` of a point a step ahead of (x, z) on `heading`, if it is
   * shut: opened (with its sound, which the player and the sound record get) or found locked. 'none' when there is no shut door there.
   */
  openAhead(x: number, z: number, heading: number, reach = 0.9): 'none' | 'opening' | 'locked' | 'forcing' {
    const ax = x + Math.sin(heading) * 0.6, az = z + Math.cos(heading) * 0.6; let best: DoorRec | null = null, bd = reach;
    for (const r of this.doors.values()) { if (r.door.open && !this.blocks.has(r.door.spec.id)) continue; const m = r.door.centre(this.c), d = Math.hypot(m.x - ax, m.z - az); if (d < bd) { bd = d; best = r; } }
    if (!best) return 'none'; if (best.door.locked) return 'locked';
    const blk = this.blocks.get(best.door.spec.id);
    if (blk) {                                                                                  // something against it: she throws her weight at it, and it gives a little each time
      best.by = 'her'; if (best.door.target <= 0) best.door.use(); blk.shoves--; blk.body.x += blk.nx * 0.12; blk.body.z += blk.nz * 0.12;
      const m = best.door.centre(this.c); this.sounds.emit('slam', m.x, m.z, 0.85, false, 0.4, 'her'); this.onDoorSound?.('slam', 0.85, best.door.spec.outer, m.x, best.door.spec.y + 1.0, m.z);
      const gave = blk.shoves <= 0; if (gave) this.blocks.delete(best.door.spec.id); this.onForced?.(best.door.spec.id, gave);
      return gave ? 'opening' : 'forcing';
    }
    best.by = 'her'; const e = best.door.use(); if (e) this.noise(e, false, 'her'); this.state.setDoor(best.door.spec.id, { angle: best.door.target, locked: best.door.locked }); return 'opening';
  }
  private useDoor(r: DoorRec): void {
    const opening = r.door.target <= 0 && !r.door.locked, h = r.door.handle(this.c); this.onDoorUse?.(r.door.spec.id, h.x, r.door.spec.y + 1.0, h.z, opening);
    delete r.by; const slam = this.hurry && r.door.target > 0 && !r.door.locked; const e = slam ? r.door.slam() : r.door.use();   // running, a door is thrown shut if (r.door.locked) this.onNote?.('Locked');
    if (e) this.noise(e);
    this.state.setDoor(r.door.spec.id, { angle: r.door.target, locked: r.door.locked });
  }
  /** `byPlayer`: the player's hand (or their push) moved it; false when she or the story did */
  private noise(e: DoorEvent, byPlayer = true, source?: string): void {
    const d = e.door, m = d.centre(this.c), kind = e.sound === 'slam' ? 'slam' : e.sound === 'rattle' ? 'rattle' : 'door';
    this.sounds.emit(kind, m.x, m.z, e.loud, byPlayer, 0.3, source); this.onDoorSound?.(e.sound, e.loud, d.spec.outer, m.x, d.spec.y + 1.0, m.z);
  }

  /** A door swinging by itself, slowly (the story: a door eased open from the far side). False when there is no such door or it is locked. */
  drift(id: string, to: number, secs = 3): boolean {
    const r = this.doors.get(id); if (!r || r.door.locked) return false; r.by = 'story'; const e = r.door.drift(to, secs); if (e) this.noise(e, false);
    this.state.setDoor(id, { angle: r.door.target, locked: r.door.locked }); return true;
  }
  /** Put a door at an angle at once and silently (only for a door nobody can see). */
  setDoor(id: string, angle: number): boolean { const r = this.doors.get(id); if (!r) return false; r.door.set(angle); this.place(r); this.state.setDoor(id, { angle, locked: r.door.locked }); return true; }

  /** The bodies a door's leaf meets: anyone, and whatever is pushed against it. */
  private withBlock(list: Body[], id: string): Body[] { const b = this.blocks.get(id); return b ? [...list, b.body] : list; }
  /** where along a leaf it met someone, and which way it pushes them: away from the leaf, on their side of it */
  private pushOf(door: { dir: number; hitSpeed: number; spec: { hx: number; hz: number; width: number; outer?: boolean } }, b: Body): { dx: number; dz: number; edge: number; r: number; width: number; outer: boolean } {
    const ux = Math.cos(door.dir), uz = Math.sin(door.dir), rx = b.x - door.spec.hx, rz = b.z - door.spec.hz, w = door.spec.width;
    const t = Math.max(0.05, Math.min(w, rx * ux + rz * uz)); let px = rx - ux * t, pz = rz - uz * t; const L = Math.hypot(px, pz) || 1; px /= L; pz /= L;
    return { dx: px, dz: pz, edge: door.hitSpeed * t, r: t, width: w, outer: !!door.spec.outer };
  }
  /** The use button: true when something was in reach. */
  use(): boolean { return this.interactions.use(); }

  /** Per frame: doors swing, their collision follows; the sound record ages; what the player is facing is picked. */
  frame(dt: number, player: Actor | null): void {
    this.sounds.update(dt);
    if (player) { if (!this.bodies.length) this.bodies.push({ x: 0, z: 0, r: 0.3 }); const b = this.bodies[0]!; b.x = player.x; b.z = player.z; b.r = player.r; }
    this.bodies.length = Math.min(this.bodies.length, 1); if (this.her && this.bodies.length) this.bodies.push(this.her);
    for (const r of this.doors.values()) {
      const list = this.withBlock(r.door.target > 0 ? this.bodies.slice(0, 1) : this.bodies, r.door.spec.id), was = r.door.angle, e = r.door.update(dt, list); if (e) this.noise(e, !r.by, r.by);   // she stops a door shutting on her; one opening swings past her
      if (r.door.hit >= 0 && this.her && list[r.door.hit] === this.her) { this.onHitHer?.(r.door.spec.id, r.door.hitSpeed, this.pushOf(r.door, this.her)); this.sounds.emit('slam', this.her.x, this.her.z, 0.8, true); }
      if (r.door.angle !== was) this.place(r);
    }
    for (const s of this.sets) s.sync();
    if (player) this.interactions.pick(player.x, player.y, player.z, player.look); else this.interactions.focus = null;
  }

  /** The ground at (x, z): a house's floor or step when there is one under the feet, else `terrain` (what the terrain says). */
  ground(x: number, z: number, terrain: number): { y: number; surface: FloorRect['surface'] } | null { return this.floors.at(x, z, terrain); }
}
