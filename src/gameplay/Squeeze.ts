/**
 * Squeezing through a gap in a board fence (plan stage 4f; the owner's directive, part 6: "escaping through windows and narrow
 * passages"). Some privacy fences have boards missing (world/Fences.ts FENCE_GAP): a slot of about a third of a metre, too narrow to walk
 * through. "Squeeze through" turns the player side-on and works them through it in about two seconds, clothes dragging on the boards (a
 * noise she can hear close by), the view kept in the head and looking where they are going.
 *
 * She cannot follow: an adult turned sideways needs about the depth of their chest (ANSUR II: about 0.25 m), but she is a big woman and the
 * saw in her hands is wider than the slot. Her paths are planned on the floor, where the slot is a wall (NavGrid), so she goes round the
 * end of the fence, or through a gate, and the gap buys the length of her detour.
 *
 * References: The Last of Us (Naughty Dog; squeezing through gaps as a context action, slow and committed), Resident Evil 2 (2019) and
 * Resident Evil 3 (2020) (narrow gaps the player gets through and Mr. X and Nemesis must go round), Outlast 2 (Red Barrels; crawl spaces
 * and gaps pursuers cannot use), the US Army anthropometric survey ANSUR II (chest depth) for what a body fits through.
 */
import type { LabApp } from '../lab/LabApp';
import type { Gameplay } from './Gameplay';
import { distanceTo } from '../hunt/NavGrid';

type Gap = Gameplay['gaps'] extends Map<string, infer G> ? G : never;

export const SQUEEZE = {
  /** how near a gap must be for it to be offered (m), and to use it */ offer: 5, reach: 1.15,
  /** how long the squeeze takes (s); where it starts and ends, out from the fence (m) */ time: 2.2, stand: 0.55,
  /** the eye a little down and to the side while side-on in the slot (m) */ dip: 0.08,
  /** how loud it is (0..1: cloth and a shoulder on boards) */ loud: 0.22,
};

export interface Squeeze {
  /** the gap being squeezed through now, or null */ readonly busy: Gap | null;
  /** how far the eye is down now (m): HuntHost adds it to the camera when it has the camera */ readonly dip: number;
  /** for sound and the rest: through a gap ('through'), with its id */ onChange?: (what: 'through', id: string) => void;
  frame(dt: number): void;
}

export function createSqueeze(app: LabApp): Squeeze {
  const lab = app.lab, gp = lab.gameplay, play = app.play, offered = new Map<string, Gap>();
  let cur: { g: Gap; start: { x: number; z: number }; from: { x: number; z: number }; to: { x: number; z: number }; t: number; yaw: number; noise: boolean } | null = null;
  let dip = 0, scan = 0, view: string | null = null;
  const normal = (g: Gap): { nx: number; nz: number } => ({ nx: -g.uz, nz: g.ux });
  const clear = (x: number, z: number): boolean => !lab.collision.query(x, z, 0.6).some((c) => c.tag !== 'bush' && distanceTo(c, x, z) < 0.27);
  const side = (g: Gap): number => { const n = normal(g), p = play.player; return Math.sign((p.x - g.x) * n.nx + (p.z - g.z) * n.nz) || 1; };
  const ends = (g: Gap): { from: { x: number; z: number }; to: { x: number; z: number } } => {
    const n = normal(g), k = side(g);
    return { from: { x: g.x + n.nx * SQUEEZE.stand * k, z: g.z + n.nz * SQUEEZE.stand * k }, to: { x: g.x - n.nx * SQUEEZE.stand * k, z: g.z - n.nz * SQUEEZE.stand * k } };
  };
  const label = (g: Gap): string | null => { if (cur) return null; const e = ends(g); return clear(e.to.x, e.to.z) ? 'Squeeze through' : null; };
  const use = (g: Gap): void => {
    if (cur) return; const e = ends(g), a = Math.atan2(e.to.x - e.from.x, e.to.z - e.from.z);
    cur = { g, start: { x: play.player.x, z: play.player.z }, from: e.from, to: e.to, t: 0, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)), noise: false };
    view = app.settings.camera.view; app.settings.camera.view = 'first';
  };

  const api: Squeeze = {
    get busy() { return cur?.g ?? null; },
    get dip() { return dip; },
    frame(dt) {
      const p = play.player;
      scan -= dt;
      if (scan <= 0) {
        scan = 0.5; const near = new Set<string>();
        for (const g of gp.gaps.values()) if (Math.hypot(g.x - p.x, g.z - p.z) < SQUEEZE.offer) near.add(g.id);
        for (const [id] of offered) if (!near.has(id)) { gp.interactions.remove(`squeeze:${id}`); offered.delete(id); }
        for (const id of near) if (!offered.has(id)) { const g = gp.gaps.get(id)!; offered.set(id, g); gp.interactions.add({ id: `squeeze:${id}`, x: g.x, y: g.y + 1.1, z: g.z, reach: SQUEEZE.reach, label: () => label(g), use: () => use(g) }); }
      }
      if (!cur) return;
      const c = cur; c.t = Math.min(1, c.t + dt / SQUEEZE.time); const u = c.t;
      const a = Math.min(1, u / 0.15), b = Math.max(0, (u - 0.15) / 0.85), k = b * b * (3 - 2 * b);      // a step to the slot, then side-on through it
      const x = b <= 0 ? c.start.x + (c.from.x - c.start.x) * a : c.from.x + (c.to.x - c.from.x) * k, z = b <= 0 ? c.start.z + (c.from.z - c.start.z) * a : c.from.z + (c.to.z - c.from.z) * k;
      const turn = Math.min(1, u * 5), yaw = p.yaw + Math.atan2(Math.sin(c.yaw - p.yaw), Math.cos(c.yaw - p.yaw)) * turn;
      dip = SQUEEZE.dip * Math.sin(Math.PI * b);
      p.teleport(x, z, yaw, p.pitch * (1 - turn * 0.6));
      if (!c.noise && b > 0.45) { c.noise = true; gp.sounds.emit('disturb', c.g.x, c.g.z, SQUEEZE.loud, true, 0.9); api.onChange?.('through', c.g.id); }
      if (!app.hunt) { play.grab.slow = 0; play.grab.oy = -dip; }
      if (u >= 1) { cur = null; dip = 0; if (view) app.settings.camera.view = view as typeof app.settings.camera.view; view = null; if (!app.hunt) { play.grab.slow = 1; play.grab.oy = 0; } }
    },
  };
  return api;
}
