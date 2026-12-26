/**
 * The street scares in the running game (New game, `?hunt`): builds the ten scares on the real street and her stage, and the director that paces them.
 * The hunt host (HuntHost.ts) calls `frame` once a frame after the hunt has moved, holds her return while `director.holdHunt`, and draws her saw while `herShown`.
 * URL: `?scares=0` turns them off; `?scares=now` makes them come quickly (seconds apart: for trying them); `?scares=peek,lamp,window` (any of the ten) only those, quickly.
 * During the quiet at the start of a run (before she has hunted) the director plays only the subtle ones, far apart (ScareDirector QUIET_KINDS).
 */
import type { AudioHost } from '../../audio/AudioEngine';
import { encounterHost, siteHostOf } from '../../characters/encounter/SightingHost';
import { exposedAny, SiteEncounter, type SiteKind } from '../../characters/encounter/SiteEncounter';
import type { Difficulty } from '../../core/Settings';
import type { LabApp } from '../../lab/LabApp';
import { ENV_PRESETS } from '../../atmosphere/Presets';
import { ALL_KINDS, PACING, ScareDirector, type Scare, type ScareKind, type ScarePacing, type ScareSituation } from './ScareDirector';
import { Silhouette } from './Silhouette';
import { BehindEvent, DoorEvent, FogEvent, LampEvent, ScareSound, type EventWorld } from './StreetEvents';
import { windowHost } from './WindowHost';
import { WindowSighting } from './WindowSighting';
import { PhoneEvent } from './PhoneEvent';
import { Weeping } from './Weeping';
import { distanceTo } from '../NavGrid';

/** The weeping woman between hunts (Weeping.ts; docs/EXPANSION/PLAN.md, "Her three faces"): the crying model. */
const WEEPING_MODEL = 'huntress_crying';

/** For trying them out: seconds apart, no quiet stretches (the safety rules still hold). */
const QUICK: ScarePacing = { ...PACING.normal, breather: 3, gap: [6, 9], appearanceEvery: 12, kindCooldown: 0, quietAfter: 99, quietFor: 0 };

export function scaresRequested(): { on: boolean; quick: boolean; only: ScareKind[] | null } {
  if (typeof location === 'undefined') return { on: true, quick: false, only: null };
  const v = new URLSearchParams(location.search).get('scares'); if (v === null || v === '') return { on: true, quick: false, only: null };
  if (v === '0' || v === 'off') return { on: false, quick: false, only: null };
  if (v === 'now') return { on: true, quick: true, only: null };
  const only = v.split(',').filter((k): k is ScareKind => (ALL_KINDS as readonly string[]).includes(k)); return { on: true, quick: true, only: only.length ? only : null };
}

export interface StreetScares {
  readonly director: ScareDirector;
  /** true while one of the scares is showing her (the saw is posed and its sound follows her) */
  readonly herShown: boolean;
  /** the scares by kind, for the tests (each has a `log`) */
  readonly scares: Partial<Record<ScareKind, Scare>>;
  tune(d: Difficulty): void;
  reset(): void;
  frame(dt: number, s: ScareSituation): void;
}

/** A site encounter (peek, tree, doorway) as one scare: placed only when a site of that kind is there now, out of view. */
class SiteScare implements Scare {
  private t = 0;
  constructor(private readonly site: SiteEncounter, private readonly kind: SiteKind, private readonly gone: () => boolean) {}
  get busy(): boolean { return this.site.busy && this.site.kind === this.kind; }
  start(): boolean { if (this.site.busy) return false; this.site.trigger(this.kind); this.site.update(1e-3); this.t = 0; return this.busy; }
  update(dt: number): void { this.t += dt; this.site.update(dt); if (this.busy && this.t > 70 && this.gone()) this.site.abort(); }   // never noticed in 70 s and nothing can see her: she was never there
  stop(): void { this.site.abort(); }
}

