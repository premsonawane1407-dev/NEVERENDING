/**
 * Drawers that open (the owner's audio brief of 2026-12-26, "Player interaction sounds": opening drawers, searching cabinets). A chest of
 * drawers in a bedroom has its drawers cut out of the merged model (world/interiors/Furnisher.ts splitDrawers), and each one can be pulled
 * out and pushed shut with the use key. Pulled out, it slides on its wooden runners about two thirds of its depth in a little over half a
 * second, slowing at the end of its travel (the hand stops it); pushed, it slides back and knocks home against the carcass. Both are heard
 * (recorded: an old, heavy, deep wooden drawer, Freesound 452614, CC0) and both are a small noise she can hear from the next room.
 *
 * The drawers are empty: an abandoned house has been gone through before you. Opening one is still worth the time in the games this
 * follows: Resident Evil 7 and Village (drawers and cabinets that open, most of them empty), Outlast 2 and Visage (searching makes you
 * listen while you do it), Amnesia: The Bunker (drawers opened by hand, noisily).
 */
import type { LabApp } from '../lab/LabApp';
import type { Drawer } from '../world/interiors/Furnisher';
import { DRAWER_OUT } from '../world/interiors/Furnisher';

export const DRAWER = {
  /** how near a drawer must be to be offered (m), and to use it */ offer: 5, reach: 1.25,
  /** how long the pull and the push take (s); the push knocks home at its end */ open: 0.6, close: 0.5,
  /** how loud each is to her (0..1) */ loud: 0.16,
};
export type DrawerSound = 'open' | 'close';

export interface Drawers {
  /** for sound: a drawer pulled out or pushed shut, where its front is */ onChange?: (what: DrawerSound, x: number, y: number, z: number) => void;
  /** the drawers moving now (tests) */ readonly moving: number;
  frame(dt: number): void;
}

/**
 * How far out a drawer is (0 shut .. 1 fully out) at `u` of its move: pulled, fast and then slowed by the hand at the end of its runners;
 * pushed, gathering speed all the way and stopping dead against the carcass (that is the knock home).
 */
export function drawerAt(u: number, opening: boolean): number { const t = Math.max(0, Math.min(1, u)); return opening ? 1 - (1 - t) ** 2.4 : 1 - t ** 1.7; }

export function createDrawers(app: LabApp): Drawers | null {
  const lab = app.lab, gp = lab.gameplay, furnisher = lab.furnisher; if (!furnisher) return null;
  const offered = new Map<string, Drawer>(), moving = new Map<Drawer, { t: number; opening: boolean }>(); let scan = 0;
  const open = (d: Drawer): boolean => d.out > 0.02;
  const use = (d: Drawer): void => {
    if (moving.has(d)) return; const opening = !open(d); moving.set(d, { t: 0, opening });
    const x = d.x + d.nx * d.out, z = d.z + d.nz * d.out;
    gp.sounds.emit('disturb', x, z, DRAWER.loud, true, 0.5); api.onChange?.(opening ? 'open' : 'close', x, d.y, z);
  };
  const api: Drawers = {
    get moving() { return moving.size; },
    frame(dt) {
      const p = app.play.player;
      if ((scan -= dt) <= 0) {
        scan = 0.5; const near = new Set<string>();
        for (const d of furnisher.drawers(p.x, p.z, DRAWER.offer)) { near.add(d.id); if (!offered.has(d.id)) { offered.set(d.id, d); gp.interactions.add({ id: `drawer:${d.id}`, x: d.x + d.nx * 0.15, y: d.y, z: d.z + d.nz * 0.15, reach: DRAWER.reach, label: () => (moving.has(d) ? null : open(d) ? 'Close the drawer' : 'Open the drawer'), use: () => use(d) }); } }
        for (const [id, d] of offered) if (!near.has(id)) { gp.interactions.remove(`drawer:${id}`); offered.delete(id); moving.delete(d); }
      }
      for (const [d, m] of moving) {
        m.t += dt / (m.opening ? DRAWER.open : DRAWER.close); const full = d.depth * DRAWER_OUT;
        furnisher.pull(d, full * drawerAt(m.t, m.opening));
        if (m.t >= 1) { furnisher.pull(d, m.opening ? full : 0); moving.delete(d); }
      }
    },
  };
  return api;
}
