/**
 * Play as her: the hunt turned round. You are the Huntress with the saw, seen from over her shoulder, and a young woman with a torch is making for the one lit house.
 * Shift charges (she tires), a click swings, the right button revs the saw. Quiet, you can walk up behind them; heard, they run.
 */
import { Color, Vector3, type Material, type Mesh, type PerspectiveCamera } from 'three';
import type { LookHandle } from '../characters/CharacterLook';
import { TALL } from '../characters/encounter/SightingHost';
import type { LabApp } from '../lab/LabApp';
import type { SawSound } from './HuntAudio';
import { Prey, type HunterSense, type PreyWorld } from './Prey';
import { applySawPose, easePose, restPose } from './sawPose';
import { findSafeHouse, SafeHouseView } from './SafeHouse';
import { protagonist } from '../player/protagonists';
import { SurvivorFigure } from './SurvivorFigure';

/** her legs: a walk, a charge, and the lurch left to her when the charge is spent (metres a second) */
const WALK = 1.45, CHARGE = 4.1, LURCH = 2.2, BREATH = 7, RECOVER = 0.7;
const CAMERA = { back: 3.0, side: 0.62, height: 1.6 };
const SWING = { strike: 0.62, end: 1.35 };
/** her torso turned (degrees) as she carries the saw, so that it shows past her from where you stand */
const CARRY = 30;
/** how she is lit while you play her */
const SEEN = { fill: 3.4, rim: 0.45, light: 5 };
const AIM = 'Stop them before they reach the lit house';
const KEYS = 'Shift: charge · Click: swing · Right button: rev the saw';

export interface AsHer {
  readonly prey: Prey | null;
  /** where the lit house is */ readonly goal: { x: number; z: number } | null;
  readonly over: 'caught' | 'escaped' | null;
  update(dt: number): void;
  /** swing the saw; false if she is already swinging or it is over */ swing(): boolean;
  /** another hunt; false until the card is up */ again(): boolean;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export async function playAsHer(app: LabApp): Promise<AsHer | null> {
  const hunt = app.hunt, city = app.lab.city, lab = app.lab, play = app.play, stage = app.stage; if (!hunt || !city) return null;
  const { overlay, world, her } = hunt, col = lab.collision;
  const model = await stage.show(her.name); model.setStyle('chainsaw'); stage.gaze = false;
  const anim = model.animator; if (!anim || !anim.rig.has('Chainsaw')) return null;
  const saw = anim.rig.get('Chainsaw');
  const pose = restPose(), want = restPose(); let time = 0;
  const before = { overlay: anim.overlay, footfall: anim.onFootfall, walk: play.player.cfg.walkSpeed, sprint: play.player.cfg.sprintMultiplier };
  anim.overlay = (r) => applySawPose(r, pose, time);
  anim.onFootfall = (_foot, speed) => { if (!play.paused) hunt.audio?.step(speed); };

  const street: PreyWorld = { path: world.path, move: (pos, dx, dz) => world.move(pos, dx, dz), lineOfSight: world.lineOfSight, cover: world.cover, free: world.free };
  const home = { x: play.player.x, z: play.player.z };
  // she carries no torch to be seen by: her own fill and rim come up, and a little cold light hangs behind your shoulder
  const looks: Array<{ look: LookHandle; fill: number; rim: number }> = [];
  model.root.traverse((o) => { const l = ((o as Mesh).material as Material | undefined)?.userData['charLook'] as LookHandle | undefined; if (l && !looks.some((k) => k.look === l)) { looks.push({ look: l, fill: l.params.fill, rim: l.params.rim }); l.params.fill = SEEN.fill; l.params.rim = SEEN.rim; l.sync(); } });
  const glow = lab.atmosphere.addLight({ kind: 'point', position: new Vector3(), color: new Color(0.62, 0.72, 1.0), intensity: SEEN.light, range: 6 });
  const who = protagonist(app.settings.play.protagonist);
  const figure = new SurvivorFigure(await app.loader.model(who.model), lab.scene, lab.atmosphere, { calibrated: true, build: who.build, look: { torch: 0.6, sweat: 0, hairShade: 1 } });
  // the one you hunt is new to this street: build its shaders and upload its textures now, while you are becoming her, not on the first sight of it (10 shaders and 57 textures then: tools/perf/flow-check.mjs)
  { const was = figure.root.visible; figure.root.visible = false; try { await lab.prepareToShow(figure.root); } finally { figure.root.visible = was; } }   // hidden meanwhile, or a frame drawn while it is prepared builds them anyway
  let prey: Prey | null = null, house: SafeHouseView | null = null;
  let heading = 0, swingT = -1, struck = false, breath = BREATH, overT = -1, revving = false, noticed = false, told = false, wasPaused = false, started = 0;
  let over: 'caught' | 'escaped' | null = null;

  /** a new house a few streets off, and someone on the way to it a short run ahead of her */
  const begin = (): void => {
    house?.dispose(); house = null; prey = null; over = null; overT = -1; swingT = -1; breath = BREATH; noticed = told = false; started = 0; overlay.clear();
    play.player.teleport(home.x, home.z, play.player.yaw, 0);
    const spot = findSafeHouse(city.world, home, 140, 210) ?? findSafeHouse(city.world, home, 90, 300); if (!spot) return;
    house = new SafeHouseView(spot, city.world, lab.scene, lab.atmosphere, (o) => lab.prepareToShow(o));
    const way = Math.atan2(spot.x - home.x, spot.z - home.z);
    let start = { x: home.x + Math.sin(way) * 18, z: home.z + Math.cos(way) * 18 };
    for (let i = 0, routed = 0; i < 120 && routed < 10; i++) {
      const a = way + (Math.random() * 2 - 1) * 0.6, r = 17 + Math.random() * 9, x = home.x + Math.sin(a) * r, z = home.z + Math.cos(a) * r;
      if (!world.free(x, z)) continue;
      routed++; if (world.path(home.x, home.z, x, z).reached) { start = { x, z }; if (world.lineOfSight(home.x, home.z, x, z)) break; }
    }
    prey = new Prey(street, spot, start, (Math.random() * 1e9) | 0);
    // she starts facing them
    heading = Math.atan2(start.x - home.x, start.z - home.z); play.player.teleport(home.x, home.z, wrap(heading + Math.PI), -0.08);
    overlay.objective(AIM, 6); hunt.audio?.yank(); hunt.audio?.catches();
  };

  // ---------------------------------------------------------------------------------------------------------- the camera, over her shoulder
  const camera = (cam: PerspectiveCamera, eye: { x: number; y: number; z: number }): void => {
    const yaw = play.player.yaw, pitch = clamp(play.player.pitch, -0.75, 0.45), cos = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cos, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cos;
    const px = eye.x + Math.cos(yaw) * CAMERA.side, pz = eye.z - Math.sin(yaw) * CAMERA.side, py = lab.groundY(eye.x, eye.z) + CAMERA.height;
    let d = CAMERA.back; const flat = Math.hypot(fx, fz);
    if (flat > 0.01) d = Math.max(0.6, Math.min(d, (col.raycast(px, pz, -fx / flat, -fz / flat, d * flat + 0.3, TALL) - 0.3) / flat));     // not through the wall behind her
    const x = px - fx * d, z = pz - fz * d;
    cam.position.set(x, Math.max(py - fy * d, lab.groundY(x, z) + 0.35), z); cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, yaw, 0);
  };

