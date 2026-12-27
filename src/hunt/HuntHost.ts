/**
 * The chainsaw hunt in the running game (`?hunt`, or `?hunt=now` to meet her within seconds): answers Hunt's questions about the street, puts her there,
 * holds the saw, makes the noise and takes the player when she catches them. The way out is one lit house a few streets away (SafeHouse.ts; `&goal=0` leaves it out).
 * It runs with `?hunt`, and whenever the game is opened through its main menu (New Game is the hunt; `?hunt=0` leaves it out).
 */
import { Frustum, Group, Matrix4, Sphere, Vector3, type Mesh, type MeshStandardMaterial } from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { CreditsMusic, Music } from '../audio/Music';
import { CreditsRoll, type CreditsFile } from '../ui/CreditsRoll';
import { applyCharacterLook } from '../characters/CharacterLook';
import { CharacterModel } from '../characters/CharacterModel';
import { SIGHT_RANGE, TALL, warm } from '../characters/encounter/SightingHost';
import type { LabApp } from '../lab/LabApp';
import { armWithSaw, PROP } from './armSaw';
import { level } from './difficulty';
import { GunSound } from '../audio/GunSound';
import { menuRequested } from '../menu/entry';
import { makeContact } from '../physics/Collision2D';
import { patchMaterial } from '../world/materials';
import { roomAt } from '../world/interiors/plans';
import { Hunt, wrapAngle, type HuntConfig, type HuntEvent, type HuntWorld } from './Hunt';
import { HuntAudio, type SawSound } from './HuntAudio';
import { PlayerSound } from '../audio/body/PlayerSound';
import { TorchSound } from '../audio/body/TorchSound';
import { clipFoley } from '../audio/body/clipFoley';
import type { StepSurface } from '../audio/body/Footsteps';
import { protagonist } from '../player/protagonists';
import { HerSound, type Cover } from '../audio/her/HerSound';
import { Stinger } from '../audio/her/Stinger';
import { ThingSounds } from '../audio/her/ThingSounds';
import { WeepSound } from '../audio/her/WeepSound';
import { MEMORY_LINE, PLEAD } from '../audio/her/HerSpeech';
import type { Weeping } from './scares/Weeping';
import type { GroundSample } from '../world/Grading';
import { TownSounds, type NearHouse, type NearWindow, type TownView } from '../audio/town/TownSounds';
import { RainSound } from '../audio/town/RainSound';
import { windowsNear } from './scares/WindowHost';
import type { WindowSite } from './scares/WindowSighting';
import { HuntOverlay } from './HuntOverlay';
import { ARRIVE, findSafeHouse, SafeHouseView, type SafeHouse } from './SafeHouse';
import { buildNav, distanceTo, findPath, type Point } from './NavGrid';
import { SawFx } from './SawFx';
import { createHiding, HIDE, type Hiding } from './Hiding';
import { createStreetScares, type StreetScares } from './scares/StreetScares';
import { applySawPose, easePose, restPose } from './sawPose';
import { doorPush, SHOT_PUSH, Stagger, type Blow } from './Stagger';
import { applyStagger } from './staggerPose';
import type { SawBar } from './splitWelds';
import { ENDING, endingAt, type EndingKind, type EndingPlace } from './EndingShot';
import { asAntagonist, HOLLOW_MODEL, hollowHunt, type AntagonistId } from './hollow';
import { HollowPose, hollowRest } from '../characters/animation/HollowPose';
import { HollowSound } from '../audio/hollow/HollowSound';
import type { CharacterModel as Model } from '../characters/CharacterModel';

/** the first model, hands and saw in one piece (`?saw=old`), and the empty-handed one fitted with the owner's separate saw */
const FUSED = 'huntress_chainsaw', ARMED = 'huntress_armed';
const RADIUS = 0.3;
const AIM = 'Get to the house with every light on';
const GAZE = new Set(['observe', 'startSaw', 'stalk', 'charge', 'attack', 'capture', 'stagger']);
const HIDING = new Set(['tree', 'car', 'bush', 'house', 'garage', 'porch']);
/** `?hunt=now`: close and quick, for trying it out. */
const QUICK: Partial<HuntConfig> = { firstDelay: 1.5, spawnMin: 20, spawnMax: 32, meetMin: 20, meetMax: 32, afterDeath: 8, returnMin: 15, returnMax: 25 };

export function huntRequested(): 'hunt' | 'now' | null {
  if (typeof location === 'undefined') return null; const q = new URLSearchParams(location.search), v = q.get('hunt');
  if (v === '0' || v === 'off') return null;
  if (v !== null) return v === 'now' ? 'now' : 'hunt';
  return menuRequested(location.search) ? 'hunt' : null;
}

export interface HuntController {
  readonly hunt: Hunt;
  /** who is hunting in this run (the Antagonists studio's choice when the run began: hunt/hollow.ts) */
  readonly who: AntagonistId;
  /** the Hollow's own sounds (null until sound has started, or he has not hunted yet) */
  readonly hollowSound: HollowSound | null;
  readonly world: HuntWorld;
  readonly overlay: HuntOverlay;
  readonly audio: HuntAudio | null;
  /** the lit house, once play has begun (null in a place with no streets to choose from) */
  readonly goal: SafeHouse | null;
  readonly won: boolean;
  /**
   * The story's place E once the final pursuit has begun (src/story/FinalRoom.ts): while this gives a house, it is the lit house, every run
   * makes for it, and reaching its front walk does not end the night (the story ends it, with `end`).
   */
  finalGoal: (() => SafeHouse | null) | null;
  /** Light the right house now (the final pursuit has just begun). */
  refreshGoal(): void;
  /** End the night as the story decides (src/story): 'truth', or 'escape' as reaching the lit house does. */
  end(kind: 'escape' | 'truth'): void;
  /** where this run began (where Try again after the lit house puts you), once play has begun; null before */
  readonly home: { x: number; z: number; yaw: number } | null;
  /** her as the hunt built her, for playing as her: the model's name on the stage and the saw's chain and smoke */
  readonly her: { name: string; fx: SawFx | null };
  /** the street scares between her hunts (null with `?scares=0`) */
  readonly scares: StreetScares | null;
  /** the score (null until the first click or key starts sound) */
  readonly music: Music | null;
  /** hiding in cupboards and under beds (Hiding.ts) */
  readonly hiding: Hiding | null;
  /** your own body's recorded sounds (null until the first click or key starts sound) */
  readonly body: PlayerSound | null;
  /** the torch's switch, loose contact and slap (audio/body/TorchSound.ts), made on the first use of the torch once sound has started */
  readonly torchSound: TorchSound | null;
  /** the town's own sounds between her hunts (null until sound has started) */
  readonly town: TownSounds | null;
  /** the rain's sound (null until sound has started and it rains) */
  readonly rain: RainSound | null;
  /** her own recorded sounds, the stings, and the sounds of things thrown and doors blocked (audio/her; null until sound has started) */
  readonly herSound: HerSound | null;
  readonly sting: Stinger | null;
  readonly things: ThingSounds | null;
  /** her weeping between hunts (audio/her/WeepSound.ts) */
  readonly weep: WeepSound | null;
  /** her balance when something hits her (Stagger.ts), and a blow by hand (for the checks: `tools/hunt/stagger-shots.mjs`) */
  readonly stagger: Stagger;
  hit(kind: Blow, dirX: number, dirZ: number, dv: number): void;
  /** The end credits while they roll (after the Escape and Truth endings), else null. */
  readonly credits: CreditsRoll | null;
  /** Another run after getting inside; false unless the card is up and asking (with the main menu, the credits lead there instead). */
  again(): boolean;
  /** Start over from where the player stood when she appeared; false unless they are dead and the card is up. */
  retry(): boolean;
}

