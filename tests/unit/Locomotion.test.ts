import { describe, expect, it } from 'vitest';
import { PlayerController, type GroundSample, type GroundSampler } from '../../src/player/PlayerController';
import { CollisionWorld } from '../../src/physics/Collision2D';
import { LOCO, Locomotion, wishFromKeys, wrapAngle, type Wish } from '../../src/player/locomotion/Locomotion';

const DT = 1 / 120, DEG = Math.PI / 180;
const flat: GroundSampler = { sample: (_x, _z, o: GroundSample) => { o.y = 0; o.surface = 'asphalt'; } };

/** a body and its locomotion, driven the way PlayMode drives them in third person */
function rig(heading = 0): { p: PlayerController; l: Locomotion; go: (seconds: number, fwd: number, right: number, sprint?: boolean, each?: () => void) => void } {
  const p = new PlayerController(new CollisionWorld(), flat); p.teleport(0, 0, wrapAngle(heading + Math.PI), 0);
  const l = new Locomotion(); l.reset(heading);
  const w: Wish = { x: 0, z: 0, sprint: false, focus: false, viewYaw: p.yaw }, b = { vx: 0, vz: 0, speed: 0, sprinting: false };
  const go = (seconds: number, fwd: number, right: number, sprint = false, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      wishFromKeys(fwd, right, p.yaw, w); w.sprint = sprint; w.viewYaw = p.yaw; b.vx = p.vx; b.vz = p.vz; b.speed = p.speed; b.sprinting = p.sprinting;
      const d = l.step(DT, w, b); p.step(DT, { fwd, right, sprint, world: d }); each?.();
    }
  };
  return { p, l, go };
}

