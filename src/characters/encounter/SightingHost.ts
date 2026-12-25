/**
 * Connects the Sighting state machine to the real game: the player and camera, the streamed city (street frame, ground, solids) and the character stage.
 * Opt-in: `?sighting` (calm model, Stage 1 as in the owner's spec), `?sighting=hunter` or `?sighting=chainsaw` (the same encounter with the other two states,
 * to judge their walk and run in the street), `?sighting=crying` (she walks up weeping with her hands pressed to her face; when she notices the player she stops, turns to them and sobs for a while, then runs; the crying mesh
 * has its hands fused to its face, so it cannot lower them: see docs/CHARACTER_REALISM/RIG_ANIMATION_SOFT_TISSUE.md). Only runs while the player is in play mode and not paused.
 */
import { Frustum, Matrix4, Sphere, Vector3, type Camera } from 'three';
import type { CollisionWorld } from '../../physics/Collision2D';
import type { LabApp } from '../../lab/LabApp';
import { frameToWorld } from '../../city/EdgeField';
import { pointAt, project } from '../../city/Net';
import type { Cand } from '../../city/EdgeIndex';
import type { Frame, SightingHost, StreetFrame } from './Sighting';
import { Sighting } from './Sighting';
import { SiteEncounter, type SiteHost, type SiteKind } from './SiteEncounter';

/** Solids a person cannot be seen through (a fence, a bush, a mailbox or a car does not hide her whole body). */
export const TALL = new Set(['house', 'garage', 'wall', 'tree', 'door', 'furniture-tall']);
/** How far a person can be seen at all: the fog is ~76 % opaque at 60 m (density 0.02) and the street lights do not reach further. */
export const SIGHT_RANGE = 58;

export function sightingRequested(): string | null {
  if (typeof location === 'undefined') return null; const q = new URLSearchParams(location.search); if (!q.has('sighting')) return null;
  const v = q.get('sighting'); return v === 'hunter' ? 'huntress_hunter' : v === 'chainsaw' ? 'huntress_chainsaw' : v === 'crying' ? 'huntress_crying' : 'huntress_calm';
}

/** `?only=walk|peek|hide|doorway` (comma separated) limits which encounters the director may start; default all of them. */
export function onlyRequested(): string[] | null { if (typeof location === 'undefined') return null; const v = new URLSearchParams(location.search).get('only'); return v ? v.split(',') : null; }

export type Haunting = Sighting & { site: SiteEncounter };
export type EncounterHost = SightingHost & Pick<SiteHost, 'solids'>;
/** She stands on a porch deck for the doorway (a raycast that starts inside the deck's box reports it as a wall in every direction) and in foundation planting (bushes ring the houses): neither stops her. */
const NOT_PORCH = new Set(['house', 'garage', 'wall', 'tree', 'car', 'pole', 'fence', 'prop', 'mailbox', 'edge']);

/**
 * The game as an encounter sees it: the player and camera, the streamed city (street frame, ground, solids) and the character stage showing `model` in `baseStyle`.
 * Shared by the Stage 1 demo (`?sighting`) and the street scares of New game (src/hunt/scares). `afraid`: whether noticing the player turns the calm model frightened
 * (the demo); the woman with the saw (New game) only stares. Null when there is no streamed city.
 */
export function encounterHost(app: LabApp, model: string, baseStyle: string, o: { afraid?: boolean; blocked?: () => boolean } = {}): EncounterHost | null {
  const city = app.lab.city; if (!city) return null;                                   // the street frame comes from the city (not the old straight Lab street)
  const world = city.world, col: CollisionWorld = app.lab.collision, cam: Camera = app.lab.camera, stage = app.stage;
  const fr = new Frustum(), pm = new Matrix4(), ball = new Sphere(new Vector3(), 1.15), eye = new Vector3(); const cand: Cand[] = []; const pr = { s: 0, lat: 0, dist: 0, k: 0 }, tg = { x: 0, z: 0, tx: 0, tz: 0 };
  const los = (x: number, z: number, ox = eye.x, oz = eye.z): boolean => {            // true when a tall solid is between the observer (default: the player's eyes) and (x, z)
    const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz); if (d < 1) return false; return col.raycast(ox, oz, dx / d, dz / d, d, TALL) < d - 0.5;
  };
  return {
    player(out) { const p = app.play.player; out.x = p.x; out.z = p.z; out.yaw = p.yaw; cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); },
    street(): StreetFrame | null {
      const p = app.play.player; world.index.query(p.x, p.z, 30, cand); let best: Cand | null = null; for (const c of cand) if (!best || c.d2 < best.d2) best = c; if (!best) return null;
      const e = best.e, eg = world.ctx(e).eg; project(e, p.x, p.z, pr); const s = pr.s, lat = pr.lat; pointAt(e, Math.min(e.len, Math.max(0, s)), 0, tg);
      const dot = -Math.sin(p.yaw) * tg.tx + -Math.cos(p.yaw) * tg.tz;
      return { at: (ss: number, ll: number, out: Frame) => frameToWorld(e, ss, ll, out), sMin: eg.sA, sMax: eg.sB, s, lat, dir: dot >= 0 ? 1 : -1 };
    },
    visible(x, y, z) {
      const dx = x - eye.x, dz = z - eye.z; if (dx * dx + dz * dz > SIGHT_RANGE * SIGHT_RANGE) return false;
      ball.center.set(x, y + 1.0, z); return fr.intersectsSphere(ball) && !los(x, z);
    },
    exposed(x, _y, z) { const dx = x - eye.x, dz = z - eye.z; return dx * dx + dz * dz <= SIGHT_RANGE * SIGHT_RANGE && !los(x, z); },
    hidden: (x, z, ox, oz) => (ox === undefined || oz === undefined ? los(x, z) : los(x, z, ox, oz)),
    clear(x0, z0, x1, z1) { const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); return d < 1e-6 || col.raycast(x0, z0, dx / d, dz / d, d) >= d; },
    ground: (x, z) => app.lab.groundY(x, z),
    show() { void stage.show(model); stage.current?.setStyle(baseStyle); stage.gaze = false; },                // (a model that was shown before starts from its own style again, not the last encounter's)
    hide() { stage.hide(); },
    place: (x, y, z, yaw) => stage.setPose(x, y, z, yaw),
    setSpeed(v) { const a = stage.current?.animator; if (a) a.speed = v; },
    setAfraid(on) { if (o.afraid !== false && baseStyle === 'calm') stage.current?.setStyle(on ? 'distressed' : 'calm'); },
    setGaze(on) { stage.gaze = on; },
    setBackwards(on) { const a = stage.current?.animator; if (a) a.backwards = on; },
    ...(o.blocked ? { blocked: o.blocked } : {}),
    solids: (x, z, r) => col.query(x, z, r),
  };
}
/** The site encounters' view of the same host: she may walk off a porch and through foundation planting. */
export function siteHostOf(app: LabApp, host: EncounterHost, blocked?: () => boolean): SiteHost {
  const col = app.lab.collision;
  return { ...host, ...(blocked ? { blocked } : {}), clear(x0, z0, x1, z1) { const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); return d < 1e-6 || col.raycast(x0, z0, dx / d, dz / d, d, NOT_PORCH) >= d; } };
}