  // ---------------------------------------------------------------------------------------------------------- hands
  const swing = (): boolean => { if (over || swingT >= 0 || play.paused) return false; swingT = 0; struck = false; hunt.audio?.swing(); return true; };
  const again = (): boolean => { if (!over || !overlay.ready || play.paused) return false; begin(); return true; };
  const down = (e: MouseEvent): void => { if (e.button === 2) revving = true; else if (e.button === 0 && !again() && play.input.locked) swing(); };
  const up = (e: MouseEvent): void => { if (e.button === 2) revving = false; };
  const key = (e: KeyboardEvent): void => { if (e.code === 'Enter' || e.code === 'NumpadEnter') again(); else if (e.code === 'Space' && !e.repeat) swing(); };
  const menu = (e: Event): void => e.preventDefault();
  window.addEventListener('mousedown', down); window.addEventListener('mouseup', up); window.addEventListener('keydown', key); window.addEventListener('contextmenu', menu);

  /** back to how the game was, when the street is left */
  const end = (): void => {
    window.removeEventListener('mousedown', down); window.removeEventListener('mouseup', up); window.removeEventListener('keydown', key); window.removeEventListener('contextmenu', menu);
    play.thirdPerson = null; play.grab.slow = 1; play.grab.lock = false; Object.assign(play.player.cfg, { walkSpeed: before.walk, sprintMultiplier: before.sprint });
    anim.overlay = before.overlay; anim.onFootfall = before.footfall; anim.speed = 0; stage.hide(); stage.gaze = true; her.fx?.update(0, 0, true);
    figure.dispose(); house?.dispose(); overlay.clear(); hunt.audio?.mute(true); app.asHer = null;
    lab.atmosphere.removeLight(glow); for (const k of looks) { k.look.params.fill = k.fill; k.look.params.rim = k.rim; k.look.sync(); }
  };

  play.thirdPerson = camera; lab.flashlight.setOn(false); Object.assign(play.player.cfg, { walkSpeed: WALK, sprintMultiplier: CHARGE / WALK });
  begin(); if (!prey) { end(); return null; }

  const sense: HunterSense = { x: 0, z: 0, speed: 0, rev: 0 };
  const sound: SawSound = { rev: 0, x: 0, y: 0, z: 0, occluded: false };
  const head = new Vector3();
  const mark = (): { x: number; y: number; metres: number } | null => {
    if (!prey || over || !prey.torch) return null;                                       // a torch put out leaves nothing to follow
    const cam = lab.camera; cam.updateMatrixWorld(); const metres = prey.distanceTo(play.player.x, play.player.z);
    head.set(prey.x, lab.groundY(prey.x, prey.z) + 2.1, prey.z).applyMatrix4(cam.matrixWorldInverse);
    let nx = head.x >= 0 ? 0.94 : -0.94, ny = -0.15;
    if (head.z < -0.2) { head.applyMatrix4(cam.projectionMatrix); nx = clamp(head.x, -0.94, 0.94); ny = clamp(head.y, -0.82, 0.84); }
    return metres < 30 && Math.abs(nx) < 0.9 && world.lineOfSight(play.player.x, play.player.z, prey.x, prey.z) ? null : { x: (nx + 1) / 2, y: (1 - ny) / 2, metres };
  };

