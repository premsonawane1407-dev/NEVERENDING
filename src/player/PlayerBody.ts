/**
 * You, seen from behind (the third-person view): the chosen protagonist walks where you walk, holds the torch where you look, and the camera rides over their
 * shoulder (chase.ts). The light is the game's own flashlight moved into their hand, so the shadows, the haze and what the Huntress can see all follow it.
 * The change from first person eases, except while the pause card is up, where it shows at once.
 */
import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { TALL } from '../characters/encounter/SightingHost';
import { SurvivorFigure } from '../hunt/SurvivorFigure';
import { Performer, type Acting } from './acting';
import type { LabApp } from '../lab/LabApp';
import { armYaw, CHASE, chasePosition, faceStep, wrap, type Facing, type Shot } from './chase';
import { protagonist } from './protagonists';
import { makeSpring, springStep } from '../camera/Spring';

const FORWARD = new Vector3(0, 0, -1);
/** the head joint of the person the camera heights in chase.ts were set for (the survivor) */
const HEAD = 1.55;
/** the torch's beam meets the middle of the picture this far off (m) */
const CONVERGE = 9;
/** how quickly the torch arm follows the view (rad/s of a critically damped spring): the hand trails the eyes by about a fifth of a second (Smeets et al. 1996: 170-240 ms) */
const FOLLOW = 13;

export class PlayerBody {
  private figure: SurvivorFigure | null = null;
  private readonly performer = new Performer(); private acting: Acting | null = null;
  /** the same reading of the moment for your own hand in first person (its own instance, so the two views do not tug at one state) */
  private readonly fpPerformer = new Performer(11); private lastHeading = 0; private turn = 0;
  private who = ''; private loading = ''; private taller = 0;
  /** 0 your own eyes .. 1 over the shoulder */
  private k = 0;
  private run = 0; private took = 0; private fresh = true;
  private readonly face: Facing = { heading: 0, backwards: false, turning: false };
  private readonly shot: Shot = { back: 0, side: 0, height: 0 };
  private readonly at = new Vector3(); private readonly dir = new Vector3(); private readonly q = new Quaternion();
  /** where the torch arm is pointing, as a view yaw / pitch, trailing the view; and how fast the view itself is being swung about */
  private readonly ay = makeSpring(); private readonly ap = makeSpring(); private lastYaw = 0; private lastPitch = 0; private lookRate = 0; private readonly look = new Vector3();

  constructor(private readonly app: LabApp) {}

  /** the camera is out of your head: the first-person hand and torch are not drawn */
  get shown(): boolean { return this.k > 0.5 && !!this.figure; }
  get loaded(): string { return this.figure ? this.who : ''; }
  get heading(): number { return this.face.heading; }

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
    if (this.fresh) this.face.heading = wrap(p.yaw + Math.PI);
    if (this.fresh) { this.lastHeading = this.face.heading; this.turn = 0; }
    if (!play.paused && !down) faceStep(this.face, yaw, p.vx, p.vz, p.speed, p.sprinting, dt);
    if (dt > 0) this.turn = wrap(this.face.heading - this.lastHeading) / dt; this.lastHeading = this.face.heading;
    this.run += ((p.sprinting ? 1 : 0) - this.run) * Math.min(1, dt * 4);

    const ground = lab.groundY(p.x, p.z);
    for (const key of ['back', 'side', 'height'] as const) { const moving = CHASE.walk[key] + (CHASE.run[key] - CHASE.walk[key]) * this.run; this.shot[key] = moving + (CHASE.taken[key] - moving) * this.took; }
    this.shot.height += this.taller;
    const d = chasePosition(this.at, p.x, p.z, ground, yaw, pitch, this.shot, (x, z, dx, dz, max) => lab.collision.raycast(x, z, dx, dz, max, TALL));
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
    const aimYaw = armYaw(this.face.heading, this.ay.x), aimPitch = this.ap.x, running = p.sprinting;
    if (!play.paused || this.fresh) {
      const on = !!hunt && hunt.state !== 'dormant' && hunt.state !== 'dead';
      let lamp = 0;
      if (lab.envName !== 'blackout') for (const l of lab.lamps) if (l.state !== 'dead') lamp = Math.max(lamp, Math.min(1, (9 - Math.hypot(l.head.x - p.x, l.head.z - p.z)) / 6));
      this.acting = this.performer.update(this.fresh ? 1 / 60 : dt, { speed: p.speed, sprinting: running, turn: this.turn, wounded: !!hunt && hunt.wounds > 0, threat: on ? { distance: hunt.distance, bearing: wrap(Math.atan2(hunt.x - p.x, hunt.z - p.z) - this.face.heading) } : null, look: this.lookRate, pitch });
      fig.update(this.fresh ? 1 / 60 : dt, { x: p.x, y: ground, z: p.z, yaw: this.face.heading, speed: down ? 0 : p.speed, state: down ? 'down' : running ? 'run' : 'walk', t: 0, torch: lab.flashlight.on, lamp, aim: { yaw: aimYaw, pitch: aimPitch }, backwards: this.face.backwards, acting: this.acting });
      this.fresh = false;
    }
    fig.root.visible = this.k > 0.25 && d > 0.35;                                    // with a wall at your back the camera would be inside them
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