/** Her with the owner's separate saw in her hands, as a model of its own (the hunt and the studio each make one). */
export async function armedModel(app: LabApp): Promise<CharacterModel> {
  const [body, saw] = await Promise.all([app.stage.scene('huntress_hunter'), app.stage.scene(PROP.model)]);
  const bone = armWithSaw(body, saw);
  const model = new CharacterModel(body, undefined, 'hunter'); model.setStyle('chainsaw');       // the hunter's soft joints (her arms move), the chainsaw's stance
  // the saw is lit the way she is (the cool fill and rim that keep a dark thing readable beside the torch beam), taking more of the torch than skin does
  bone.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const mat = m.material as MeshStandardMaterial; patchMaterial(mat, { feature: 'none', fog: 'normal' }); mat.envMapIntensity = 1.2; applyCharacterLook(mat, { torch: 0.6, rim: 0.22, sweat: 0, hairShade: 1 }); });
  return model;
}
/** Build her for the hunt; if either file is not there, the first model. */
async function armed(app: LabApp): Promise<string> {
  try { app.stage.add(ARMED, await armedModel(app)); return ARMED; }
  catch (e) { console.warn('[hunt] could not fit the separate saw; using the first model', e); return FUSED; }
}

export async function createHunt(app: LabApp, mode: 'hunt' | 'now'): Promise<HuntController | null> {
  const lab = app.lab, col = lab.collision, cam = lab.camera, stage = app.stage, play = app.play;
  const name = new URLSearchParams(location.search).get('saw') === 'old' ? FUSED : await armed(app);
  const model = await stage.show(name); stage.hide();
  const herAnim = model.animator; if (!herAnim || !herAnim.rig.has('Chainsaw')) { console.warn('[hunt] the chainsaw model has no saw bone: the hunt is off'); return null; }
  const saw = herAnim.rig.get('Chainsaw'), bar = saw.userData['bar'] as SawBar | null | undefined;
  // the Hollow (tools/characters/hollow.mjs): made now as well, so that a run can be his (the studio's choice is read when each run begins)
  let hollow: Model | null = null;
  try { await stage.preload(HOLLOW_MODEL, 'hollow'); const h = await stage.show(HOLLOW_MODEL, 'hollow'); stage.hide(); hollow = h.animator ? h : null; } catch (e) { console.warn('[hunt] no Hollow model: only the Huntress hunts', e); }
  /** who this run is: the body, its rig and the bone his or her sounds come from */
  let who: AntagonistId = 'huntress', anim = herAnim, rig = herAnim.rig, voiceBone = saw;
  const isHollow = (): boolean => who === 'hollow';
  const storyNow = (): typeof app.story => (who === 'hollow' ? null : app.story);       // the story is hers: in his nights it does not run
  const fx = bar ? new SawFx(saw, bar, lab.scene) : null; if (fx) for (const m of fx.solids) patchMaterial(m, { feature: 'none', fog: 'normal' });
  if (!new URLSearchParams(location.search).has('nocharwarm')) {
    warm(app, name);
    // her other two faces (docs/EXPANSION/PLAN.md, "Her three faces"): the calm one at the first meeting, the weeping one between hunts; drawn once now, so no stall when she first shows
    for (const face of ['huntress_calm', 'huntress_crying']) { await stage.preload(face); warm(app, face); }
    if (hollow) warm(app, HOLLOW_MODEL);
    // the saw's smear and smoke are hidden until she revs it, so the warm-up above never drew them: their two shaders were built the first time she did, in the middle of the hunt
    if (fx) { const parts = new Group(); parts.add(...fx.warmParts()); await lab.prepareToShow(parts); }
  }

  // ---------------------------------------------------------------------------------------------------------- the street, as she knows it
  const eye = new Vector3(), pm = new Matrix4(), frustum = new Frustum(), ball = new Sphere(new Vector3(), 1.15), vel = { x: 0, z: 0 }, contact = makeContact();
  const hiding = createHiding(app);
  // a door slammed into her (stage 4b): she reels a moment, longer the harder it hit (Amnesia, Resident Evil: a door shut in a pursuer's face)
  const herBody = { x: 0, z: 0, r: 0.34 };
  lab.gameplay.onHitHer = (_id, speed, push) => { hunt.stun(Math.min(2.2, 0.9 + 0.22 * speed)); hitHer('door', push.dx, push.dz, doorPush(push.edge, push.r, push.width, push.outer)); };
  const gp = lab.gameplay, WALLS = new Set(['wall', 'house', 'door', 'garage']);
  /** how many walls a sound came through on its way from (ax, az) to (bx, bz) (at most three are counted) */
  const wallsBetween = (ax: number, az: number, bx: number, bz: number): number => {
    let x = ax, z = az, n = 0; const d0 = Math.hypot(bx - ax, bz - az); if (d0 < 0.5) return 0; const ux = (bx - ax) / d0, uz = (bz - az) / d0; let left = d0;
    while (n < 3 && left > 0.3) { const hit = col.raycast(x, z, ux, uz, left, WALLS); if (hit >= left) break; n++; const go = hit + 0.35; x += ux * go; z += uz * go; left -= go; }
    return n;
  };
  const blocked = (ax: number, az: number, bx: number, bz: number): boolean => { const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); return d > 1 && col.raycast(ax, az, dx / d, dz / d, d, TALL) < d - 0.5; };
  const free = (x: number, z: number): boolean => { for (const c of col.query(x, z, 0.4)) if (distanceTo(c, x, z) < 0.34) return false; return true; };
  const route = (fx0: number, fz0: number, tx: number, tz: number): ReturnType<typeof findPath> => {
    const from = { x: fx0, z: fz0 }, to = { x: tx, z: tz }, half = Math.min(32, Math.max(18, Math.hypot(tx - fx0, tz - fz0) / 2 + 12));
    return findPath(buildNav(col, from, to, { cell: 0.4, half, radius: 0.32, pass: (c) => gp.passable(c) }), from, to);   // a shut door is no wall to her: she opens it
  };
  const world: HuntWorld = {
    player(out) { const p = play.player; out.x = p.x; out.z = p.z; out.vx = p.vx; out.vz = p.vz; out.yaw = p.yaw; out.speed = p.speed; out.sprinting = p.sprinting; out.torch = lab.flashlight.on; out.crouch = Number.isFinite(p.height) ? Math.max(0, Math.min(1, (1.75 - p.height) / 0.55)) : 0; out.hidden = hiding?.current?.id ?? null; },
    hideSpots: (x, z, r) => hiding?.spots(x, z, r) ?? [],
    listen(x, z) { const s = gp.sounds; return s.list.filter((e) => e.source !== 'her').map((e) => { const walls = wallsBetween(e.x, e.z, x, z); return { x: e.x, z: e.z, level: s.heard(e, x, z, walls), walls, kind: e.kind, byPlayer: e.byPlayer, at: e.at }; }).filter((h) => h.level > 0); },
    door: (x, z, heading) => gp.openAhead(x, z, heading),
    rooms(x, z) {
      const h = lab.furnisher?.houseAt(x, z), plan = h ? lab.city?.world.lib.open(h.variant)?.shell.plan : null; if (!h || !plan) return [];
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw), dx = x - h.x, dz = z - h.z, lx = dx * c - dz * s, lz = dx * s + dz * c, own = roomAt(plan, lx, lz);
      const W = (q: { x0: number; x1: number; z0: number; z1: number }): Point => { const mx = (q.x0 + q.x1) / 2, mz = (q.z0 + q.z1) / 2; return { x: h.x + mx * c + mz * s, z: h.z - mx * s + mz * c }; };
      return [...(own ? [own] : []), ...plan.rooms.filter((q) => q !== own)].map(W);
    },
    lineOfSight: (ax, az, bx, bz) => !blocked(ax, az, bx, bz),
    playerSees(x, z) {
      cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld);
      if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > SIGHT_RANGE * SIGHT_RANGE) return false;
      frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); ball.center.set(x, lab.groundY(x, z) + 1.0, z);
      return frustum.intersectsSphere(ball) && !blocked(eye.x, eye.z, x, z);
    },
    path: route,
    free,
    move(pos, dx, dz) { vel.x = dx; vel.z = dz; col.moveAndSlide(pos, vel, 1, RADIUS, contact); },
    spawnPoint(min, max, ahead) {
      const p = play.player; let best: Point | null = null, score = -1, tries = 0;
      if (ahead) {
        // where they are heading: the way they are moving, else toward the lit house, else the way they face
        const head = p.speed > 0.4 ? Math.atan2(p.vx, p.vz) : safe ? Math.atan2(safe.spot.x - p.x, safe.spot.z - p.z) : Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw));
        // first choice: out of sight (round a corner, behind a house or a trunk) a short way on; failing that, just past where the fog lets them see
        for (const [near, far, spread] of [[min, max, 0.75], [SIGHT_RANGE + 1, SIGHT_RANGE + 4, 0.35]] as const) {
          for (let i = 0, routed = 0; i < 80 && routed < 8; i++) {
            const a = head + (Math.random() * 2 - 1) * spread, r = near + Math.random() * (far - near), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
            if (!free(x, z) || this.playerSees(x, z)) continue;
            routed++; if (route(x, z, p.x, p.z).reached) return { x, z };
          }
        }
      }
      for (let i = 0; i < 80 && tries < 8; i++) {
        const a = Math.random() * Math.PI * 2, r = min + Math.random() * (max - min), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        if (!free(x, z) || this.playerSees(x, z)) continue;
        const open = !blocked(x, z, p.x, p.z), s = (open ? 2 : 0) + Math.random();          // best: in plain view of the player's back, so that turning round finds her
        if (s <= score) continue;
        tries++; if (!route(x, z, p.x, p.z).reached) continue;
        best = { x, z }; score = s; if (open) break;
      }
      return best;
    },
    cover(x, z, radius, fromX, fromZ) {
      const found: Array<Point & { d: number }> = [];
      for (const c of col.query(x, z, radius).slice()) {                                     // (a copy: `free` below asks the same index again)
        if (!HIDING.has(c.tag)) continue;
        const cx = c.kind === 'circle' ? c.x : c.cx, cz = c.kind === 'circle' ? c.z : c.cz, size = c.kind === 'circle' ? c.r : Math.min(c.hx, c.hz);
        const dx = cx - fromX, dz = cz - fromZ, d = Math.hypot(dx, dz) || 1, px = cx + (dx / d) * (size + 0.7), pz = cz + (dz / d) * (size + 0.7);
        const away = Math.hypot(px - x, pz - z); if (away <= radius && free(px, pz)) found.push({ x: px, z: pz, d: away });
      }
      found.sort((a, b) => a.d - b.d);
      return found.filter((f, i) => !found.slice(0, i).some((g) => Math.hypot(g.x - f.x, g.z - f.z) < 2.5)).slice(0, 5);
    },
    darkness: () => (lab.envName === 'blackout' ? 1 : lab.envName === 'night' ? 0.55 : 0),
  };

  // ---------------------------------------------------------------------------------------------------------- her, the noise, the screen
  const hunt = new Hunt(world, mode === 'now' ? QUICK : {}, (Math.random() * 1e9) | 0);
  const overlay = new HuntOverlay();
  const live = restPose(), want = restPose();
  let time = 0, scares: StreetScares | null = null, herWas = false;
  // her balance when something hits her (Stagger.ts): it moves her and lays its steps, knees and trunk on her before the saw pose
  const stagger = new Stagger(), ankle = { Left: 0.08, Right: 0.08 }, _fl = new Vector3(), _fr = new Vector3();
  const hitHer = (kind: Blow, dx: number, dz: number, dv: number): void => {
    if (!hunt.visible || hunt.state === 'capture' || hunt.state === 'dead') return;
    const rig = anim.rig; rig.update(); rig.worldPos('LeftFoot', _fl); rig.worldPos('RightFoot', _fr);
    if (!stagger.driving) { ankle.Left = Math.max(0.02, _fl.y - lab.groundY(_fl.x, _fl.z)); ankle.Right = Math.max(0.02, _fr.y - lab.groundY(_fr.x, _fr.z)); }
    stagger.blow(kind, dx, dz, dv, hunt.x, hunt.z, hunt.yaw, _fl, _fr);
  };
  stagger.onStep = (_side, hard) => { if (hunt.visible && !play.paused) herStep(hard ? 1.7 : 0.7); };
  herAnim.overlay = (r) => {
    if (isHollow() || !(hunt.visible || scares?.herShown || storyNow()?.herShown)) return;
    if (hunt.visible && stagger.weight > 0) applyStagger(r, stagger, (x, z) => lab.groundY(x, z), ankle);
    applySawPose(r, live, time);
  };
  // his: the head off its neck, the joints the wrong way, the reach (characters/animation/HollowPose.ts)
  const hPose = new HollowPose((Math.random() * 1e9) | 0), hState = hollowRest();
  if (hollow?.animator) hollow.animator.overlay = (r, dt) => {
    if (!isHollow() || !(hunt.visible || scares?.herShown)) return;
    if (hunt.visible && stagger.weight > 0) applyStagger(r, stagger, (x, z) => lab.groundY(x, z), ankle);
    hPose.apply(r, hState, dt);
  };
  let engine: AudioEngine | null = null, audio: HuntAudio | null = null, music: Music | null = null, levels = '';
  /** your own body's recorded sounds (audio/body): feet, clothes, breath, heart; HuntAudio's built ones stand in until they have loaded */
  let gunSnd: GunSound | null = null;
  let body: PlayerSound | null = null, gaitAt = -9, indoor = 0;
  /** the torch's switch, its loose contact and the slap that puts it right (audio/body/TorchSound.ts, fx/TorchFault.ts) */
  let torch: TorchSound | null = null; const torchAt = new Vector3();
  play.onTorch = (e) => {
    if (!torch && engine && body) torch = new TorchSound(engine, body.sfx); if (!torch || app.asHer) return;
    lab.flashlight.group.getWorldPosition(torchAt); torch.at(torchAt.x, torchAt.y, torchAt.z);
    if (e === 'press') torch.press(); else if (e === 'reseat') torch.reseat(); else torch.fault(e);
  };
  /** the town's own sounds between her hunts (audio/town): a house settling, something inside a house, a breath at a window, steps behind you, the silence */
  let rain: RainSound | null = null;
  let town: TownSounds | null = null, nearHouse: NearHouse | null = null, nearWindow: NearWindow | null = null, scanIn = 0; const wins: WindowSite[] = [];
  const view: TownView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, speed: 0, surface: 'asphalt' };
  /** her own recorded sounds (audio/her): bare feet by the ground, breath and voice by her state; the stings; the things thrown and the blocked doors */
  let memHooked = false; let her: HerSound | null = null, sting: Stinger | null = null, things: ThingSounds | null = null, hideDuck = 1, weep: WeepSound | null = null, weepWas = 'off'; const herG: GroundSample = { y: 0, surface: 'asphalt' };
  let hollowSnd: HollowSound | null = null;
  const herStep = (speed: number): void => {
    if (isHollow()) { if (hollowSnd?.ready) { lab.ground.sample(sound.x, sound.z, herG); hollowSnd.step(speed, herG.surface, !!app.glass?.at(sound.x, sound.z)); } return; }
    if (her?.ready) { lab.ground.sample(sound.x, sound.z, herG); if (her.step(speed, herG.surface, !!app.glass?.at(sound.x, sound.z))) return; } audio?.step(speed); };
  herAnim.onFootfall = (_foot, speed) => { if (!isHollow() && (hunt.visible || scares?.herShown || storyNow()?.herShown) && !play.paused) herStep(speed); };
  if (hollow?.animator) hollow.animator.onFootfall = (_foot, speed) => { if (isHollow() && (hunt.visible || scares?.herShown) && !play.paused) herStep(speed); };       // her steps are only ever heard where she really is (a scare or the first meeting shows her too)
  const ownStep = play.player.onFootstep;
  play.player.onFootstep = (foot, surface, speed, sprinting) => {
    ownStep?.(foot, surface, speed, sprinting);
    if (!app.asHer && !(play.body.clips?.driving ?? false)) {                                    // (a clip that moves her, a jump or a vault, makes its own sounds: clipFoley)
      const p = play.player, crouch = Number.isFinite(p.height) ? Math.max(0, Math.min(1, (1.75 - p.height) / 0.55)) : 0;
      const back = !play.body.shown && p.speed > 0.3 && (-Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz) < -0.3 * p.speed;
      if (body?.ready) { if (!(play.body.shown && time - gaitAt < 1)) { body.step(foot, surface as StepSurface, speed, sprinting, crouch, back, !!app.glass?.at(p.x, p.z), lab.weather.wet); town?.playerStep(view); } }   // behind the shoulder her own foot plants time the steps (below)
      else audio?.playerStep(sprinting);
    }
    // and into the sound record, for her ears: running carries, crouching hardly at all, grass and carpet soften it (Thief: soft ground is quiet)
    const p = play.player, crouched = Number.isFinite(p.height) && p.height < 1.5, soft = /grass|carpet|dirt|rug/.test(String(surface));
    const loud = (sprinting ? 1 : crouched ? 0.22 : Math.min(0.7, 0.35 + speed * 0.2)) * (soft ? 0.6 : 1);
    gp.sounds.emit(sprinting ? 'run' : 'step', p.x, p.z, loud, true, 0.15);
    if (sprinting && lab.flashlight.on) play.torchFault.jolt('sprintStep');                     // a torch carried at a run: now and then its contact jumps (fx/TorchFault)
  };
  // one sound engine to a page: under the main menu that is the menu's (made at "Click to begin"), which the hunt must never suspend, only fall silent in
  const borrowed = menuRequested(location.search);
  const wake = (): void => {
    if (engine) return;
    const made = borrowed ? app.menu?.audioEngine ?? null : new AudioEngine(app.settings.audio);
    if (!made) return;
    engine = made; audio = new HuntAudio(made); music = new Music(made); body = new PlayerSound(made); torch = new TorchSound(made, body.sfx); void made.resume();   // (the torch's banks load now, so its first click is heard)
    if (play.gun.state.owned) gunSnd = new GunSound(made, 4417, body.sfx);
  };
  const hush = (on: boolean): void => { music?.mute(on); body?.mute(on); if (borrowed) audio?.mute(on); else void (on ? engine?.suspend() : engine?.resume()); };
  window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);                   // browsers only allow sound after a click or a key
  if (navigator.userActivation?.hasBeenActive) wake();
  const herScares = createStreetScares(app, name, 'chainsaw', () => engine);                                       // between her hunts (scares/; plan of 2026-12-25)
  const hisScares = hollow ? createStreetScares(app, HOLLOW_MODEL, 'hollow-still', () => engine, { weeping: false }) : null;   // his: seen far off, at a window, round a corner; never weeping
  scares = herScares;
  /** a run begins: whose it is, from the studio's choice (or the saved run's, for Continue) */
  const use = (id: AntagonistId): void => {
    who = id === 'hollow' && hollow?.animator ? 'hollow' : 'huntress';
    const m = who === 'hollow' ? hollow! : model; anim = m.animator!; rig = anim.rig; voiceBone = who === 'hollow' ? (rig.has('Spine2') ? rig.get('Spine2') : rig.get('Hips')) : saw;
    const other = who === 'hollow' ? herScares : hisScares; other?.reset();
    scares = who === 'hollow' ? hisScares : herScares;
    hunt.profile(who === 'hollow' ? hollowHunt(level(app.settings.play.difficulty).tune) : {});
  };
  const bodyName = (): string => (isHollow() ? HOLLOW_MODEL : name);

  // ---------------------------------------------------------------------------------------------------------- what happens to the player
  const head = new Vector3(), at = new Vector3(), ahead = new Vector3();
  const sound: SawSound = { rev: 0, x: 0, y: 0, z: 0, occluded: false };
  let jolt = 0, hurt = 0, hurtSide = 1, held = 0, fall = 0, capture = 0, effort = 0, wasPaused = false;
  const release = (): void => { stagger.clear(); const g = play.grab; g.lock = false; g.slow = 1; g.ox = g.oy = g.oz = g.yaw = g.pitch = g.roll = 0; jolt = hurt = held = fall = capture = 0; };
  const sideOfHer = (): number => (wrapAngle(Math.atan2(-(hunt.x - play.player.x), -(hunt.z - play.player.z)) - play.player.yaw) > 0 ? -1 : 1);

  const happen = (e: HuntEvent): void => {
    switch (e) {
      case 'spawn': stagger.clear(); void stage.show(bodyName()); stage.current?.setStyle(isHollow() ? 'hollow' : 'chainsaw'); Object.assign(live, restPose()); Object.assign(hState, hollowRest()); release(); overlay.clear(); break;
      case 'seen': { const d = Math.hypot(hunt.x - play.player.x, hunt.z - play.player.z); if (!sting?.play(d < 6 ? 'close' : 'seen', d < 6 ? () => (isHollow() ? hollowSnd?.cue('seen') : her?.shout('her_hiss', -2)) : undefined)) audio?.sting(); body?.startle(); play.body.reactions.happen('seen'); break; }
      case 'found': hiding?.out(); if (!sting?.play('found', () => (isHollow() ? hollowSnd?.cue('seen') : her?.shout('her_growl', 0)))) audio?.sting(); body?.startle(); break;
      case 'freeze': hollowSnd?.cue('freeze'); break;                                                // he stops dead under your eyes (Hunt.unnaturalPause)
      case 'unfreeze': hollowSnd?.cue('unfreeze'); break;
      case 'lunge': hollowSnd?.cue('lunge'); break;                                    // she pulled the door open, or looked under: out you come
      case 'yank': audio?.yank(); break;
      case 'catch': audio?.catches(); break;
      case 'windup': if (!isHollow()) { audio?.swing(); her?.effort('swing'); } break;
      case 'force': if (isHollow()) hollowSnd?.cue('hit'); else her?.effort('shove'); break;
      case 'wound': if (lab.flashlight.on) play.torchFault.jolt('blow'); audio?.wound(); hurtSide = sideOfHer(); overlay.hit(hurtSide); jolt = 1.5; hurt = 1; break;
      case 'kill': if (isHollow()) hollowSnd?.cue('take'); else audio?.kill(); hurtSide = sideOfHer(); overlay.hit(hurtSide); jolt = 1.4; capture = 0; break;
      case 'despawn': stagger.clear(); stage.hide(); if (!isHollow()) audio?.farRev(); release(); overlay.clear(); break;             // gone, but you hear her rev somewhere off
      case 'shotHit': if (isHollow()) hollowSnd?.cue('hit'); else her?.shout('her_pain', 0); break;                                              // the revolver hit her (src/gun; GUN_PLAN.md)
      default: break;
    }
  };

  // ---------------------------------------------------------------------------------------------------------- the player's revolver (src/gun, GUN_PLAN.md)
  // the shot is heard over the town (the street's sound record, SoundEvents: `shot`), a hit folds her and stalls the saw (Hunt.shot), a shot heard
  // while she is away brings her back soon; a dry click and the hammer thumbed back are heard a few metres off
  const gunSound = (): GunSound | null => (gunSnd ??= engine && body ? new GunSound(engine, 4417, body.sfx) : null);   // (made when the gun is first used, if it was given after the sounds began)
  const soft = (): boolean => { const sf = play.player.surface as string; return sf === 'grass' || sf === 'carpet' || sf === 'leaves' || sf === 'dirt'; };
  play.onShot = (s, o) => {
    const p = play.player;
    if (s.result !== 'bang') { gp.sounds.emit('click', p.x, p.z, 0.6, true, 0.1); gunSound()?.dry(); return; }
    gp.sounds.emit('shot', p.x, p.z, 1, true, 0.4); hunt.heardShot(); gunSound()?.shot(indoor);
    if (o?.stop === 'her' && hunt.shot(p.x, p.z) !== 'none') hitHer('shot', hunt.x - p.x, hunt.z - p.z, SHOT_PUSH);   // a bullet hardly pushes: the fold and the knees are what show
  };
  play.onCasings = (n) => { const p = play.player; gp.sounds.emit('fall', p.x, p.z, Math.min(0.2, 0.06 * n), true, 0.6); gunSound()?.eject(); gunSound()?.casings(n, soft()); };   // brass on the floor: a light clatter, a few metres
  play.onReload = (e) => { if (e === 'opened') gunSound()?.mech('open'); else if (e === 'closed') gunSound()?.mech('close'); else if (e === 'loaded') gunSound()?.mech('round'); };
  play.onCock = () => { const p = play.player; gp.sounds.emit('click', p.x, p.z, 0.35, true, 0.1); gunSound()?.cock(); };

  // ---------------------------------------------------------------------------------------------------------- the way out
  const goalOn = new URLSearchParams(location.search).get('goal') !== '0', mv = new Vector3();
  let safe: SafeHouseView | null = null, started = false, winT = -1;
  const home = { x: 0, z: 0, yaw: 0 };                                            // where this game began
  const newGoal = (): void => {
    safe?.dispose(); safe = null; const city = lab.city; if (!goalOn || !city) return;
    const fixed = ctl.finalGoal?.() ?? null; if (fixed) { safe = new SafeHouseView(fixed, city.world, lab.scene, lab.atmosphere, (o) => lab.prepareToShow(o)); overlay.objective(AIM); return; }   // the final pursuit: his house
    const from = play.player, spot = findSafeHouse(city.world, from, 150, 230) ?? findSafeHouse(city.world, from, 90, 330);
    if (spot) { safe = new SafeHouseView(spot, city.world, lab.scene, lab.atmosphere, (o) => lab.prepareToShow(o)); overlay.objective(AIM); }
  };
  /** CONTINUE: the same lit house as before (it is plain data, and the same city builds the same house there); a new one if it cannot be had. */
  const keepGoal = (spot: SafeHouse | null): void => {
    safe?.dispose(); safe = null; const city = lab.city; if (!goalOn || !city) return;
    if (!spot || !city.world.lib.variants[spot.variant] || ctl.finalGoal?.()) { newGoal(); return; }
    safe = new SafeHouseView(spot, city.world, lab.scene, lab.atmosphere, (o) => lab.prepareToShow(o)); overlay.objective(AIM);
  };
  /** where the mark for the house goes on the screen: over it, or at the edge on its side; gone once you are near and looking at it */
  const markAt = (s: SafeHouse): { x: number; y: number; metres: number } | null => {
    cam.updateMatrixWorld(); mv.set(s.x, s.house.y + 3.4, s.z).applyMatrix4(cam.matrixWorldInverse);
    let nx = mv.x >= 0 ? 0.94 : -0.94, ny = -0.15;                                            // behind you
    if (mv.z < -0.2) { mv.applyMatrix4(cam.projectionMatrix); nx = Math.max(-0.94, Math.min(0.94, mv.x)); ny = Math.max(-0.82, Math.min(0.84, mv.y)); }
    const metres = Math.hypot(s.x - play.player.x, s.z - play.player.z);
    return metres < 32 && mv.z > -1 && mv.z < 1 && Math.abs(mv.x) < 0.9 ? null : { x: (nx + 1) / 2, y: (1 - ny) / 2, metres };      // (projected: |z| < 1 is in front)
  };
  // the endings' last shots (EndingShot.ts): held on the porch of the lit house, then the card
  let shot: { kind: EndingKind; t: number; place: EndingPlace; side: number; torch: boolean; her: boolean; screen: HTMLDivElement | null } | null = null, endKind: EndingKind | null = null;
  // the end credits (src/ui/CreditsRoll.ts): after the card of an ending that finishes the game, the names roll over their own music; then the main menu
  let roll: CreditsRoll | null = null, rollMusic: CreditsMusic | null = null, rollDuck = 0, rollAsked = 0;
  const endRoll = (): void => { const r = roll; roll = null; r?.dispose(); if (music) music.held = false; if (engine) { engine.setStreetDuck(1, 2); engine.setBusDuck('music', 1, 2); } };
  const afterRoll = (): void => {
    if (app.menu) { app.menu.backToMainMenu(); return; }                            // (the run was cleared when the lit house was reached: the menu offers a new game, not CONTINUE)
    endRoll(); overlay.prompt('play again');                                       // the bare hunt (?hunt) has no menu: the card asks for another run, as before
  };
  const rollCredits = async (): Promise<void> => {
    const asked = ++rollAsked; let data: CreditsFile = {};
    try { const r = await fetch('credits.json', { cache: 'no-cache' }); if (r.ok) data = (await r.json()) as CreditsFile; } catch { /* offline in development: the roll still has its own lines */ }
    if (asked !== rollAsked || winT < 0 || roll) return;                            // another run began while the list was read
    if (music) music.held = true;                                                  // the game's own layers step aside for the credits' piece
    if (engine) rollMusic ??= new CreditsMusic(engine);
    roll = new CreditsRoll(data, rollMusic); roll.onDone = afterRoll; rollDuck = 0;
  };
  const card = (kind: EndingKind): void => { if (kind === 'truth') overlay.end('THE NIGHT ENDS', '#e9dfcc', 'rgba(255,236,205,.35)', null); else overlay.escape(null); void rollCredits(); };
  const startShot = (kind: EndingKind): void => {
    endKind = kind; overlay.clear(); const s = safe?.spot; if (!s) { card(kind); return; }
    const dx = s.x - s.house.x, dz = s.z - s.house.z, L = Math.hypot(dx, dz) || 1;
    shot = { kind, t: 0, place: { spot: { x: s.x, y: lab.groundY(s.x, s.z), z: s.z }, out: { x: dx / L, z: dz / L } }, side: Math.random() < 0.5 ? -1 : 1, torch: lab.flashlight.on, her: false, screen: null };
    lab.flashlight.setOn(false); Object.assign(play.intro, { on: true, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0, breath: 0, viewK: 0 });
    if (typeof document !== 'undefined') { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;background:#000;opacity:1'; document.body.append(d); shot.screen = d; }
  };
  const shotEye = { x: 0, y: 0, z: 0 };
  const runShot = (dt: number): void => {
    const S = shot; if (!S) return; S.t += dt;
    const L = endingAt(S.kind, S.t, S.place, S.side), I = play.intro, p = play.player; p.eye(1, shotEye);
    I.ox = L.cam.x - shotEye.x; I.oy = L.cam.y - shotEye.y; I.oz = L.cam.z - shotEye.z; I.yaw = L.cam.yaw - p.yaw; I.pitch = L.cam.pitch - p.pitch;
    if (L.her) {                                                                                     // the Escape: her weeping where the player left her
      if (!S.her) { S.her = true; if (isHollow()) { void stage.show(HOLLOW_MODEL); stage.current?.setStyle('hollow-still'); } else { void stage.show('huntress_crying'); stage.current?.setStyle('crying'); weep?.weep(); weep?.plead(PLEAD.escape); } }   // his Escape: he stands where you left him, watching
      const y = lab.groundY(L.her.x, L.her.z); stage.setPose(L.her.x, y, L.her.z, L.her.yaw); stage.gaze = false; const a = stage.current?.animator; if (a) a.speed = 0; weep?.at(L.her.x, y, L.her.z, false);
    }
    if (!L.lit && safe) { safe.dispose(); safe = null; }                                             // the Truth: the light that would not go off goes off
    if (S.screen) { S.screen.style.background = L.white > L.black ? '#f2efe8' : '#000'; S.screen.style.opacity = Math.max(L.black, L.white).toFixed(3); }
    if (S.t >= (S.kind === 'escape' ? ENDING.escape.length : ENDING.truth.length)) {
      shot = null; Object.assign(play.intro, { on: false, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0, breath: 1, viewK: 0 }); lab.flashlight.setOn(S.torch);
      if (S.her) { stage.hide(); if (!isHollow()) weep?.gone(); } S.screen?.remove(); card(S.kind);
    }
  };
  const win = (): void => { winT = 0; hunt.stop(); scares?.reset(); stage.hide(); release(); startShot('escape'); audio?.door(); };
  const ctl = { finalGoal: null as (() => SafeHouse | null) | null };
  const again = (): boolean => {
    if (winT < 0 || !overlay.ready || play.paused || roll || !overlay.asking) return false;
    winT = -1; rollAsked++; endRoll(); hunt.restart(); scares?.reset(); release(); overlay.clear(); play.player.teleport(home.x, home.z, home.yaw, 0); newGoal();
    return true;
  };

  const retry = (): boolean => {
    if (hunt.state !== 'dead' || !overlay.ready || play.paused) return false;
    const c = hunt.checkpoint; hunt.retry(); scares?.reset(); release(); overlay.clear(); stage.hide();
    if (storyNow()?.finalPursuit) { play.player.teleport(home.x, home.z, home.yaw, 0); newGoal(); return true; }     // the Lost ending: the same night again, from where it began
    play.player.teleport(c.x, c.z, c.yaw, 0.02); if (safe) overlay.objective(AIM, 5);
    return true;
  };
  window.addEventListener('keydown', (e) => { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !retry()) again(); });
  window.addEventListener('mousedown', (e) => { if (e.button === 0 && !retry()) again(); });

  app.onFrame.unshift((dt) => {                                                                    // before the stage animates her
    if (roll) {                                                                     // the credits run under the pause card too, held still while it is up
      roll.update(dt, play.paused);
      if (engine && roll && !play.paused && (rollDuck -= dt) <= 0) { rollDuck = 1; engine.setStreetDuck(0.3, 2.5); engine.setBusDuck('music', 1, 1); }   // the street (and the rain) stays, low, under the music
    }
    if (app.asHer) {                                                                // you are her (PlayAsHer.ts): there is nothing hunting you
      if (started) { started = false; winT = -1; rollAsked++; endRoll(); safe?.dispose(); safe = null; hunt.restart(); scares?.reset(); release(); overlay.clear(); }
      return;
    }
    const cutscene = !!shot || !!storyNow()?.remembering;                            // (the story's memory or an ending's last shot has the camera: the run goes on under it)
    if (!play.active || (play.intro.on && !cutscene)) {                             // the menu has the camera, or the street has been left: nothing is out there
      if (started) { started = false; winT = -1; rollAsked++; endRoll(); safe?.dispose(); safe = null; hunt.restart(); scares?.reset(); release(); overlay.clear(); stage.hide(); fx?.update(0, 0, true); }
      if (engine && !wasPaused) { wasPaused = true; hush(true); }
      return;
    }
    if (engine) {
      if (play.paused !== wasPaused) { wasPaused = play.paused; hush(play.paused); }
      const now = `${app.settings.audio.master}/${app.settings.audio.ambience}/${app.settings.audio.music}`; if (now !== levels) { levels = now; engine.setLevels(app.settings.audio); }
    }
    if (play.paused) { anim.speed = 0; return; }
    if (!started) {
      const r = app.resumeRun; app.resumeRun = null;
      use(asAntagonist(new URLSearchParams(location.search).get('antagonist') ?? app.settings.play.antagonist));   // (`?antagonist=hollow`: his night straight away, for trying it)                              // who hunts this run (MenuDirector puts a saved run's back into the settings for Continue)
      if (app.story) app.story.off = isHollow();
      started = true; hunt.tune(level(app.settings.play.difficulty).tune); gp.sounds.carryOver.shot = hunt.cfg.shotCarry;                                   // CONTINUE (menu/MenuDirector): the run's own start and house, not new ones from here
      if (r) { home.x = r.home.x; home.z = r.home.z; home.yaw = r.home.yaw; keepGoal(r.goal); } else { home.x = play.player.x; home.z = play.player.z; home.yaw = play.player.yaw; newGoal(); music?.cue('prologue', 0.55); }   // a new game opens on the arrival theme
      storyNow()?.begin(!!r);                                                          // the quiet at the start of a run, and the first meeting (src/story)
      scares?.tune(app.settings.play.difficulty);
    }
    const story = isHollow() ? null : app.story;
    hunt.holdReturn = (scares?.director.holdHunt ?? false) || (story?.holdHunt ?? false);   // a street scare is playing, or the quiet at the start of a run, or the first meeting: she waits
    lab.weather.mood.hunting = hunt.visible; lab.weather.mood.final = !!story?.finalPursuit; hunt.masking = lab.weather.rain;   // the rain: harder while she is out (atmosphere/Weather.ts), and it covers quiet sounds
    hunt.update(dt); time += dt; safe?.update(time);
    if (stagger.busy) {
      if (!hunt.visible || hunt.state === 'capture' || hunt.state === 'dead') stagger.clear();
      else {
        if (stagger.driving && hunt.state !== 'stagger' && hunt.speed > 0.2) stagger.release();   // she has gone on: the gait takes her legs back
        stagger.update(dt, hunt.yaw);
        if (stagger.driving) { hunt.shove(stagger.x - hunt.x, stagger.z - hunt.z); if (Math.hypot(stagger.x - hunt.x, stagger.z - hunt.z) > 0.005) stagger.stopAt(hunt.x, hunt.z); }   // a wall stops her
      }
    }
    scares?.frame(dt, { idle: hunt.enabled && hunt.state === 'dormant' && winT < 0 && !(story?.meeting ?? false), met: hunt.met, returnIn: Math.max(hunt.returnIn, story?.quietLeft ?? 0), paused: false, goalDistance: safe ? Math.hypot(safe.spot.x - play.player.x, safe.spot.z - play.player.z) : Infinity, quiet: !hunt.met && (story?.quietLeft ?? 0) > 0 });
    if (safe && winT < 0 && !ctl.finalGoal?.() && hunt.state !== 'capture' && hunt.state !== 'dead' && Math.hypot(safe.spot.x - play.player.x, safe.spot.z - play.player.z) < ARRIVE) win();
    runShot(dt);
    if (winT >= 0) { if (winT < 2.8 && winT + dt >= 2.8 && endKind !== 'truth' && !isHollow()) audio?.farRev(); winT += dt; }                  // and out there, she is still looking (not once the night has ended)
    hiding?.frame(dt);
    if (hunt.visible) { herBody.x = hunt.x; herBody.z = hunt.z; gp.her = herBody; } else gp.her = null;
    for (const e of hunt.events) happen(e);
    const p = play.player, rev = hunt.visible ? hunt.rev : 0;
    if (hunt.visible) {
      stage.setPose(hunt.x, lab.groundY(hunt.x, hunt.z), hunt.z, hunt.yaw); anim.speed = hunt.speed; stage.gaze = GAZE.has(hunt.state);   // her eyes on the player only once she has them (Perception.ts: she does not know where they are before)
      want.lift = hunt.lift; want.shake = hunt.shake; want.yank = hunt.yank; want.twist = hunt.twist; want.lean = hunt.lean; want.headTilt = hunt.headTilt;
      easePose(live, want, dt);
      if (isHollow()) {                                                                               // his pose: still or moving, held under your eyes, the long arm out to take you
        const reach = hunt.state === 'attack' ? Math.min(1, hunt.t / 0.2) : hunt.state === 'capture' ? 1 : 0, ease = Math.min(1, dt * (reach > hState.reach ? 14 : 3));
        hState.reach += (reach - hState.reach) * ease; hState.pause = hunt.pause; hState.still += ((hunt.speed < 0.15 ? 1 : 0) - hState.still) * Math.min(1, dt * 5);
        hState.hunt += ((hunt.state === 'charge' ? 1 : 0) - hState.hunt) * Math.min(1, dt * 4); hState.tilt = hunt.state === 'observe' || hunt.state === 'search' ? hunt.headTilt * 0.35 : 0;
        stage.current?.setStyle(hunt.speed < 0.05 && (hunt.state === 'observe' || hunt.pause > 0.5) ? 'hollow-still' : 'hollow');
      }
    } else if (scares?.herShown || story?.herShown) {                                                   // a scare shows her: the saw hangs from her hands, the engine off
      if (!herWas) { Object.assign(live, restPose()); Object.assign(want, restPose()); }
      easePose(live, want, dt);
    }
    const shownByScare = !hunt.visible && (!!scares?.herShown || !!story?.herShown); herWas = shownByScare;
    fx?.update(dt, rev, !hunt.visible && !shownByScare);

    // the camera: nothing until a blow lands; in her grip it turns to her face, takes the hits and goes down
    const g = play.grab, taken = hunt.state === 'capture' || hunt.state === 'dead';
    if (hunt.state === 'capture') {
      for (const beat of [0.75, 1.35]) if (capture < beat && hunt.t >= beat) jolt = 1.2;
      if (capture < 1.6 && hunt.t >= 1.6) { if (story?.finalPursuit) overlay.lost(); else overlay.death(); }   // caught in the final pursuit: the Lost ending
      capture = hunt.t; const u = Math.min(1, Math.max(0, (hunt.t - 1.5) / 0.8)); fall = u * u * (3 - 2 * u);
    } else if (hunt.state === 'dead') fall = 1;
    held = taken ? Math.min(1, held + dt / 0.35) : 0;
    jolt *= Math.exp(-6 * dt); hurt = Math.max(0, hurt - dt / 2.5);
    g.lock = taken || winT >= 0 || lab.gameplay.examining;                              // (examining something: gameplay/Examine)
    g.slow = winT >= 0 ? 0 : hunt.visible && hunt.wounds > 0 ? 0.86 - 0.36 * hurt : 1;
    g.ox = jolt * Math.sin(time * 53) * 0.035; g.oy = -0.95 * fall - 0.06 * jolt; g.roll = 0.5 * fall + jolt * Math.sin(time * 41) * 0.055 + hurt * 0.07 * hurtSide;
    if (hiding?.current) { g.slow = 0; if (hiding.current.kind === 'bed') g.oy -= HIDE.underBed; }
    if (app.windows?.climbing) { g.slow = 0; g.oy -= app.windows.dip; }
    if (app.squeeze?.busy) { g.slow = 0; g.oy -= app.squeeze.dip; }
    if (app.fenceClimb?.busy) { g.slow = 0; g.oy += app.fenceClimb.rise; g.roll += app.fenceClimb.roll; }   // over a tall fence: the eye up over the top and down the far side (gameplay/FenceClimb.ts)                       // side-on through a gap in a fence (gameplay/Squeeze.ts)                     // climbing through a window: head down under the sash (gameplay/Windows.ts)   // hidden: still, and under a bed the eye near the floor (hidden is always first person, where oy is metres)
    if (taken) {
      if (rig.has('Head')) rig.get('Head').getWorldPosition(head); else head.set(hunt.x, lab.groundY(hunt.x, hunt.z) + 1.55, hunt.z);
      const dx = head.x - cam.position.x, dz = head.z - cam.position.z, k = held * held * (3 - 2 * held);
      g.yaw = wrapAngle(Math.atan2(-dx, -dz) - p.yaw) * k;
      g.pitch = (Math.atan2(head.y - cam.position.y, Math.max(0.3, Math.hypot(dx, dz))) - p.pitch) * k;
    } else g.yaw = g.pitch = 0;

    effort += ((p.sprinting ? 1 : 0) - effort) * Math.min(1, dt * (p.sprinting ? 0.5 : 0.22));
    if (audio && engine) {
      cam.getWorldPosition(at); cam.getWorldDirection(ahead); engine.setListener(at.x, at.y, at.z, ahead.x, ahead.y, ahead.z);
      voiceBone.getWorldPosition(head); const there = hunt.visible || shownByScare;
      sound.rev = rev; if (there) { sound.x = head.x; sound.y = head.y; sound.z = head.z; } sound.occluded = there && blocked(at.x, at.z, sound.x, sound.z);
      audio.ownBody = !body?.ready; audio.frame(dt, sound, hunt.fear, effort, hunt.state !== 'dead');
    }
    if (body && engine) {
      // inside a house (on its boards or tiles, not the front step): the room's reverb, not the street's
      const fl = gp.floors.at(p.x, p.z, p.y + 0.3, 1.0), inRoom = !!fl && fl.surface !== 'concrete' ? 1 : 0;
      indoor += (inRoom - indoor) * Math.min(1, dt * 4); engine.setSpace(indoor);
      body.setVoice(protagonist(app.settings.play.protagonist).build === 'male' ? 'm' : 'f');
      // behind the shoulder, the steps fall when her feet do (her animator's own foot plants)
      const an = play.body.animator; if (an && !(an as { _footSound?: boolean })._footSound) {
        (an as { _footSound?: boolean })._footSound = true; const was = an.onFootfall;
        an.onFootfall = (foot, speed) => { was?.(foot, speed); if (!play.body.shown || !body?.ready || app.asHer || play.paused) return; gaitAt = time; const q = play.player, crouch = Number.isFinite(q.height) ? Math.max(0, Math.min(1, (1.75 - q.height) / 0.55)) : 0; body.step(foot === 'Left' ? 0 : 1, q.surface as StepSurface, q.speed, q.sprinting, crouch, false, !!app.glass?.at(q.x, q.z), lab.weather.wet); town?.playerStep(view); };
      }
      clipFoley(play.body.clips?.current ?? null, (e) => { if (e === 'takeoff') body?.takeoff(p.surface as StepSurface); else { body?.land(p.surface as StepSurface, e === 'land-heavy' ? 1 : 0.5); gp.sounds.emit('fall', p.x, p.z, e === 'land-heavy' ? 0.55 : 0.35, true, 0.2); if (lab.flashlight.on) play.torchFault.jolt(e === 'land-heavy' ? 'heavy' : 'land'); } });
      if (p.bumpImpact > 0.6) { body.bump(p.bumpImpact); if (lab.flashlight.on) play.torchFault.jolt('bump'); }
      const herD = hunt.visible ? Math.hypot(hunt.x - p.x, hunt.z - p.z) : Infinity, hid = !!hiding?.current;
      // the town: what is near (a walk-in house, a window), looked up four times a second
      town ??= new TownSounds(engine, body.sfx); town.quietDistant = (sec) => app.menu?.quietDistant(sec);
      if (!her) {
        her = new HerSound(engine, body.sfx); sting = new Stinger(engine, body.sfx); sting.builtCluster = () => audio?.sting(); const th = (things = new ThingSounds(engine, body.sfx)), c = { x: 0, z: 0 };
        const walls = (x: number, z: number): boolean => blocked(p.x, p.z, x, z);
        if (app.throwing) { app.throwing.onThrow = () => th.thrown(); app.throwing.onLand = (m, x, y, z, loud) => th.land(m, x, y, z, loud, walls(x, z)); }
        if (app.drawers) app.drawers.onChange = (what, x, y, z) => th.drawer(what, x, y, z);
        if (app.windows) app.windows.onChange = (what) => { const f = play.player; th.window(what, f.x - Math.sin(f.yaw) * 0.6, f.y + 1.1, f.z - Math.cos(f.yaw) * 0.6); };
        if (app.barricade) app.barricade.onChange = (what, id) => { const r = gp.doors.get(id); if (!r) return; r.door.centre(c); th.block(what, c.x, lab.groundY(c.x, c.z) + 1, c.z, walls(c.x, c.z)); };
      }
      // her one word in the story's memory, as she turns to whoever has come in (audio/her/HerSpeech.ts)
      if (!memHooked && app.story) { memHooked = true; app.story.onMemoryBeat.push((beat) => { if (beat === 'look') her?.remembered(MEMORY_LINE.bank, MEMORY_LINE.db, MEMORY_LINE.at); }); }
      // her: where she is, what is between you, her breath by her state; hidden, the street falls away as she comes near the place you are in
      const there = hunt.visible || !!scares?.herShown || !!story?.herShown, cover: Cover = hid ? (hiding!.current!.kind === 'bed' ? 'bed' : 'cupboard') : sound.occluded ? 'building' : 'none';
      let hisDuck = 1;
      if (isHollow()) {                                                                               // his: no voice, no breath; the cracks of his joints, and the street gone quiet round him
        hollowSnd ??= new HollowSound(engine, body.sfx);
        if (there) hollowSnd.at(sound.x, lab.groundY(sound.x, sound.z), sound.z, cover);
        hollowSnd.frame(dt, hunt.visible ? hunt.mind : 'dormant', Math.hypot(sound.x - p.x, sound.z - p.z), hunt.visible); hisDuck = hollowSnd.duck;
      } else {
        if (there) her.at(sound.x, lab.groundY(sound.x, sound.z), sound.z, cover);
        her.frame(dt, hunt.visible ? hunt.mind : 'dormant', Math.hypot(sound.x - p.x, sound.z - p.z), hunt.memory.age, hid);
      }
      sting?.frame(dt);
      // her weeping between hunts (scares/Weeping.ts): the crying at her, the dead stop and the silence before she rises
      weep ??= new WeepSound(engine, body.sfx); const W = (scares?.scares.weeping as Weeping | undefined) ?? null, ws = W?.state ?? 'off';
      if (ws !== weepWas) { if (ws === 'weeping') weep.weep(); else if (ws === 'hush') weep.hush(); else if (weepWas === 'hush') weep.risen(); else weep.gone(); weepWas = ws; }
      if (W?.busy) weep.at(W.x, lab.groundY(W.x, W.z), W.z, blocked(p.x, p.z, W.x, W.z)); weep.frame(dt, W?.meter ?? 0);
      const wantDuck = Math.min(hisDuck, hid && herD < 9 ? 0.15 + 0.85 * Math.max(0, Math.min(1, (herD - 2.5) / 6.5)) : 1);
      if (!sting?.holding && Math.abs(wantDuck - hideDuck) > 0.03) { hideDuck = wantDuck; engine.setStreetDuck(hideDuck, 0.8); engine.setBusDuck('music', 0.4 + 0.6 * hideDuck, 0.8); }
      if ((scanIn -= dt) <= 0) {
        scanIn = 0.25; nearHouse = null; nearWindow = null;
        for (const h of lab.furnisher?.known.values() ?? []) { const d = Math.hypot(h.x - p.x, h.z - p.z) - h.r; if (d < 16 && (!nearHouse || d < nearHouse.d)) nearHouse = { id: h.id, x: h.x, y: h.y, z: h.z, d }; }
        if (lab.city) for (const w of windowsNear(lab.city.world, p.x, p.z, 3, wins)) { const d = Math.hypot(w.x - p.x, w.z - p.z); if (!nearWindow || d < nearWindow.d) nearWindow = { id: w.id, x: w.x, y: w.y, z: w.z, nx: w.nx, nz: w.nz, d }; }
      }
      cam.getWorldDirection(ahead); { const l = Math.hypot(ahead.x, ahead.z) || 1; view.fx = ahead.x / l; view.fz = ahead.z / l; } view.x = p.x; view.y = p.y; view.z = p.z; view.speed = p.speed; view.surface = p.surface as StepSurface;
      const calm = hunt.state === 'dormant' && winT < 0 && !(story?.meeting ?? false) && !(scares?.director.busy ?? false) && !hiding?.current;
      town.frame(dt, view, { indoor, calm, walking: p.speed > 0.6, house: nearHouse, window: nearWindow });
      // the rain (audio/town/RainSound.ts): the street's rain by how hard it falls, the roof above you indoors, the pane at a window, a downspout by a house
      rain ??= new RainSound(engine, body.sfx);
      rain.frame(dt, { rain: lab.weather.rain, indoor, x: p.x, y: p.y, z: p.z, window: nearWindow, house: nearHouse ? { x: nearHouse.x, y: nearHouse.y, z: nearHouse.z, r: Math.max(0, Math.hypot(nearHouse.x - p.x, nearHouse.z - p.z) - nearHouse.d) } : null });
      body.frame(dt, { x: p.x, y: p.y, z: p.z, yaw: play.body.shown ? play.body.heading : p.yaw, indoor, effort: p.sprinting ? 1 : p.speed > 2.3 ? 0.6 : p.speed > 0.25 ? 0.15 : 0, fear: hunt.fear, hiding: hid, near: hid && herD < 4.5, alive: hunt.state !== 'dead' }, p.surface as StepSurface, p.speed);
    }
    // the score (audio/MusicPlan.ts): near silence while exploring, the safe-room theme at the lit house, tension when she is about
    const toGoal = safe ? Math.hypot(safe.spot.x - p.x, safe.spot.z - p.z) : Infinity;
    music?.frame(dt, { fear: hunt.fear, state: hunt.state, safe: winT >= 0 || (toGoal < 14 && hunt.fear < 0.05), hush: (story?.meeting ?? false) || (isHollow() && hunt.pause > 0.5) });   // he holds still: so does the score
    overlay.marker(safe && winT < 0 && !taken ? markAt(safe.spot) : null);
    overlay.update(dt, hunt.fear, body?.ready ? body.pulse : audio?.pulse ?? 0, hunt.visible && hunt.wounds > 0);
  });

  const end = (kind: 'escape' | 'truth'): void => {
    if (kind === 'escape') { win(); return; }
    winT = 0; hunt.stop(); scares?.reset(); stage.hide(); release(); startShot('truth');
  };
  return { get who() { return who; }, get hollowSound() { return hollowSnd; }, get finalGoal() { return ctl.finalGoal; }, set finalGoal(f) { ctl.finalGoal = f; }, refreshGoal: () => { if (started && winT < 0) newGoal(); }, end, hunt, world, overlay, retry, again, hiding, stagger, hit: hitHer, her: { name, fx }, get scares() { return scares; }, get audio() { return audio; }, get body() { return body; }, get torchSound() { return torch; }, get town() { return town; }, get rain() { return rain; }, get herSound() { return her; }, get sting() { return sting; }, get things() { return things; }, get weep() { return weep; }, get music() { return music; }, get goal() { return safe?.spot ?? null; }, get won() { return winT >= 0; }, get credits() { return roll; }, get home() { return started ? { ...home } : null; } };
}