  const update = (dt: number): void => {
    if (!play.active) { end(); return; }
    const p = play.player, audio = hunt.audio;
    if (play.paused !== wasPaused) { wasPaused = play.paused; revving = false; audio?.mute(play.paused); } else if (!play.paused && started === 0) audio?.mute(false);
    if (play.paused || !prey) { anim.speed = 0; return; }
    time += dt; started += dt; house?.update(time);
    if (!told && started > 6.5) { told = true; overlay.objective(KEYS, 7); }

    // her breath: a charge spends it, and spent she can only lurch until some of it is back
    const charging = p.sprinting && !over;
    breath = clamp(breath + (charging ? -1 : RECOVER) * dt, 0, BREATH);
    if (breath <= 0) p.cfg.sprintMultiplier = LURCH / WALK; else if (breath > 2.5) p.cfg.sprintMultiplier = CHARGE / WALK;

    // the saw: idling, revved, charging or swinging
    want.lift = 0.3; want.lean = 3; want.twist = CARRY; want.shake = 0.3; want.yank = 0; want.headTilt = 0; let rev = 0.17;
    if (charging) { want.lift = 0.8; want.lean = 11; want.shake = 0.8; rev = 0.85; } else if (revving) { want.lift = 0.55; want.twist = CARRY + 10; want.shake = 0.9; rev = 1; }
    if (swingT >= 0) {
      swingT += dt; rev = 1; want.shake = 1;
      if (swingT < SWING.strike) { const k = clamp(swingT / 0.5, 0, 1); want.lift = 0.5 + 1.5 * k; want.twist = CARRY + 8 * k; want.lean = -4 * k; }
      else { want.lift = -0.35; want.twist = -34; want.lean = 22; }
      if (!struck && swingT >= SWING.strike) {
        struck = true;
        if (prey.struck(p.x, p.z, heading)) { over = 'caught'; overT = 0; audio?.kill(); overlay.hit(Math.random() < 0.5 ? -1 : 1); }
      }
      if (swingT >= SWING.end) swingT = -1;
    }
    easePose(pose, want, dt);
    play.grab.slow = over ? 0 : swingT >= SWING.strike ? 0.4 : 1; play.grab.lock = !!over;

    // she turns the way she goes; swinging, the way you look
    const look = wrap(p.yaw + Math.PI);
    const to = swingT >= 0 || p.speed < 0.25 ? look : Math.atan2(p.vx, p.vz);
    if (!over) heading = wrap(heading + clamp(wrap(to - heading), -7 * dt, 7 * dt));
    stage.setPose(p.x, lab.groundY(p.x, p.z), p.z, heading); anim.speed = over ? 0 : p.speed;
    her.fx?.update(dt, rev, false);
    glow.position.set(p.x + Math.sin(p.yaw) * 1.6 - Math.cos(p.yaw) * 0.9, lab.groundY(p.x, p.z) + 2.5, p.z + Math.cos(p.yaw) * 1.6 + Math.sin(p.yaw) * 0.9);

    // them
    sense.x = p.x; sense.z = p.z; sense.speed = p.speed; sense.rev = rev;
    prey.update(dt, sense);
    figure.update(dt, { x: prey.x, y: lab.groundY(prey.x, prey.z), z: prey.z, yaw: prey.yaw, speed: prey.speed, state: prey.state, t: prey.t, torch: prey.torch });
    if (!noticed && prey.state === 'run') { noticed = true; audio?.sting(); }
    if (!over && prey.state === 'inside') { over = 'escaped'; overT = 0; audio?.door(); }
    if (overT >= 0) {
      const was = overT; overT += dt;
      if (over === 'caught' && was < 1.3 && overT >= 1.3) overlay.end('YOU CAUGHT THEM', '#8f0d0d', 'rgba(120,0,0,.6)', 'hunt again');
      if (over === 'escaped' && was < 0.3 && overT >= 0.3) overlay.end('THEY GOT AWAY', '#d8b98a', 'rgba(255,170,80,.35)', 'hunt again');
    }

    const near = over ? 0 : clamp(1 - prey.distanceTo(p.x, p.z) / 22, 0, 1);
    if (audio) {
      saw.getWorldPosition(head); sound.rev = rev; sound.x = head.x; sound.y = head.y; sound.z = head.z;
      audio.frame(dt, sound, near * 0.55, charging ? 1 : 0, true);
    }
    overlay.marker(mark());
    overlay.update(dt, near * 0.3, audio?.pulse ?? 0, false);
  };

  return { get prey() { return prey; }, get goal() { return house?.spot ?? null; }, get over() { return over; }, update, swing, again };
}