export function createStreetScares(app: LabApp, model: string, style: string, sound: () => AudioHost | null, opts: { weeping?: boolean } = {}): StreetScares | null {
  const want = scaresRequested(); if (!want.on || !app.lab.city) return null;
  const lab = app.lab, col = lab.collision;
  let shown = false;
  const host = encounterHost(app, model, style, { afraid: false }); if (!host) return null;
  const her = { ...host, show() { shown = true; host.show(); }, hide() { shown = false; host.hide(); } };    // (the hunt host poses the saw while she is shown)
  // at night she is chosen a place a street lamp reaches (a lamp lights the ground out to about 9 m), at dusk anywhere
  const lit = (x: number, z: number): number => {
    if (lab.envName === 'dusk' || lab.envName === 'day') return 1; if (!ENV_PRESETS[lab.envName].lampsOn) return 0;
    let best = 0; for (const l of lab.lamps) { if (l.state === 'dead' || (l.override !== undefined && l.override < 0.5)) continue; const d = Math.hypot(l.head.x - x, l.head.z - z); if (d < 9) best = Math.max(best, 1 - d / 9); } return best;
  };
  const site = new SiteEncounter({ ...siteHostOf(app, her), lit }, { maxDist: 28 }, (Math.random() * 1e6) | 0);   // (the demo's 36 m: too far to make her out at the edge of a house)
  const gone = (): boolean => !exposedAny(her, site.x, her.ground(site.x, site.z), site.z);
  let voice: ScareSound | null = null, voiceOf: AudioHost | null = null;
  const P = { x: 0, z: 0, yaw: 0 };
  const world: EventWorld = {
    player(out) { her.player(P); out.x = P.x; out.z = P.z; out.yaw = P.yaw; },
    ground: (x, z) => lab.groundY(x, z),
    sees: (x, y, z) => { her.player(P); return her.visible(x, y, z); },
    lamps: () => lab.lamps,
    lampsOn: () => ENV_PRESETS[lab.envName].lampsOn,
    reducedFlashing: () => app.settings.accessibility.reducedFlashing,
    atmosphere: () => (lab.atmosphere.quality === 'off' ? null : lab.atmosphere),
    solids: (x, z, r) => col.query(x, z, r),
    sound() { const h = sound(); if (h !== voiceOf) { voiceOf = h; voice = h ? new ScareSound(h) : null; } return voice; },
  };
  const lamp = new LampEvent(world);
  const scares: Partial<Record<ScareKind, Scare>> = {
    peek: new SiteScare(site, 'peek', gone), hide: new SiteScare(site, 'hide', gone), doorway: new SiteScare(site, 'doorway', gone),
    silhouette: new Silhouette(her), window: new WindowSighting(windowHost({ world: lab.city!.world, scene: lab.scene, camera: lab.camera, collision: col, atmosphere: lab.atmosphere, player: (out) => world.player(out) })), lamp, door: new DoorEvent(world), behind: new BehindEvent(world), fog: new FogEvent(world),
    phone: new PhoneEvent({ player: (o) => world.player(o), ground: world.ground, solids: world.solids, audio: sound }),
  };
  // the weeping woman: her own model on the same stage; the meter reads the player's torch and the sound record
  const cry = opts.weeping === false ? null : encounterHost(app, WEEPING_MODEL, 'crying', { afraid: false });
  if (cry) {
    void app.stage.preload(WEEPING_MODEL);
    const cam = lab.camera, fwd = { x: 0, z: 0 };
    const weeping = new Weeping({
      ...cry, show() { shown = true; cry.show(); }, hide() { shown = false; cry.hide(); }, solids: (x, z, r) => col.query(x, z, r).filter((c) => c.tag !== 'bush' && distanceTo(c, x, z) < r),
      torchOn(x, y, z) {
        if (!lab.flashlight.on) return false; cam.updateMatrixWorld(); const e = cam.matrixWorld.elements; fwd.x = -e[8]!; fwd.z = -e[10]!;
        const dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z, d = Math.hypot(dx, dy, dz) || 1, fl = Math.hypot(fwd.x, -e[9]!, fwd.z) || 1;
        return (dx * fwd.x - dy * e[9]! + dz * fwd.z) / (d * fl) > Math.cos(0.26) && !cry.hidden(x, z);   // within the beam's bright core (~15 degrees)
      },
      loudNear(x, z, r) { const s = lab.gameplay.sounds; let m = 0; for (const ev of s.list) if (ev.kind !== 'step' && Math.hypot(ev.x - x, ev.z - z) < r) m = Math.max(m, ev.loud * s.heard(ev, x, z)); return m; },
    });
    weeping.onStartle = (x, z) => { app.hunt?.hunt.rise(x, z); };
    scares.weeping = weeping;
  }
  if (want.only) for (const k of ALL_KINDS) if (!want.only.includes(k)) delete scares[k];
  const director = new ScareDirector(scares, want.quick ? QUICK : PACING.normal); if (want.quick) director.quietPacing = QUICK;
  let count = 0;
  return {
    director, scares, get herShown() { return shown; },
    tune(d) { director.tune(want.quick ? QUICK : PACING[d]); },
    reset() { director.reset(); if (shown) her.hide(); },
    frame(dt, s) {
      her.player(P); lamp.tick(dt); director.update(dt, s);
      if (director.count !== count) { count = director.count; app.menu?.quietDistant(25); }                          // the far-off noises keep out of its way
    },
  };
}
