/**
 * You, seen from behind (the third-person view): the chosen protagonist walks where you walk, holds the torch where you look, and the camera rides over their
 * shoulder (camera/OrbitCamera.ts, all the way round them). Which way they face and how they start, stop and turn is player/locomotion. The light is the game's own flashlight moved into their hand, so the shadows, the haze and what the Huntress can see all follow it.
 * The change from first person eases, except while the pause card is up, where it shows at once.
 */
import { Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { TALL } from '../characters/encounter/SightingHost';
import { SurvivorFigure } from '../hunt/SurvivorFigure';
import { Performer, type Acting } from './acting';
import type { LabApp } from '../lab/LabApp';
import { armYaw, CHASE, wrap, type Shot } from './chase';
import { attention, OrbitCamera } from '../camera/OrbitCamera';
import { distanceToCapsule, fadeForDistance } from '../characters/DitherFade';
import { Locomotion, wishFromKeys, type Drive, type Wish } from './locomotion/Locomotion';
import { FootPlanter } from '../characters/animation/FootPlanter';
import { ClipLayer, MASKS } from '../characters/animation/ClipLayer';
import { MocapClips } from './MocapClips';
import { chooseMove, Reactions, type Move } from './locomotion/Moves';
import { approachPath, DOOR_REACH, DoorReach, standPoint, type DoorLike } from './locomotion/DoorReach';
import { LocoDebug, locoDebugRequested } from './locomotion/LocoDebug';
import { protagonist } from './protagonists';
import { makeSpring, springStep } from '../camera/Spring';

const FORWARD = new Vector3(0, 0, -1);
/** the head joint of the person the camera heights in chase.ts were set for (the survivor) */
const HEAD = 1.55;
/** the torch's beam meets the middle of the picture this far off (m) */
const CONVERGE = 9;
/** how quickly the torch arm follows the view (rad/s of a critically damped spring): the hand trails the eyes by about a fifth of a second (Smeets et al. 1996: 170-240 ms) */
const FOLLOW = 13;
/** crouched, the camera comes down by this share of how far her head has (a little less, so the view stays over her shoulder rather than behind her ear) */
const CROUCH_CAMERA = 0.85;

export class PlayerBody {
  private figure: SurvivorFigure | null = null;
  private readonly performer = new Performer(); private acting: Acting | null = null;
  /** the same reading of the moment for your own hand in first person (its own instance, so the two views do not tug at one state) */
  private readonly fpPerformer = new Performer(11); private lastHeading = 0; private turn = 0;
  private who = ''; private loading = ''; private taller = 0;
  /** 0 your own eyes .. 1 over the shoulder */
  private k = 0;
  private run = 0; private took = 0; private fresh = true;
  /** which way they face and how they get about (stepped with the body, PlayMode's fixed steps) */
  readonly loco = new Locomotion();
  /** the camera round them */
  readonly orbit = new OrbitCamera();
  /**
   * For the torch's own system (and the head): where to look, as a view yaw / pitch, and how much (1 = where the camera looks; 0 = straight ahead where they
   * are going, once the camera has been swung round in front of them). Updated each frame before the figure is posed.
   */
  readonly lookTarget = { yaw: 0, pitch: 0, weight: 1 };
  /** Q / E held, against the view: -1 lean out left, +1 right (PlayMode) */
  leanKeys = 0;
  private readonly wish: Wish = { x: 0, z: 0, sprint: false, focus: false, viewYaw: 0 };
  /** a clip that moves her: its travel as a velocity (world m/s, from the last frame's pose) and whether it has the body */
  private readonly rootVel = { x: 0, z: 0 }; private clipDriving = false; private pushing = false; private readonly pushed = { x: 0, z: 0 };
  private readonly still: Drive = { x: 0, z: 0, sprint: false, decel: 20 }; private readonly rm = new Vector3();
  private readonly moved = { vx: 0, vz: 0, speed: 0, sprinting: false };
  private readonly shot: Shot = { back: 0, side: 0, height: 0 };
  private readonly at = new Vector3(); private readonly dir = new Vector3(); private readonly q = new Quaternion();
  /** where the torch arm is pointing, as a view yaw / pitch, trailing the view; and how fast the view itself is being swung about */
  /** how far her head is down from standing (m), crouched */
  private crouchK = 0;
  private readonly ay = makeSpring(); private readonly ap = makeSpring(); private lastYaw = 0; private lastPitch = 0; private lookRate = 0; private readonly look = new Vector3();

  /** the collider and crouch state drawn over her (`?locodebug`, F8) */
  private debug: LocoDebug | null = null; private debugAsked = locoDebugRequested();

  constructor(private readonly app: LabApp) {}

  toggleDebug(): void { (this.debug ??= new LocoDebug(this.app.lab.scene, false)).toggle(); }

  /** the camera is out of your head: the first-person hand and torch are not drawn */
  get shown(): boolean { return this.k > 0.5 && !!this.figure; }
  get loaded(): string { return this.figure ? this.who : ''; }
  get heading(): number { return this.loco.heading; }
  /** their body's animator, once loaded (its foot plants time the footsteps heard from behind the shoulder) */
  get animator(): SurvivorFigure['animator'] | null { return this.figure?.animator ?? null; }
  /** authored clips over their body (characters/animation/ClipLayer.ts); null until the figure has loaded */
  get clips(): ClipLayer | null { return this.figure?.animator.clips ?? null; }
  /** the motion-capture clips they can perform (MocapClips), once the figure has loaded */
  get mocap(): MocapClips | null { const c = this.clips; if (!c) return null; if (this.mocapFor !== c) { this.mocapFor = c; this.mocapClips = new MocapClips(c); } return this.mocapClips; }
  private mocapFor: ClipLayer | null = null; private mocapClips: MocapClips | null = null;
  /** the body is on screen and moving by the third-person rules (free or focus) */
  private get driving(): boolean { return !!this.figure && this.who === this.app.settings.play.protagonist && this.k > 0; }

  /**
   * One fixed step, BEFORE the body moves: in the third-person view the body's own turning decides where it goes (null: move it the first-person way, by the keys
   * against the view, and call `after`). `wanted` as for frame().
   */
  drive(dt: number, wanted: boolean, fwd: number, right: number, sprint: boolean, focus: boolean): Drive | null {
    const p = this.app.play.player, hunt = this.app.hunt?.hunt;
    if (!wanted || !this.driving || (!!hunt && (hunt.state === 'dead' || hunt.state === 'capture'))) { if (!wanted) this.loco.ready = false; p.height = Infinity; this.reactions.clear(); this.flushDoor(); return null; }
    if (!this.loco.ready) this.loco.reset(wrap(p.yaw + Math.PI));
    const w = this.wish; wishFromKeys(fwd, right, p.yaw, w); w.sprint = sprint; w.focus = focus; w.viewYaw = p.yaw;
    const m = this.moved; m.vx = p.vx; m.vz = p.vz; m.speed = p.speed; m.sprinting = p.sprinting;
    this.loco.headroom = this.app.lab.collision.headroomAt(p.x, p.z, p.cfg.radius);   // an overhang over her: she cannot stand up under it
    // a move that plays a clip (locomotion/Moves.ts): Space jumps or vaults a low fence, running at a low beam ducks under it
    const clips = this.clips; if (this.move && !clips?.active) this.move = null;
    const jump = this.jumpQueued; this.jumpQueued = false;
    if (clips && !clips.active) { const mv = chooseMove(this.app.lab.collision, p.x, p.z, this.loco.heading, p.speed, jump, this.loco.crouching); if (mv && this.mocap?.playNow(mv.clip, {}, mv.at)) this.move = mv;
      else if (jump && !mv && !this.loco.crouching) this.app.fenceClimb?.tryStart(this.loco.heading); }   // Space at a fence too tall to vault: climb it (gameplay/FenceClimb.ts)
    p.over = this.move?.over ?? 0;
    // reactions with no key (locomotion/Moves.ts Reactions): a flinch at the first sight of her, a look round after standing still a while
    if (clips) { const held = !!this.app.play.grab?.lock, r = this.reactions.step(dt, p.speed, this.loco.crouching, clips.active, !!this.move, held);
      if (r === 'break') clips.stop(0.25); else if (r) this.mocap?.playNow(r, r === 'look-around' ? { mask: MASKS.upperKeepTorch } : {}); }   // (the look round from the waist up: her feet keep her own stance)
    if (this.clipDriving) { this.pushed.x = this.rootVel.x * dt; this.pushed.z = this.rootVel.z * dt; this.pushing = true; p.height = Math.min(this.loco.crouch.height, this.move?.height ?? Infinity); return this.still; }   // a clip has the body
    this.pushing = false;
    const U = this.pendingUse; if (U) { U.t -= dt; if (U.t <= 0 || Math.abs(fwd) + Math.abs(right) > 0.1) { this.pendingUse = null; U.use(); } }
    // walking up to a door she was told to use from further than an arm's length (`approachDoor`): she steps to it, then uses it; a key cancels the walk and uses it at once
    const A = this.approach; if (A) {
      A.t += dt; let pt = A.pts[0]!, dx = pt.x - p.x, dz = pt.z - p.z, dist = Math.hypot(dx, dz);
      if (dist < 0.12 && A.pts.length > 1) { A.pts.shift(); pt = A.pts[0]!; dx = pt.x - p.x; dz = pt.z - p.z; dist = Math.hypot(dx, dz); }
      if (Math.abs(fwd) + Math.abs(right) > 0.1 || (dist < 0.1 && A.pts.length === 1) || A.t > DOOR_REACH.walkMax || this.loco.crouching) { this.approach = null; this.handThenUse(A.door, A.locked, A.then); }
      else { const k = DOOR_REACH.walk * Math.min(1, dist / 0.25 + 0.35) / dist; w.x = dx * k; w.z = dz * k; }
    }
    const d = this.loco.step(dt, w, m); p.height = this.loco.crouch.height; return d;
  }
  /** Space was pressed (PlayMode): jump, or vault what is ahead, at the next fixed step */
  jumpQueued = false;
  /** the hunt's 'seen' (the first sight of her): she flinches at the next step (third person); standing still a while, she looks round */
  readonly reactions = new Reactions();
  /** her free hand on a door she uses from behind the shoulder (gameplay/GameplayHost.ts calls `reachDoor`) */
  readonly doorReach = new DoorReach(); private readonly _sh = new Vector3();
  /** she used a door: reach for it if she is seen (third person) */
  reachDoor(door: DoorLike, locked: boolean): void { if (!this.shown || (this.doorReach.active && this.doorReach.door === door)) return; const p = this.app.play.player; this.doorReach.start(door, p.x, p.z, locked); }
  /**
   * She was told to use a door (F, from behind the shoulder): from further than an arm's length she first steps up to it, the way you walk up to a door before
   * you put a hand on it, and `use` runs once she is there (at once when she is near enough, unseen, or in first person). False: used at once.
   */
  approachDoor(door: DoorLike, closedAt: number, locked: boolean, use: () => void): boolean {
    const p = this.app.play.player; if (!this.shown || !this.loco.ready || this.loco.crouching) { use(); return false; }
    const at = standPoint(door, p.x, p.z, closedAt); if (Math.hypot(at.x - p.x, at.z - p.z) < DOOR_REACH.close) { this.handThenUse(door, locked, use); return true; }
    this.approach?.then(); this.approach = { pts: approachPath(door, p.x, p.z, closedAt), t: 0, then: use, door, locked }; return true;
  }
  private approach: { pts: Array<{ x: number; z: number }>; t: number; then: () => void; door: DoorLike; locked: boolean } | null = null;
  /** the hand goes out first; the door is used (and starts to swing, or rattles) as the hand gets to it, the way a hand turns a knob before the door moves */
  private handThenUse(door: DoorLike, locked: boolean, use: () => void): void { const p = this.app.play.player; this.doorReach.start(door, p.x, p.z, locked); this.pendingUse = { t: DOOR_REACH.reach * 0.85, use }; }
  private pendingUse: { t: number; use: () => void } | null = null;
  /** out of the third-person view mid-way: use the door now */
  private flushDoor(): void { const a = this.approach, u = this.pendingUse; this.approach = this.pendingUse = null; a?.then(); u?.use(); }
  /** the move playing now (a jump, a vault, a duck), until its clip has faded out */
  private move: Move | null = null; private preloaded: MocapClips | null = null;
  /** this fixed step, a clip's own travel to move the body by (world metres), while a clip that moves her has it (PlayMode passes it to the controller) */
  pushFor(): { x: number; z: number } | null { return this.pushing ? this.pushed : null; }
  /** after the body has moved, in the focus mode: face the view and back away from it */
  after(dt: number): void {
    if (!this.driving || !this.loco.ready || this.loco.mode !== 'focus') return;
    const p = this.app.play.player, m = this.moved; m.vx = p.vx; m.vz = p.vz; m.speed = p.speed; m.sprinting = p.sprinting; this.loco.afterFocus(dt, p.yaw, m);
  }

  private async load(id: string): Promise<void> {
    const p = protagonist(id); this.loading = id;
    try {
      const model = await this.app.loader.model(p.model);
      if (this.loading !== id) return;                                               // someone else has been chosen since
      this.figure?.dispose();
      this.figure = new SurvivorFigure(model, this.app.lab.scene, this.app.lab.atmosphere, { lights: false, calibrated: true, build: p.build, look: { torch: 0.6, sweat: 0, hairShade: 1 } });
      this.figure.root.updateMatrixWorld(true); this.taller = this.figure.animator.rig.worldPos('Head').y - this.figure.root.position.y - HEAD;
      this.figure.root.name = 'protagonist'; this.figure.root.visible = false; this.who = id; this.fresh = true;
      this.app.renderer.precompile(this.app.lab.scene, this.app.lab.camera, this.app.lab.scene);
    } catch (e) { console.warn('[third person] could not load the protagonist', e); }
  }

  /** First person: how frightened you are, 0..1, for the hand (ViewModel). */
  feel(dt: number): number {
    const app = this.app, play = app.play, p = play.player, hunt = app.hunt?.hunt, on = !!hunt && hunt.state !== 'dormant' && hunt.state !== 'dead';
    this.fpPerformer.update(dt, { speed: p.speed, sprinting: p.sprinting, turn: 0, wounded: !!hunt && hunt.wounds > 0, threat: on ? { distance: hunt.distance, bearing: wrap(Math.atan2(hunt.x - p.x, hunt.z - p.z) - wrap(p.yaw + Math.PI)) } : null, pitch: p.pitch });
    return this.fpPerformer.fear;
  }

  /** the revolver's model (src/gun), given to whoever is shown (SurvivorFigure.setGun) */
  /** where the revolver's muzzle is, seen from behind: false when they are not shown or the gun is not in the hand */
  muzzleWorld(out: Vector3): boolean { return this.shown && !!this.figure?.muzzleWorld(out); }
  gunModel: Object3D | null = null; private gunOn: SurvivorFigure | null = null;
  hide(): void { this.k = 0; this.lens(0); if (this.figure) this.figure.root.visible = false; }

  private lens(e: number): void {
    const cam = this.app.lab.camera, fov = this.app.lensFov * (1 + (CHASE.lens - 1) * e);
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  /**
   * After the first-person camera has been placed: turn and pose the body, then draw the camera back over the shoulder by however far the change has got.
   * `wanted` = the third-person view is chosen and nothing else owns the camera.
   */
  frame(dt: number, wanted: boolean): void {
    const app = this.app, play = app.play, p = play.player, lab = app.lab, grab = play.grab;
    const id = app.settings.play.protagonist;
    if (wanted && this.who !== id && this.loading !== id) void this.load(id);
    const to = wanted && this.figure ? 1 : 0;
    this.k = play.paused || play.intro.on ? to : this.k + Math.max(-dt / 0.45, Math.min(dt / 0.45, to - this.k));
    const fig = this.figure; if (!fig) return;
    if (this.k <= 0) { fig.root.visible = false; if (!this.fresh) this.lens(0); this.fresh = true; return; }

    const hunt = app.hunt?.hunt, taken = !!hunt && (hunt.state === 'capture' || hunt.state === 'dead'), down = !!hunt && (hunt.state === 'dead' || (hunt.state === 'capture' && hunt.t >= 1.35));
    this.took += ((taken ? 1 : 0) - this.took) * Math.min(1, dt * 3);
    // taken, the camera holds a level, slightly downward view (the first-person "look at her face" would send it climbing overhead from out here)
    const yaw = p.yaw + grab.yaw, pitch = p.pitch + (-0.45 - p.pitch) * this.took, cam = lab.camera;
    if (this.fresh) { if (!this.loco.ready) this.loco.reset(wrap(p.yaw + Math.PI)); this.orbit.reset(); fig.animator.planter ??= new FootPlanter(); fig.animator.planter.active = false; fig.animator.ground ??= (x, z) => lab.groundY(x, z); fig.animator.clips ??= new ClipLayer(fig.animator.rig); const mc = this.mocap; if (mc && this.preloaded !== mc) { this.preloaded = mc; mc.preload(); } }
    if (this.fresh) { this.lastHeading = this.loco.heading; this.turn = 0; }
    if (dt > 0) this.turn = wrap(this.loco.heading - this.lastHeading) / dt; this.lastHeading = this.loco.heading;
    const event = this.loco.take(); if (event === 'mode' || event === 'pivot' || event === 'pivotOut') fig.animator.inertialize(event === 'mode' ? 0.3 : 0.22);
    this.run += ((p.sprinting ? 1 : 0) - this.run) * Math.min(1, dt * 4);

    const ground = lab.groundY(p.x, p.z);
    for (const key of ['back', 'side', 'height'] as const) { const moving = CHASE.walk[key] + (CHASE.run[key] - CHASE.walk[key]) * this.run; this.shot[key] = moving + (CHASE.taken[key] - moving) * this.took; }
    this.shot.height += this.taller;
    // crouched, the camera comes down with her; leaning out, it goes to that shoulder and out with her
    // (the camera follows her head down: how far it has come down from standing, as last posed, eased; Crouch.ts says how low she goes)
    const an = fig.animator, still = 1 - Math.min(1, Math.max(0, (p.speed - 0.4) / 0.8));
    if (down) this.loco.crouch.wanted = false;
    this.shot.height -= CROUCH_CAMERA * this.crouchK; this.orbit.lean = this.leanKeys * still;
    const left = Math.cos(this.loco.heading) * Math.cos(yaw) + Math.sin(this.loco.heading) * Math.sin(yaw);   // the view's right against her left
    an.posture = this.loco.crouch.posture; an.lean = this.leanKeys * still * left;
    const o = this.orbit.update(dt, p.x, p.z, ground, yaw, pitch, this.shot, (x, z, dx, dz, max) => lab.collision.raycast(x, z, dx, dz, max, TALL), (x, z) => lab.groundY(x, z)), d = o.d;
    this.at.set(o.x, o.y, o.z);
    const m = play.motion, e = this.k * this.k * (3 - 2 * this.k);
    // the body's own movement reaches the camera only faintly from out here; a blow still jolts it
    this.at.x += grab.ox; this.at.y += m.offY * 0.3 + grab.oy * 0.25; this.at.z += grab.oz;
    cam.position.lerp(this.at, e); this.lens(e);
    cam.rotation.set(cam.rotation.x + (pitch + m.pitch * 0.3 - cam.rotation.x) * e, cam.rotation.y, cam.rotation.z + (grab.roll * 0.4 + m.roll * 0.3 - cam.rotation.z) * e);

    // the arm points at what the middle of the picture shows (from the torch, so the beam meets it CONVERGE ahead), a fifth of a second behind the view
    cam.getWorldDirection(this.look).multiplyScalar(CONVERGE).add(cam.position);
    const from = fig.torchHead.lengthSq() > 0 && !this.fresh ? fig.torchHead : cam.position;
    this.look.sub(from); const wantYaw = Math.atan2(-this.look.x, -this.look.z), wantPitch = Math.atan2(this.look.y, Math.hypot(this.look.x, this.look.z));
    if (this.fresh) { this.ay.x = wantYaw; this.ay.v = 0; this.ap.x = wantPitch; this.ap.v = 0; this.lastYaw = yaw; this.lastPitch = pitch; }
    this.ay.x = wantYaw - wrap(wantYaw - this.ay.x);                                  // follow the short way round
    if (!play.paused) { springStep(this.ay, wantYaw, FOLLOW, 1, dt); springStep(this.ap, wantPitch, FOLLOW, 1, dt); }
    if (dt > 0 && !play.paused) { const rate = (Math.abs(wrap(yaw - this.lastYaw)) + Math.abs(pitch - this.lastPitch)) / dt; this.lookRate += (rate - this.lookRate) * Math.min(1, dt * 6); }
    this.lastYaw = yaw; this.lastPitch = pitch;
    // camera swung round in front of them: the torch and the head go back to where they are going (camera/OrbitCamera.attention)
    const heading = this.loco.heading, ahead = wrap(heading + Math.PI), want = attention(heading, yaw, p.speed), att = this.fresh ? want : this.lookTarget.weight + (want - this.lookTarget.weight) * Math.min(1, dt * 4);
    const L = this.lookTarget; L.weight = att; L.yaw = wrap(ahead + wrap(this.ay.x - ahead) * att); L.pitch = this.ap.x * att - 0.12 * (1 - att);
    const aimYaw = armYaw(heading, L.yaw), aimPitch = L.pitch, running = p.sprinting;
    if (!play.paused || this.fresh) {
      const on = !!hunt && hunt.state !== 'dormant' && hunt.state !== 'dead';
      let lamp = 0;
      if (lab.envName !== 'blackout') for (const l of lab.lamps) if (l.state !== 'dead') lamp = Math.max(lamp, Math.min(1, (9 - Math.hypot(l.head.x - p.x, l.head.z - p.z)) / 6));
      this.acting = this.performer.update(this.fresh ? 1 / 60 : dt, { speed: p.speed, sprinting: running, turn: this.turn, wounded: !!hunt && hunt.wounds > 0, threat: on ? { distance: hunt.distance, bearing: wrap(Math.atan2(hunt.x - p.x, hunt.z - p.z) - heading) } : null, look: this.lookRate, pitch });
      this.acting.step = 0;                                                            // turning on the spot is stepped by the planted feet (FootPlanter), not by a walk in place
      { const R = this.doorReach, sh = fig.animator.rig.worldPos('LeftArm', this._sh); R.update(play.paused ? 0 : dt, sh, ground); fig.reach.weight = R.weight; fig.reach.x = R.target.x; fig.reach.y = R.target.y; fig.reach.z = R.target.z; }   // her free hand on a door (locomotion/DoorReach.ts)
      if (this.gunModel && fig !== this.gunOn) { fig.setGun(this.gunModel); this.gunOn = fig; }
      const gun = play.gun.state.owned ? play.gun.pose : undefined;
      fig.update(this.fresh ? 1 / 60 : dt, { x: p.x, y: ground, z: p.z, yaw: heading, speed: down ? 0 : p.speed, state: down ? 'down' : running ? 'run' : 'walk', t: 0, torch: lab.flashlight.on, lamp, aim: { yaw: aimYaw, pitch: aimPitch }, backwards: this.loco.backwards, acting: this.acting, gun });
      // a clip's travel this frame (her model space), turned to the world by the way she faces, as a velocity for the next fixed steps
      const clips = fig.animator.clips;
      if (clips) { clips.takeRootMotion(this.rm); this.clipDriving = clips.driving; const c = Math.cos(heading), sn = Math.sin(heading), f = dt > 0 && !this.fresh ? 1 / dt : 0;
        this.rootVel.x = this.clipDriving ? (this.rm.x * c + this.rm.z * sn) * f : 0; this.rootVel.z = this.clipDriving ? (-this.rm.x * sn + this.rm.z * c) * f : 0; }
      const k = this.loco.crouch.posture.k, low = k > 0.001 ? Math.max(0, HEAD + this.taller - (fig.animator.rig.worldPos('Head', this.dir).y - ground)) * Math.min(1, k * 4) : 0;
      this.crouchK += (low - this.crouchK) * (this.fresh ? 1 : Math.min(1, dt * 8));
      this.fresh = false;
    }
    // with a wall at your back the camera comes in close: she thins out (a screen-door dither, her shadow stays) rather than vanishing, and is all gone only once
    // the camera is all but inside her (the RE remakes, TLOU2)
    const head = fig.animator.rig.worldPos('Head', this.dir), near = distanceToCapsule(cam.position.x, cam.position.y, cam.position.z, p.x, ground + 0.3, p.z, head.x, head.y, head.z, 0.24);
    const shown = d > 0.12 ? fadeForDistance(near) : 0; fig.fade.value += (shown - fig.fade.value) * (this.fresh || play.paused ? 1 : Math.min(1, dt * 14));
    fig.root.visible = this.k > 0.25;                                                 // (drawn even when fully faded, for her shadow)
    if (this.debugAsked && !this.debug) this.debug = new LocoDebug(lab.scene);
    this.debug?.update(this.loco.crouch, p.x, ground, p.z, p.cfg.radius, p.speed, lab.collision, (x, z) => lab.groundY(x, z));
  }

  /** Put the flashlight in their hand, aimed at what the middle of the picture shows. False while the view is still first person. */
  torch(cam: PerspectiveCamera): boolean {
    const fig = this.figure; if (!fig || !this.shown) return false;
    cam.updateMatrixWorld(true);
    this.dir.copy(fig.torchDir);                                                      // the beam leaves the lens the way the torch points: it trails the view, shakes and drops with the hand
    const g = this.app.lab.flashlight.group;
    g.position.copy(this.at.copy(fig.torchHead).addScaledVector(this.dir, 0.06)); cam.worldToLocal(g.position);
    this.dir.applyQuaternion(this.q.copy(cam.quaternion).invert()); g.quaternion.setFromUnitVectors(FORWARD, this.dir);
    return true;
  }
}