export async function createSighting(app: LabApp, model: string): Promise<Haunting | null> {
  if (!app.lab.city) return null;
  const stage = app.stage, crying = model.includes('crying'); await stage.show(model); stage.hide();                                    // load now, so showing her later is instant
  if (typeof location !== 'undefined' && !new URLSearchParams(location.search).has('nocharwarm')) warm(app, model);
  const baseStyle = model.includes('chainsaw') ? 'chainsaw' : model.includes('hunter') ? 'hunter' : crying ? 'crying' : 'calm';
  let site!: SiteEncounter;                                                                            // (made below: the walk-up sighting asks whether it is running)
  const host = encounterHost(app, model, baseStyle, { blocked: () => site.busy })!;
  const s = new Sighting(host, crying ? { watchTime: 5.2 } : baseStyle === 'hunter' || baseStyle === 'chainsaw' ? { pace: 0.13 } : {});   // the hunter and the chainsaw woman stalk: an uneven pace; she sobs for a while before she runs
  // the site encounters (wall peek, hiding behind a tree, a doorway) share her, the stage and the pacing: never two at once, and a full cooldown after either
  site = new SiteEncounter(siteHostOf(app, host, () => s.busy), {}, (Math.random() * 1e6) | 0);
  const only = onlyRequested();
  if (only) { s.enabled = only.includes('walk'); const kinds = only.filter((k): k is SiteKind => k === 'peek' || k === 'hide' || k === 'doorway'); site.enabled = kinds.length > 0; site.restrict = kinds.length ? kinds : null; }
  // runs before the stage updates the animator, only while the player is walking around (not in the menu / lab camera)
  let sc = 0, nc = 0;
  app.onFrame.unshift((dt) => { if (!app.play.active) return; if (app.play.paused) { host.setSpeed(0); return; } s.update(dt); site.update(dt); if (s.count !== sc) { sc = s.count; site.rest(); } if (site.count !== nc) { nc = site.count; s.rest(); } });
  return Object.assign(s, { site });
}

/**
 * Draw the character once at each level of detail (she is a LOD2 figure when she appears 64 m away, LOD1 by 28 m, LOD0 within 9 m; the closest level has morph targets, so a different shader)
 * with the torch on and off, before the first frame the player could see her in: the shader compile and texture upload happen now, behind the loading screen, instead of as a stall at the
 * moment she appears (the same reason as the city's warm-up, city/WarmUp.ts). The camera and the torch are left as they were.
 */
export function warm(app: LabApp, model: string): void {
  const lab = app.lab, cam = lab.camera, sp = lab.spawn, stage = app.stage; if (!sp) return;
  const t0 = performance.now(), p = cam.position.clone(), q = cam.quaternion.clone(), torch = lab.flashlight.on;
  cam.position.set(sp.x, lab.groundY(sp.x, sp.z) + 1.6, sp.z); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld(true);       // looking along -z
  void stage.show(model);
  try {
    for (const d of [3, 15, 40]) {
      stage.setPose(sp.x, lab.groundY(sp.x, sp.z - d), sp.z - d, 0); stage.current?.update(cam, 0);                          // dt 0: only the level of detail is chosen
      for (const on of [true, false]) { lab.flashlight.setOn(on); app.renderer.render(lab.scene, cam, 0.016, 12, true, app.play.view); }
    }
  } finally { stage.hide(); lab.flashlight.setOn(torch); cam.position.copy(p); cam.quaternion.copy(q); cam.updateMatrixWorld(true); }
  console.info(`[warm-up] character shaders primed in ${(performance.now() - t0).toFixed(0)} ms`);
}
