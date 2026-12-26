/**
 * Hiding (plan stage 4; the owner's directive, part 6: "wardrobes, under beds ... each hiding location requires individual interaction and
 * detection logic. The antagonist should inspect suspicious hiding places based on her AI state and evidence"). Two places a person fits:
 * a tall cupboard (stand inside, the doors pulled to, the room seen through the gap between them) and an iron-framed bed (lie under it, the
 * room seen at floor level). Behind furniture, cars, bushes, curtains and in dark corners need no interaction: crouching there already
 * works through her sight (Perception.ts: posture, stillness, darkness, line of sight).
 *
 * What she does about it is in Hunt.ts (`hideChecks`): she looks into the one she saw someone get into, and otherwise only now and then into
 * one near where she searches, more often where she heard something; getting in and out makes a noise (the record, SoundEvents.ts).
 * References: Alien: Isolation (the alien checks a locker it saw the player enter), Outlast (beds and lockers searched when the pursuer saw
 * you hide), Amnesia: The Dark Descent (wardrobes; the door left ajar), Resident Evil 7.
 *
 * The player cannot walk while hidden (HuntHost holds the move gain at 0, and lowers the eye under a bed) but can look round; E (F behind the shoulder) gets in and out. The view goes
 * first-person while hidden and back after.
 */
import type { LabApp } from '../lab/LabApp';
import type { HideSpot } from '../world/interiors/Furnisher';
import type { CollisionWorld } from '../physics/Collision2D';
import { distanceTo } from './NavGrid';

export const HIDE = {
  /** how near a hiding place must be for its "Hide" to be offered (m) */ offer: 7,
  /** where she stands to look in, out from the open side (m beyond the piece's half depth) */ approach: 0.7,
  /** how far down the eye goes under a bed (m; the eye stands 1.45 m up, so it ends about 0.27 m over the floor, under the frame) */ underBed: 1.18,
  /** how loud getting in and out is (0..1: a cupboard door, a body on boards) */ loudIn: 0.32, loudOut: 0.26,
};

/** The open side of a spot, as a heading: a cupboard opens at its front; a bed is got under from a long side (`flip`: the other one). */
export function openSide(s: Pick<HideSpot, 'kind' | 'front'>, flip = false): number { return s.kind === 'bed' ? s.front + (flip ? -1 : 1) * Math.PI / 2 : s.front; }
/** Which long side of a bed is clear to get under from (a bed often has one side to a wall): false for the first, true for the other. */
export function clearSide(s: HideSpot, col: CollisionWorld): boolean {
  if (s.kind !== 'bed') return false;
  const blocked = (flip: boolean): boolean => { const a = openSide(s, flip), x = s.x + Math.sin(a) * (s.hx + 0.45), z = s.z + Math.cos(a) * (s.hx + 0.45); return col.query(x, z, 0.6).some((c) => c !== s.col && distanceTo(c, x, z) < 0.3); };
  return blocked(false) && !blocked(true);
}
/** Where someone stands in front of the open side, `extra` metres out. */
export function outside(s: Pick<HideSpot, 'kind' | 'front' | 'x' | 'z' | 'hx' | 'hz'>, extra: number, flip = false): { x: number; z: number } {
  const a = openSide(s, flip), half = s.kind === 'bed' ? s.hx : s.hz; return { x: s.x + Math.sin(a) * (half + extra), z: s.z + Math.cos(a) * (half + extra) };
}

export interface Hiding {
  /** the place the player is in, or null */ readonly current: HideSpot | null;
  /** her checks: the places she could look into near (x, z) */
  spots(x: number, z: number, r: number): Array<{ id: string; x: number; z: number; cx: number; cz: number }>;
  /** pull the player out (she found them, or they were caught) */ out(): void;
  /** for sound and the rest: called as the player gets in ('enter') and out ('exit'), with the place */
  onChange?: (what: 'enter' | 'exit', spot: HideSpot) => void;
  frame(dt: number): void;
}

