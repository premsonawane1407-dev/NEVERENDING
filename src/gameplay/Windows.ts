/**
 * Escaping through a window (plan stage 4e; the owner's directive, part 6: "escaping through windows and narrow passages"). A ground-floor
 * window of a walk-in house can be opened, from inside or out: its lower sash slides up behind the upper one, a dry scrape of wood on
 * wood that carries through the house (the sound record). An open window can then be climbed through: hands on the sill, one leg over,
 * head down under the raised sash, out and onto the ground, about two seconds and a thump she can hear.
 *
 * She does not follow through it. The opening of a raised lower sash is about knee height to the chest (a building code's escape window is
 * at least 0.61 m tall and 0.51 m wide, its sill no higher than 1.12 m: IRC R310), she is a big woman with a running chainsaw, and her
 * paths are planned on the floor (the wall under a window is a wall to her, Hunt.ts / NavGrid), so she goes round by a door. That is the
 * escape: the time it takes her to get round. A window only takes the player out of her reach for the length of that detour; she still
 * sees through glass, and still hears the sash and the landing.
 *
 * References: Dead by Daylight (Behaviour; window vaults, the survivor's slow vault 1.5 s, the killer's 1.7 s: windows as the place a chase
 * turns), The Last of Us Part II and the Resident Evil remakes (a context action at a window, the camera kept in the head), Outlast (Red
 * Barrels; climbing through to break a line of sight), the IRC R310 escape-opening sizes for what a person fits through.
 */
import { BoxGeometry, Color, Mesh, MeshStandardMaterial, type BufferAttribute, type Material, type Object3D } from 'three';
import type { LabApp } from '../lab/LabApp';
import type { HouseWindow } from '../world/interiors/Furnisher';
import { distanceTo } from '../hunt/NavGrid';

export const WINDOWS = {
  /** how near a window must be to be offered (m), and to use it */ offer: 6, reach: 1.25,
  /** what a person fits through (IRC R310): the opening's least height and width, the highest sill (m) */ minH: 0.55, minW: 0.5, maxSill: 1.12,
  /** how long raising the sash takes (s), and climbing through */ open: 1.1, climb: 2.1,
  /** where the climb starts and ends, out from the wall's middle (m) */ stand: 0.6,
  /** how loud the sash and the climb are (0..1) */ loudOpen: 0.34, loudClimb: 0.3,
};

export interface Windows {
  /** the window being climbed through now, or null */ readonly climbing: HouseWindow | null;
  /** how far the eye is down now (m, first person) while climbing: HuntHost adds it to the camera when it has the camera */ readonly dip: number;
  /** whether a window stands open */ isOpen(id: string): boolean;
  /** a house whose windows will not open (the story's place E before the final pursuit: shut and fastened like its doors) */
  barred: ((house: string) => boolean) | null;
  /** for sound and the rest: a window opened ('open'), climbed out of ('out') or into ('in') */
  onChange?: (what: 'open' | 'out' | 'in', id: string) => void;
  frame(dt: number): void;
}

/** The middle of the wall at a window, its outward normal, and the eye's lowest point climbing through. */
export function windowGeom(w: HouseWindow): { mx: number; mz: number; nx: number; nz: number; dip: number } {
  const nx = Math.sin(w.out), nz = Math.cos(w.out), top = w.sill + w.h / 2;   // the raised sash leaves the lower half open
  return { mx: w.x - nx * 0.1, mz: w.z - nz * 0.1, nx, nz, dip: Math.max(0.3, Math.min(0.75, 1.45 - (top - 0.25))) };
}
/** Whether a person fits through the window's lower half (IRC R310's escape opening, a little forgiving on height). */
export function fits(w: HouseWindow): boolean { return w.sill <= WINDOWS.maxSill && w.h / 2 >= WINDOWS.minH && w.w >= WINDOWS.minW; }

interface Sash { mesh: Mesh; idx: number[]; base: number[]; lift: number }
/** the raised sash's bottom rail (the glass's own frame is not modelled; the rail shows where the open half begins) */
const RAIL = { h: 0.055, d: 0.04, color: new Color(0.62, 0.6, 0.55) };
interface Climb { w: HouseWindow; start: { x: number; z: number }; from: { x: number; z: number }; to: { x: number; z: number }; t: number; out: boolean; yaw: number }

