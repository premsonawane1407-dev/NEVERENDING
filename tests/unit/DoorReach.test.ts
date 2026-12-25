import { describe, expect, it } from 'vitest';
import { DOOR_REACH, DoorReach, type DoorLike } from '../../src/player/locomotion/DoorReach';

/** a door hinged at the origin, latch edge toward +x when shut, swinging toward +z by `angle` */
const door = (angle: number): DoorLike & { angle: number } => ({ angle, spec: { hx: 0, hz: 0, width: 0.85, thick: 0.04, y: 0 }, get dir() { return this.angle; } });

describe('her free hand on a door', () => {
  it('goes out to the handle in about a third of a second, stays on it, then comes back', () => {
    const d = door(0), r = new DoorReach(), sh = { x: 0.75, y: 1.4, z: -0.45 }; r.start(d, 0.75, -0.6, false);
    r.update(0.01, sh); expect(r.weight).toBeLessThan(0.05);
    r.update(DOOR_REACH.reach, sh); expect(r.weight).toBeCloseTo(1, 2);
    expect(r.target.x).toBeCloseTo(0.85 * DOOR_REACH.along, 3); expect(r.target.y).toBeCloseTo(DOOR_REACH.height, 3); expect(r.target.z).toBeLessThan(0);   // on her side of the leaf
    r.update(DOOR_REACH.hold + DOOR_REACH.back, sh); expect(r.active).toBe(false); expect(r.weight).toBe(0);
  });
  it('follows the leaf as it swings away, and lets go once it is out of reach', () => {
    const d = door(0), r = new DoorReach(), sh = { x: 0.6, y: 1.35, z: -0.3 }; r.start(d, 0.6, -0.45, false); r.update(DOOR_REACH.reach, sh);
    d.angle = 0.4; r.update(0.05, sh); expect(r.target.z).toBeGreaterThan(0.2); expect(r.weight).toBeGreaterThan(0.5);
    d.angle = 1.6; r.update(0.05, sh); const at = { ...r.target }; expect(r.weight).toBeGreaterThan(0.9);   // it lets go smoothly, from where it left the door
    r.update(DOOR_REACH.back * 0.5, sh); expect(r.weight).toBeLessThan(0.7); expect(r.target).toEqual(at); r.update(DOOR_REACH.back * 0.6, sh); expect(r.active).toBe(false);
  });
  it('a try at a locked door is shorter', () => {
    const r = new DoorReach(), sh = { x: 0.75, y: 1.4, z: -0.45 }; r.start(door(0), 0.75, -0.6, true);
    r.update(DOOR_REACH.reach + DOOR_REACH.tryHold + DOOR_REACH.back + 0.01, sh); expect(r.active).toBe(false);
  });
});

import { standPoint } from '../../src/player/locomotion/DoorReach';
describe('where she stands to open a door', () => {
  it('is on her side of the shut leaf, an arm off it, in front of the handle', () => {
    const d = door(0);
    const k = 0.85 * DOOR_REACH.along, a = standPoint(d, 0.5, -1.4, 0); expect(a.z).toBeCloseTo(-DOOR_REACH.standOff, 3);
    expect(a.x).toBeCloseTo(k - DOOR_REACH.shoulder, 3);                                                     // facing +z her left is +x: her middle a shoulder's width right of the handle
    const b = standPoint(d, 0.5, 1.4, 0); expect(b.z).toBeCloseTo(DOOR_REACH.standOff, 3); expect(b.x).toBeCloseTo(k + DOOR_REACH.shoulder, 3);
  });
});
