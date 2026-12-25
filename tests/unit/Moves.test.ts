import { describe, expect, it } from 'vitest';
import { CollisionWorld, type Collider } from '../../src/physics/Collision2D';
import { chooseMove, MOVES } from '../../src/player/locomotion/Moves';
import { PlayerController, type GroundSample, type GroundSampler } from '../../src/player/PlayerController';

const flat: GroundSampler = { sample: (_x, _z, o: GroundSample) => { o.y = 0; o.surface = 'asphalt'; } };
/** a fence across her path (she faces +z), `top` m high, `ahead` m in front */
function fence(top: number, ahead = 0.8): CollisionWorld { const w = new CollisionWorld(); const b: Collider = w.addBox(0, ahead, 3, 0.06, 0, 'fence'); b.top = top; return w; }

describe('moves that play a clip', () => {
  it('Space by a picket or chain-link fence vaults it, lined up on the fence', () => {
    for (const top of [1.2, 1.24]) { const m = chooseMove(fence(top), 0, 0, 0, 1.5, true, false); expect(m?.why).toBe('vault'); expect(m?.over).toBeGreaterThan(top); expect(m?.at).toBeGreaterThan(0.4); expect(m?.at).toBeLessThan(1); }
  });

  it('a privacy fence or a wall is not vaulted: right in front of it Space does nothing, further off it is a plain jump', () => {
    expect(chooseMove(fence(1.88, 0.5), 0, 0, 0, 1.5, true, false)).toBeNull();
    expect(chooseMove(fence(1.88, 1.1), 0, 0, 0, 1.5, true, false)?.why).toBe('jump');
    const wall = new CollisionWorld(); wall.addBox(0, 0.5, 3, 0.1, 0, 'wall'); expect(chooseMove(wall, 0, 0, 0, 1.5, true, false)).toBeNull();
  });

  it('Space in the open: a standing jump walking or still, a leap running; nothing from a crouch', () => {
    const open = new CollisionWorld();
    expect(chooseMove(open, 0, 0, 0, 0, true, false)?.clip).toBe('jump-forward'); expect(chooseMove(open, 0, 0, 0, 1.4, true, false)?.clip).toBe('jump-forward');
    expect(chooseMove(open, 0, 0, 0, 3.2, true, false)?.clip).toBe('run-jump-over'); expect(chooseMove(open, 0, 0, 0, 1, true, true)).toBeNull();
    expect(chooseMove(open, 0, 0, 0, 3.2, false, false)).toBeNull();
  });

  it('running at a beam lower than she stands, she ducks under it by herself (walking, she does not: she crouches with C)', () => {
    const w = new CollisionWorld(); w.addCeiling(0, 1.4, 3, 0.3, 0, 1.4);
    const m = chooseMove(w, 0, 0, 0, 3, false, false); expect(m?.why).toBe('duck'); expect(m?.height).toBeLessThan(1.4);
    expect(chooseMove(w, 0, 0, 0, 1.2, false, false)).toBeNull();
    const high = new CollisionWorld(); high.addCeiling(0, 1.4, 3, 0.3, 0, 2.2); expect(chooseMove(high, 0, 0, 0, 3, false, false)).toBeNull();
  });

  it('while vaulting, the fence does not stop her; otherwise it does', () => {
    for (const over of [0, 1.3]) {
      const p = new PlayerController(fence(1.2, 1), flat); p.teleport(0, 0, Math.PI); p.over = over;
      for (let i = 0; i < 120; i++) p.step(1 / 120, { fwd: 0, right: 0, sprint: false, push: { x: 0, z: 0.02 } });
      if (over) expect(p.z).toBeGreaterThan(2); else expect(p.z).toBeLessThan(1 - p.cfg.radius);
    }
    expect(MOVES.vaultMax).toBeLessThan(1.88);
  });
});