export function createWindows(app: LabApp): Windows | null {
  const lab = app.lab, gp = lab.gameplay, furnisher = lab.furnisher, play = app.play; if (!furnisher) return null;
  const open = new Map<string, number>(), sashes = new Map<string, Sash>(), offered = new Map<string, HouseWindow>();
  const rails = new Map<string, Mesh>(); let railMat: MeshStandardMaterial | null = null;
  const rail = (w: HouseWindow, lift: number): void => {
    let m = rails.get(w.id);
    if (!m) { railMat ??= new MeshStandardMaterial({ color: RAIL.color, roughness: 0.65 }); m = new Mesh(new BoxGeometry(w.w, RAIL.h, RAIL.d), railMat); m.rotation.y = w.out; m.castShadow = true; m.name = `sash-rail:${w.id}`; lab.scene.add(m); rails.set(w.id, m); }
    const nx = Math.sin(w.out), nz = Math.cos(w.out); m.position.set(w.x - nx * 0.07, w.y - w.h / 2 + lift + RAIL.h / 2, w.z - nz * 0.07); m.visible = lift > 0.02;
  };
  let climb: Climb | null = null, dip = 0, scan = 0, view: string | null = null, check = 0;

  /** the glass of this window in the merged pane mesh of its street: its vertices, to slide up */
  const findSash = (w: HouseWindow): Sash | null => {
    const mat: Material | null = furnisher.glass; if (!mat) return null;
    const nx = Math.sin(w.out), nz = Math.cos(w.out), gx = w.x - nx * 0.07, gz = w.z - nz * 0.07, tx = Math.cos(w.out), tz = -Math.sin(w.out);
    let found: Sash | null = null;
    lab.scene.traverse((o: Object3D) => {
      const m = o as Mesh; if (found || !m.isMesh || m.material !== mat) return;
      const pos = m.geometry.getAttribute('position') as BufferAttribute, e = m.matrixWorld.elements, idx: number[] = [], base: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + e[12]!, y = pos.getY(i) + e[13]!, z = pos.getZ(i) + e[14]!;
        const dn = (x - gx) * nx + (z - gz) * nz, dt = (x - gx) * tx + (z - gz) * tz;
        if (Math.abs(dn) < 0.03 && Math.abs(dt) < w.w / 2 + 0.02 && Math.abs(y - w.y) < w.h / 2 + 0.02) { idx.push(i); base.push(pos.getY(i)); }
      }
      if (idx.length >= 6) found = { mesh: m, idx, base, lift: 0 };
    });
    return found;
  };
  const setSash = (s: Sash, lift: number): void => {
    const pos = s.mesh.geometry.getAttribute('position') as BufferAttribute; s.lift = lift;
    for (let k = 0; k < s.idx.length; k++) pos.setY(s.idx[k]!, s.base[k]! + lift);
    pos.needsUpdate = true;
  };
  const sashOf = (w: HouseWindow): Sash | null => { let s = sashes.get(w.id) ?? null; if (s && !s.mesh.parent) { sashes.delete(w.id); s = null; } if (!s) { s = findSash(w); if (s) sashes.set(w.id, s); } return s; };

  const inside = (w: HouseWindow): boolean => { const g = windowGeom(w), p = play.player; return (p.x - g.mx) * g.nx + (p.z - g.mz) * g.nz < 0; };
  // where the climb lands must be clear; a foundation shrub under the window is not in the way (you climb down into it and push out)
  const clear = (x: number, z: number): boolean => !lab.collision.query(x, z, 0.6).some((c) => c.tag !== 'bush' && distanceTo(c, x, z) < 0.27);
  const ends = (w: HouseWindow, fromInside: boolean): { from: { x: number; z: number }; to: { x: number; z: number } } => {
    const g = windowGeom(w), k = fromInside ? 1 : -1;
    return { from: { x: g.mx - g.nx * WINDOWS.stand * k, z: g.mz - g.nz * WINDOWS.stand * k }, to: { x: g.mx + g.nx * WINDOWS.stand * k, z: g.mz + g.nz * WINDOWS.stand * k } };
  };
  const label = (w: HouseWindow): string | null => {
    if (climb || (api.barred?.(w.house) && !open.has(w.id))) return null;
    const o = open.get(w.id); if (o === undefined) return 'Open the window'; if (o < 1) return null;
    const e = ends(w, inside(w)); return clear(e.to.x, e.to.z) ? (inside(w) ? 'Climb out' : 'Climb in') : null;
  };
  const use = (w: HouseWindow): void => {
    if (climb) return; const g = windowGeom(w);
    if (!open.has(w.id)) { open.set(w.id, 0); gp.sounds.emit('disturb', g.mx, g.mz, WINDOWS.loudOpen, true, WINDOWS.open); api.onChange?.('open', w.id); return; }
    if ((open.get(w.id) ?? 0) < 1) return;
    const fromIn = inside(w), e = ends(w, fromIn), a = Math.atan2(e.to.x - e.from.x, e.to.z - e.from.z);
    climb = { w, start: { x: play.player.x, z: play.player.z }, from: e.from, to: e.to, t: 0, out: fromIn, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) };
    view = app.settings.camera.view; app.settings.camera.view = 'first';
    api.onChange?.(fromIn ? 'out' : 'in', w.id);
  };
  const offer = (w: HouseWindow): void => {
    const g = windowGeom(w), id = `win:${w.id}`; offered.set(id, w);
    gp.interactions.add({ id, x: g.mx, y: w.floor + w.sill + 0.25, z: g.mz, reach: WINDOWS.reach, label: () => label(w), use: () => use(w) });
  };

  const api: Windows = {
    barred: null,
    get climbing() { return climb?.w ?? null; },
    get dip() { return dip; },
    isOpen: (id) => (open.get(id) ?? 0) >= 1,
    frame(dt) {
      const p = play.player;
      scan -= dt;
      if (scan <= 0) {
        scan = 0.5; const near = furnisher.windows(p.x, p.z, WINDOWS.offer).filter(fits), keep = new Set(near.map((w) => `win:${w.id}`));
        for (const [id] of offered) if (!keep.has(id)) { gp.interactions.remove(id); offered.delete(id); }
        for (const w of near) if (!offered.has(`win:${w.id}`)) offer(w);
      }
      // the sash slides up into the wall over the opening (a double-hung window's lower sash rising behind the upper one)
      for (const [id, o] of open) {
        if (o >= 1) continue; const w = [...offered.values()].find((x) => x.id === id) ?? furnisher.windows(p.x, p.z, 40).find((x) => x.id === id); if (!w) continue;
        const n = Math.min(1, o + dt / WINDOWS.open), s = sashOf(w), e = n * n * (3 - 2 * n); open.set(id, n); if (s) setSash(s, (w.h / 2) * e); rail(w, (w.h / 2) * e);
      }
      // a street rebuilt (streamed out and in) brings the glass back down: raise it again
      check -= dt;
      if (check <= 0) { check = 1; for (const [id, o] of open) { if (o < 1) continue; const w = furnisher.windows(p.x, p.z, 60).find((x) => x.id === id); if (!w) continue; const s = sashOf(w); if (s && s.lift < w.h / 2 - 1e-3) setSash(s, w.h / 2); rail(w, w.h / 2); } }
      // climbing: to the sill, over it head down, and up again on the far side
      if (climb) {
        const c = climb; c.t = Math.min(1, c.t + dt / WINDOWS.climb); const u = c.t, g = windowGeom(c.w);
        const a = Math.min(1, u / 0.18), b = Math.max(0, (u - 0.18) / 0.82), k = b * b * (3 - 2 * b);   // a step up to the sill, then through
        const x = b <= 0 ? c.start.x + (c.from.x - c.start.x) * a : c.from.x + (c.to.x - c.from.x) * k, z = b <= 0 ? c.start.z + (c.from.z - c.start.z) * a : c.from.z + (c.to.z - c.from.z) * k;
        dip = g.dip * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.1) / 0.8)));
        const turn = Math.min(1, u * 4), yaw = p.yaw + Math.atan2(Math.sin(c.yaw - p.yaw), Math.cos(c.yaw - p.yaw)) * turn;
        p.teleport(x, z, yaw, p.pitch * (1 - turn * 0.5));
        if (u >= 0.55 && u - dt / WINDOWS.climb < 0.55) gp.sounds.emit('disturb', g.mx + g.nx * 0.3 * (c.out ? 1 : -1), g.mz + g.nz * 0.3 * (c.out ? 1 : -1), WINDOWS.loudClimb, true, 0.4);
        if (!app.hunt) { play.grab.slow = 0; play.grab.oy = -dip; }   // (with the hunt running, HuntHost has the camera and adds it)
        if (u >= 1) { climb = null; dip = 0; if (view) app.settings.camera.view = view as typeof app.settings.camera.view; view = null; if (!app.hunt) { play.grab.slow = 1; play.grab.oy = 0; } }
      }
    },
  };
  return api;
}