export function createHiding(app: LabApp): Hiding | null {
  const lab = app.lab, play = app.play, gp = lab.gameplay, furnisher = lab.furnisher; if (!furnisher) return null;
  const offered = new Map<string, HideSpot>(), flips = new Map<string, boolean>();
  const flip = (s: HideSpot): boolean => { let f = flips.get(s.id); if (f === undefined) { f = clearSide(s, lab.collision); flips.set(s.id, f); } return f; };
  let current: HideSpot | null = null, view: string | null = null, scan = 0, fade = 0;
  const veil = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (veil) { veil.dataset['hide'] = 'veil'; Object.assign(veil.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', zIndex: '5' }); document.body.appendChild(veil); }
  // the view from inside: the cupboard's two doors with the gap between them; under a bed, its underside over the top of the view
  const CUPBOARD = 'linear-gradient(90deg, rgba(4,3,2,.97) 0%, rgba(4,3,2,.96) 43%, rgba(4,3,2,.6) 46.5%, rgba(0,0,0,0) 48.6%, rgba(0,0,0,0) 51.4%, rgba(4,3,2,.6) 53.5%, rgba(4,3,2,.96) 57%, rgba(4,3,2,.97) 100%)';
  const BED = 'linear-gradient(180deg, rgba(3,2,2,.97) 0%, rgba(3,2,2,.93) 48%, rgba(3,2,2,.45) 57%, rgba(0,0,0,0) 64%), linear-gradient(90deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,0) 14%, rgba(0,0,0,0) 86%, rgba(0,0,0,.55) 100%)';
  const label = (s: HideSpot): string => (current === s ? 'Get out' : s.kind === 'bed' ? 'Hide under' : 'Hide inside');
  const handle = (s: HideSpot): { x: number; y: number; z: number } => { const o = outside(s, -0.02, flip(s)); return { x: o.x, y: s.y + (s.kind === 'bed' ? 0.45 : 1.1), z: o.z }; };
  const enter = (s: HideSpot): void => {
    if (current) return; current = s; furnisher.solid(s, false);
    const a = openSide(s, flip(s)), p = play.player; p.teleport(s.x, s.z, Math.atan2(-Math.sin(a), -Math.cos(a)), 0);   // facing out of it
    view = app.settings.camera.view; app.settings.camera.view = 'first';
    gp.sounds.emit('disturb', s.x, s.z, HIDE.loudIn, true, 0.5);
    if (veil) veil.style.background = s.kind === 'bed' ? BED : CUPBOARD;
    api.onChange?.('enter', s);
  };
  const leave = (): void => {
    const s = current; if (!s) return; current = null; furnisher.solid(s, true);
    const o = outside(s, 0.55, flip(s)), a = openSide(s, flip(s)); play.player.teleport(o.x, o.z, Math.atan2(-Math.sin(a), -Math.cos(a)), 0);
    if (view) app.settings.camera.view = view as typeof app.settings.camera.view; view = null;
    gp.sounds.emit('disturb', s.x, s.z, HIDE.loudOut, true, 0.4);
    api.onChange?.('exit', s);
  };
  const offer = (s: HideSpot): void => {
    const h = handle(s), id = `hide:${s.id}`; offered.set(id, s);
    gp.interactions.add({ id, x: h.x, y: h.y, z: h.z, reach: 1.6, label: () => label(s), use: () => (current === s ? leave() : enter(s)) });
  };
  const api: Hiding = {
    get current() { return current; },
    spots(x, z, r) { return furnisher.hideSpots(x, z, r).map((s) => { const o = outside(s, HIDE.approach, flip(s)); return { id: s.id, x: o.x, z: o.z, cx: s.x, cz: s.z }; }); },
    out: leave,
    frame(dt) {
      scan -= dt;
      if (scan <= 0) {
        scan = 0.5; const p = play.player, near = new Set(furnisher.hideSpots(p.x, p.z, HIDE.offer).map((s) => `hide:${s.id}`));
        if (current) near.add(`hide:${current.id}`);
        for (const [id] of offered) if (!near.has(id)) { gp.interactions.remove(id); offered.delete(id); }
        for (const s of furnisher.hideSpots(p.x, p.z, HIDE.offer)) if (!offered.has(`hide:${s.id}`)) offer(s);
        if (current && !furnisher.hideSpots(current.x, current.z, 0.1).includes(current)) leave();   // the house was unloaded
      }
      if (current) { const p = play.player; if (Math.hypot(p.x - current.x, p.z - current.z) > 0.05) p.teleport(current.x, current.z, p.yaw, p.pitch); }
      fade += ((current ? 1 : 0) - fade) * Math.min(1, dt * 5); if (veil) veil.style.opacity = fade < 0.01 ? '0' : fade.toFixed(3);
    },
  };
  return api;
}