describe('third-person locomotion (free mode)', () => {
  it('W walks her the way the camera looks, facing where she goes', () => {
    const { p, l, go } = rig(0); go(2, 1, 0);
    expect(p.speed).toBeGreaterThan(1.4); expect(Math.abs(wrapAngle(Math.atan2(p.vx, p.vz) - l.heading))).toBeLessThan(2 * DEG);
    expect(Math.abs(wrapAngle(l.heading - (p.yaw + Math.PI)))).toBeLessThan(2 * DEG);
  });

  it('a start shifts her weight first: no movement in the first few hundredths of a second', () => {
    const { p, go } = rig(0); go(LOCO.startDelay * 0.8, 1, 0); expect(p.speed).toBeLessThan(0.01);
    go(0.5, 1, 0); expect(p.speed).toBeGreaterThan(1);
  });

  it('S from standing is a turn on the spot: she comes round before she walks toward the camera, never backs away', () => {
    const { p, l, go } = rig(0); let moved = 0, phases = new Set<string>();
    go(0.3, -1, 0, false, () => { moved = Math.max(moved, Math.hypot(p.x, p.z)); phases.add(l.phase); });
    expect(phases.has('turn')).toBe(true); expect(moved).toBeLessThan(0.08);                        // still on the spot after 0.3 s
    go(1.2, -1, 0); expect(Math.abs(wrapAngle(l.heading - p.yaw))).toBeLessThan(5 * DEG);            // facing the camera
    expect(p.vx * Math.sin(l.heading) + p.vz * Math.cos(l.heading)).toBeGreaterThan(1);               // and walking forwards, at it
  });

  it('a 180 degree turn on the spot takes about a second, as people take it', () => {
    const { l, go } = rig(0); let t = 0; while (Math.abs(wrapAngle(l.heading - Math.PI)) > 5 * DEG && t < 3) { go(DT, -1, 0); t += DT; }
    expect(t).toBeGreaterThan(0.6); expect(t).toBeLessThan(1.3);
  });

  it('turns are limited by grip: speed x turn rate stays under the sideways acceleration the feet have', () => {
    const { p, l, go } = rig(0); go(2, 1, 0, true); let worst = 0;
    go(1.5, 0, 1, true, () => { worst = Math.max(worst, Math.abs(l.turnRate) * p.speed); });
    expect(worst).toBeLessThan(LOCO.lateral * 1.15);
  });

  it('she slows into a sharp turn and picks the speed up again after it', () => {
    const { p, go } = rig(0); go(2.5, 1, 0, true); const fast = p.speed; let least = fast;
    go(0.8, 0, 1, true, () => { least = Math.min(least, p.speed); }); go(1.5, 0, 1, true);
    expect(least).toBeLessThan(fast * 0.85); expect(p.speed).toBeGreaterThan(fast * 0.9);
  });

  it('the body never travels much off the way it faces (no sideways skating)', () => {
    const { p, l, go } = rig(0); let worst = 0;
    const check = (): void => { if (p.speed > 0.6) worst = Math.max(worst, Math.abs(wrapAngle(Math.atan2(p.vx, p.vz) - l.heading))); };
    go(1.5, 1, 0, false, check); go(1.2, 1, 1, false, check); go(1.5, 0, -1, true, check); go(1, 1, 0, true, check);
    expect(worst).toBeLessThan(25 * DEG);
  });

  it('a sprint reversed is a plant and pivot: she brakes hard, turns on the spot when slow, and runs back the other way', () => {
    const { p, l, go } = rig(0); go(3, 1, 0, true); expect(p.speed).toBeGreaterThan(3);
    const seen: string[] = []; let slowest = 9;
    go(1.6, -1, 0, true, () => { if (seen[seen.length - 1] !== l.phase) seen.push(l.phase); slowest = Math.min(slowest, p.speed); });
    expect(seen).toContain('pivot'); expect(slowest).toBeLessThan(LOCO.plantSpeed + 0.2);
    go(1.5, -1, 0, true); expect(p.speed).toBeGreaterThan(2.8); expect(Math.abs(wrapAngle(l.heading - p.yaw))).toBeLessThan(10 * DEG);
  });

  it('letting go of a sprint is a stop over two or three steps; of a walk, about one', () => {
    const stopTime = (sprint: boolean): number => { const { p, go } = rig(0); go(3, 1, 0, sprint); let t = 0; while (p.speed > 0.1 && t < 3) { go(DT, 0, 0); t += DT; } return t; };
    const walk = stopTime(false), run = stopTime(true);
    expect(walk).toBeGreaterThan(0.15); expect(walk).toBeLessThan(0.4);
    expect(run).toBeGreaterThan(0.55); expect(run).toBeLessThan(1.1);
  });

  it('turning the camera while she stands does not turn her: the camera can come round to her face', () => {
    const { p, l, go } = rig(0); const h = l.heading; p.look(-1430, 0);                              // ~180 degrees of mouse
    go(1, 0, 0); expect(Math.abs(wrapAngle(l.heading - h))).toBeLessThan(1e-6);
  });

  it('holding the focus button keeps her facing the view and she backs away instead of turning', () => {
    const { p, l } = rig(0); const w: Wish = { x: 0, z: 0, sprint: false, focus: true, viewYaw: p.yaw }, b = { vx: 0, vz: 0, speed: 0, sprinting: false };
    for (let i = 0; i < 240; i++) { wishFromKeys(-1, 0, p.yaw, w); b.vx = p.vx; b.vz = p.vz; b.speed = p.speed; b.sprinting = false; const d = l.step(DT, w, b); expect(d).toBeNull(); p.step(DT, { fwd: -1, right: 0, sprint: false, world: d }); l.afterFocus(DT, p.yaw, { vx: p.vx, vz: p.vz, speed: p.speed, sprinting: false }); }
    expect(l.backwards).toBe(true); expect(Math.abs(wrapAngle(l.heading - (p.yaw + Math.PI)))).toBeLessThan(10 * DEG);
  });

  it('crouched she moves at a crouched walk, shift is a fast crouch, and held on she comes up into a run', () => {
    const { p, l, go } = rig(0); l.crouching = true; go(2, 1, 0);
    expect(p.speed).toBeGreaterThan(0.8); expect(p.speed).toBeLessThan(0.9); expect(l.crouch.state).toBe('CROUCH_WALK');
    go(0.8, 1, 0, true); expect(l.crouching).toBe(true); expect(p.speed).toBeGreaterThan(1.6); expect(p.speed).toBeLessThan(1.75); expect(l.crouch.state).toBe('CROUCH_FAST');
    go(1.5, 1, 0, true); expect(l.crouching).toBe(false); expect(p.speed).toBeGreaterThan(2.5);
  });
});
