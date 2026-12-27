/**
 * The story in the running game (stage 2): picks her house when the city is ready, lets the Furnisher leave her things in it, and handles
 * examining them (gameplay/Examine.ts) and the journal (J). Called from the play frame before the use key is read: while something is held
 * up, or the journal is open, the keys are the story's. Also the quiet at the start of a run (Exploration.ts) and the first meeting in her
 * house (FirstEncounter.ts, stage 2b): the hunt host (HuntHost.ts) holds her back while `holdHunt`, and poses the saw while `herShown`.
 * URL: `?meet=now` lets the meeting happen as soon as the player is inside her house (no pieces found, no wait), for trying it.
 */
import type { LabApp } from '../lab/LabApp';
import { Examine } from '../gameplay/Examine';
import { StoryUI } from '../ui/StoryUI';
import { EVIDENCE, evidenceById, ROUNDS_SPOTS } from './evidence';
import { MEMORY, memoryAt, memoryBeat, type MemoryBeat, type MemoryPlace } from './Memory';
import { FURNITURE_SIZE } from '../world/interiors/furniture.data';
import { AdditiveBlending, CanvasTexture, Color, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { AtmoLight } from '../atmosphere/types';
import { GUN_BY_LEVEL } from '../hunt/difficulty';
import { gunRequested } from '../gun/GunHost';
import { Story } from './Story';
import { encounterHost } from '../characters/encounter/SightingHost';
import { FIRST, FirstEncounter, stagesOf, type FirstHost, type Stage } from './FirstEncounter';
import { EncounterSound } from './EncounterSound';
import { Exploration, exploreRequested } from './Exploration';
import { FINAL, finalReached } from './FinalPursuit';

/** She is met in her house as she was that evening, dressed for her date, with no saw (the calm model; docs/EXPANSION/PLAN.md, "Her three faces"). */
const FIRST_MODEL = 'huntress_calm';

export interface StoryController {
  readonly story: Story; readonly examine: Examine; readonly ui: StoryUI | null;
  frame(dt: number, pressed: readonly string[], n: number, third: boolean): boolean; get busy(): boolean;
  /** the quiet at the start of the run, or the first meeting, or the breath after it: she does not hunt */ readonly holdHunt: boolean;
  /** seconds of that quiet left (for the street scares' pacing) */ readonly quietLeft: number;
  /** the first meeting is showing her (the hunt host hangs the saw from her hands, the engine off) */ readonly herShown: boolean;
  /** the first meeting is running (footsteps to the door shutting again): music goes quiet, street scares wait */ readonly meeting: boolean;
  /** the first meeting (made once the hunt has built her) */ readonly first: FirstEncounter | null;
  /**
   * The final pursuit has begun (FinalPursuit.ts): from the moment the player finds a major piece in place D, having pieced together most of
   * her night. Stays begun for the city. `onFinalPursuit` callbacks are told once, when it begins (or at load, if it already had).
   */
  readonly finalPursuit: boolean;
  readonly onFinalPursuit: Array<() => void>;
  /** the memory in the final room is playing (Memory.ts): the camera, the hunt and the keys are the story's */ readonly remembering: boolean;
  /** told at each beat of that memory, for its sound: 'in', 'room', 'cut', 'look', 'door', 'out' (the candle goes out), 'back' */ readonly onMemoryBeat: Array<(beat: MemoryBeat) => void>;
  readonly exploration: Exploration;
  /** a run begins (HuntHost, once play starts): `resumed` for Continue */ begin(resumed: boolean): void;
  /** set by the hunt host for a run that is the Hollow's (hunt/hollow.ts): her story does not move (no quiet, no meeting, no final pursuit, no journal) */ off: boolean;
}

export function attachStory(app: LabApp): StoryController | null {
  const lab = app.lab, city = lab.city, furnisher = lab.furnisher; if (!city || !furnisher) return null;
  void app.stage?.preload(FIRST_MODEL);
  const storage = typeof localStorage !== 'undefined' && !new URLSearchParams(location.search).has('fresh') ? localStorage : null;
  /** only the thing in the hands stays sharp, in front of everything (camera/FocusPass), following how far it is raised */
  const focus = (): void => { const f = app.renderer.focus; f.root = examine.item?.root ?? null; f.k = examine.lift; f.still = examine.still; };
  const examine = new Examine(lab.camera, lab.scene), ui = typeof document !== 'undefined' ? new StoryUI() : null;
  let cued = false;
  const gunLevel = () => GUN_BY_LEVEL[app.settings.play.difficulty] ?? GUN_BY_LEVEL.normal;
  const story = new Story(storage, city.world.seed, {
    load: (name) => (name === 'revolver' ? app.loader.model('revolver').catch(() => null) : furnisher.piece(name)),
    gunLive: () => gunLevel().inGun,
    gunReady: () => story.state.happened(FINAL.event),                          // the revolver can only be found once the final pursuit has begun (GUN_PLAN)
    add: (i) => lab.gameplay.interactions.add(i), remove: (id) => lab.gameplay.interactions.remove(id),
    inside: () => { const p = app.play.player, f = lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1.0); return !!f && f.surface !== 'concrete'; },     // (the front step is concrete: outside)
    place: (o) => { lab.scene.add(o); }, unplace: (o) => { lab.scene.remove(o); },
    examine: (id, obj, e) => {
      examine.begin({ id, root: obj.root, w: obj.w, h: obj.h, hasBack: !!e.back, takeable: e.takeable });
      if (story.state.find(id)) { ui?.say('Added to the journal'); if (e.major && !cued) { cued = true; app.hunt?.music?.cue('story', 0.5); } }         // the first piece of her: the story's piano
    },
  });
  examine.onBack = (id) => { if (story.state.seeBack(id)) ui?.say('Something is written on the back'); };
  examine.onDone = (id, kept) => {
    if (!kept || !story.state.take(id)) return; lab.gameplay.interactions.remove(id); const e = evidenceById(id);
    if (id === 'D.revolver') { void takeGun(); return; }
    if (id === 'D.rounds') { const g = app.play.gun; g.loose += gunLevel().loose; if (g.state.owned) keepGun(); ui?.say(gunLevel().loose > 1 ? `Kept: ${gunLevel().loose} loose rounds` : 'Kept: one loose round'); return; }
    ui?.say(`Kept: ${e?.title ?? 'it'}`);
  };
  // ---- the detective's revolver (docs/EXPANSION/GUN_PLAN.md, G6): taken in place D, it is in the coat from then on, with what is left in it
  const keepGun = (): void => { const g = app.play.gun; if (g.state.owned && story.state.isTaken('D.revolver')) story.state.keepGun(g.saved()); };
  const takeGun = async (): Promise<void> => {
    const g = app.play.gun; if (!(await app.armGun())) return;
    if (!g.state.owned) { const L = gunLevel(); g.swayK = L.sway; g.give(L.inGun); }        // (any loose round already found stays in the pocket)
    keepGun(); ui?.say('Kept: the revolver. 1 or H to draw it');
  };
  if (!gunRequested() && !story.state.isTaken('D.revolver') && story.state.isTaken('D.rounds')) app.play.gun.loose = gunLevel().loose;   // the box found first: its rounds are in the coat
  if (!gunRequested() && story.state.isTaken('D.revolver')) {
    const k = story.state.gun; void app.armGun().then((ok) => { if (!ok) return; const g = app.play.gun; g.swayK = gunLevel().sway; if (k) g.restore(k); else g.give(gunLevel().inGun); keepGun(); });
  }
  let gunSig = '';
  // ---- the final pursuit (FinalPursuit.ts)
  const finalCbs: Array<() => void> = [() => { void story.reveal(); }];           // the detective's revolver (and its rounds) put where their places were kept
  const beginFinal = (): void => {
    story.state.happen(FINAL.event); openE(); app.hunt?.refreshGoal(); const hh = app.hunt;
    if (hh) { hh.hunt.final = true; if (hh.hunt.state === 'dormant') hh.hunt.summon(FINAL.comeIn[0] + Math.random() * (FINAL.comeIn[1] - FINAL.comeIn[0])); }   // she comes for them
  };
  let finalTold = false, foundSeen = -1;
  if (lab.spawn) story.choose(city.world, lab.spawn);
  // the box of the detective's last rounds: one of the plan's places, chosen once for this city and kept (a replay cannot walk straight to it), and only on a level with a loose round
  { const ev = (i: number) => `rounds.${i}`; let at = ROUNDS_SPOTS.findIndex((_, i) => story.state.happened(ev(i)));
    if (at < 0) { at = Math.floor(Math.random() * ROUNDS_SPOTS.length); story.state.happen(ev(at)); }
    const spot = ROUNDS_SPOTS[at]!, where = spot.place === 'B' ? story.marlowes : story.hideout;
    story.rounds = gunLevel().loose > 0 && where ? spot : gunLevel().loose > 0 && story.hideout ? ROUNDS_SPOTS.find((r) => r.place === 'D')! : null; }
  // place D's front door stands ajar (Hideout.ts): a house left open in a dead street, until the player shuts it
  { const d = story.hideout, gs = lab.gameplay.state, id = d ? `${d.key}:x0` : ''; if (d && !gs.door(id)) gs.setDoor(id, { angle: 0.55, locked: false }); }
  furnisher.story = story;

  // ---- place E, his house (FinalRoom.ts): shut and dark until the final pursuit, then the lit house, its door open, a light at the table for two
  const fin = story.final, finDoors = fin ? [`${fin.key}:x0`, `${fin.key}:x1`] : [], gs = lab.gameplay.state, isFinal = (): boolean => story.state.happened(FINAL.event);
  function openE(): void {
    finDoors.forEach((id, i) => { const r = lab.gameplay.doors.get(id); if (r) { r.door.locked = false; if (i === 0) lab.gameplay.drift(id, 0.6, 2.5); else gs.setDoor(id, { angle: r.door.angle, locked: false }); } else gs.setDoor(id, { angle: i === 0 ? 0.6 : 0, locked: false }); });
  }
  if (fin) { if (isFinal()) openE(); else for (const id of finDoors) { gs.setDoor(id, { angle: 0, locked: true }); const r = lab.gameplay.doors.get(id); if (r) { r.door.locked = true; lab.gameplay.setDoor(id, 0); } } }
  let roomLight: AtmoLight | null = null;
  const finalRoom = (): void => {
    if (app.windows && !app.windows.barred) app.windows.barred = (house) => !isFinal() && !!fin && furnisher.house(fin.key)?.id === house;
    if (app.hunt && !app.hunt.finalGoal) app.hunt.finalGoal = () => (isFinal() && fin ? fin.lit : null);
    const c = fin && isFinal() && furnisher.furnished(fin.key) ? furnisher.candles.get(fin.key) : undefined;      // a light in the room with no power: no lamp, no flame, only the light
    if (c && !roomLight) roomLight = lab.atmosphere.addLight({ kind: 'point', position: new Vector3(c.x, c.y + 0.32, c.z), color: new Color(1.0, 0.68, 0.38), intensity: 5, range: 7 });
    else if (!c && roomLight) { lab.atmosphere.removeLight(roomLight); roomLight = null; }
  };

  // ---- the memory in the final room (Memory.ts): once its last piece has been found and put down
  const beatCbs: Array<(b: MemoryBeat) => void> = [], E_MAJORS = EVIDENCE.filter((e) => e.place === 'E' && e.major).map((e) => e.id), MEM_EVENT = 'E.memory';
  let mem: { t: number; place: MemoryPlace; torch: boolean; beat: MemoryBeat | null; her: boolean } | null = null;
  let flame: Sprite | null = null, screen: HTMLDivElement | null = null, grain: HTMLCanvasElement | null = null;
  const eye = { x: 0, y: 0, z: 0 };
  const rememberIfDone = (): void => {
    if (mem || !fin || story.state.happened(MEM_EVENT) || !E_MAJORS.every((id) => story.state.has(id))) return;
    const c = furnisher.candles.get(fin.key); if (!c || !furnisher.furnished(fin.key)) return;
    const p = app.play.player; let ux = p.x - c.x, uz = p.z - c.z; const L = Math.hypot(ux, uz);
    if (L < 0.3) { ux = Math.sin(fin.lit.house.yaw); uz = Math.cos(fin.lit.house.yaw); } else { ux /= L; uz /= L; }
    const ray = (dx: number, dz: number): number => Math.max(0.9, lab.collision.raycast(c.x, c.z, dx, dz, 6, walls));
    mem = { t: 0, place: { table: c, floor: c.floor, toward: { x: ux, z: uz }, room: ray(ux, uz), back: ray(-ux, -uz) }, torch: lab.flashlight.on, beat: null, her: false };
    story.state.happen(MEM_EVENT); const hh = app.hunt; if (hh) { hh.hunt.stop(); app.stage.hide(); }
    lab.flashlight.setOn(false); Object.assign(app.play.intro, { on: true, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0, breath: 0, viewK: 0 });
    const top = (FURNITURE_SIZE['wooden_candlestick']?.h ?? 0.2) * 0.92, tex = flameTexture();
    flame = new Sprite(new SpriteMaterial({ map: tex, color: new Color(1, 0.8, 0.55), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })); flame.scale.set(0.05, 0.09, 1); flame.position.set(c.x, c.y + top + 0.03, c.z); lab.scene.add(flame);
    if (typeof document !== 'undefined') {
      screen = document.createElement('div'); screen.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,.75) 100%)';
      grain = document.createElement('canvas'); grain.width = grain.height = 160; grain.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:overlay;opacity:0;image-rendering:pixelated';
      const black = document.createElement('div'); black.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0'; black.className = 'memory-black';
      screen.append(grain, black); document.body.append(screen);
    }
  };
  { const done = examine.onDone; examine.onDone = (id, kept) => { done?.(id, kept); rememberIfDone(); }; }
  const remember = (dt: number): void => {
    if (!mem || app.play.paused) return;
    mem.t += dt; const m = mem, flick = 0.5 + 0.5 * Math.sin(m.t * 23) * Math.sin(m.t * 7.3 + 1.1); const L = memoryAt(m.t, m.place, flick), b = memoryBeat(m.t);
    if (b !== m.beat) { m.beat = b; for (const f of beatCbs) f(b); }
    const I = app.play.intro, pl = app.play.player; pl.eye(1, eye);
    if (L.cam) { I.ox = L.cam.x - eye.x; I.oy = L.cam.y - eye.y; I.oz = L.cam.z - eye.z; I.yaw = L.cam.yaw - pl.yaw; I.pitch = L.cam.pitch - pl.pitch; } else { I.ox = I.oy = I.oz = I.yaw = I.pitch = 0; }
    if (L.her) {
      if (!m.her) { m.her = true; void app.stage.show(FIRST_MODEL); app.stage.current?.setStyle('calm'); }
      app.stage.setPose(L.her.x, m.place.floor, L.her.z, L.her.yaw); app.stage.gaze = L.her.gaze; const a = app.stage.current?.animator; if (a) a.speed = 0;
    } else if (m.her) { m.her = false; app.stage.hide(); }
    if (roomLight) roomLight.intensity = 5 + 22 * L.candle;                              // the candle lit, the room in its light
    if (flame) { flame.visible = L.candle > 0.02; (flame.material as SpriteMaterial).opacity = Math.min(1, L.candle); flame.scale.set(0.045 + 0.01 * flick, 0.085 + 0.02 * flick, 1); }
    const cv = app.renderer.gl.domElement; cv.style.filter = L.black >= 1 ? '' : `saturate(${L.sat.toFixed(3)}) sepia(${((1 - L.sat) * 0.35).toFixed(3)}) blur(${L.blur.toFixed(2)}px)`;
    if (screen && grain) {
      (screen.lastChild as HTMLDivElement).style.opacity = L.black.toFixed(3); grain.style.opacity = (L.grain * 0.22).toFixed(3); screen.style.opacity = String(Math.min(1, L.grain * 2.4 + L.black));
      const g = grain.getContext('2d'); if (g) { const d = g.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 150; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
    }
    if (m.t >= MEMORY.end) {                                                             // the room as it is; the night ends as the story stands
      mem = null; app.stage.hide(); if (roomLight) roomLight.intensity = 5; Object.assign(app.play.intro, { on: false, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0, breath: 1, viewK: 0 }); lab.flashlight.setOn(m.torch); cv.style.filter = '';
      if (flame) { lab.scene.remove(flame); (flame.material as SpriteMaterial).map?.dispose(); flame.material.dispose(); flame = null; }
      screen?.remove(); screen = null; grain = null;
      const all = EVIDENCE.filter((e) => e.major).every((e) => story.state.has(e.id));
      app.hunt?.end(all ? 'truth' : 'escape');
    }
  };
  app.onFrame.push(remember);
  let journal = false; const mouse = { x: 0, y: 0 };

  // ---- the quiet, and the first meeting
  const quick = typeof location !== 'undefined' && new URLSearchParams(location.search).get('meet') === 'now';
  let exploration = new Exploration(Math.random, exploreRequested(), story.state.happened('explore.done'));
  let first: FirstEncounter | null = null, stages: { id: string; list: Stage[] } | null = null, voice: EncounterSound | null = null, voiceOf: unknown = null;
  const walls = new Set(['house', 'wall']);
  const herHouse = () => { const k = story.her?.key; return k === undefined ? null : furnisher.house(k); };
  const build = (): FirstEncounter | null => {
    const hunt = app.hunt; if (!hunt) return null; const her = encounterHost(app, FIRST_MODEL, 'calm', { afraid: false }); if (!her) return null;
    const col = lab.collision, gp = lab.gameplay;
    const host: FirstHost = {
      ...her,
      walled(x0, z0, x1, z1) { const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); return d > 1e-3 && col.raycast(x0, z0, dx / d, dz / d, d, walls) < d - 0.05; },
      door: (id) => gp.doors.get(id)?.door ?? null,
      drift: (id, to, secs) => { gp.drift(id, to, secs); },
      setDoor: (id, a) => { gp.setDoor(id, a); },
      steps(path, every, y, n) { const e = app.menu?.audioEngine ?? null; if (e !== voiceOf) { voiceOf = e; voice = e ? new EncounterSound(e) : null; } voice?.steps(path, every, y, n, true); },
    };
    const f = new FirstEncounter(host, {
      inside: () => { const h = herHouse(), p = app.play.player; return !!h && Math.hypot(p.x - h.x, p.z - h.z) < h.r + 0.4 && hooksInside(); },
      found: () => (quick ? 99 : story.state.progress('A').found),
      busy: () => examine.active || journal,
      stages: () => {
        const h = herHouse(); if (!h || !furnisher.furnished(h.key)) return [];
        if (stages?.id !== h.id) { const ov = city.world.lib.open(h.variant); stages = { id: h.id, list: ov ? stagesOf(ov.shell.plan, h.key, h) : [] }; }
        return stages.list;
      },
      allowed: () => { const hh = app.hunt; return !!hh && hh.hunt.state === 'dormant' && !(hh.scares?.herShown ?? false) && !(hh.scares?.director.busy ?? false); },
    }, quick ? { ...FIRST, inside: 2 } : FIRST);
    if (story.state.happened('A.encounter')) f.finish();
    f.onDone = () => { story.state.happen('A.encounter'); exploration.met(); };
    return f;
  };
  const hooksInside = (): boolean => { const p = app.play.player, f = lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1.0); return !!f && f.surface !== 'concrete'; };

  return {
    story, examine, ui,
    get busy() { return examine.active || journal; },
    get holdHunt() { return !!mem || exploration.hold(first?.busy ?? false); },
    get quietLeft() { return exploration.left; },
    get herShown() { return first?.herShown ?? false; },
    get meeting() { return first?.busy ?? false; },
    get first() { return first; },
    get finalPursuit() { return story.state.happened(FINAL.event); },
    get remembering() { return !!mem; },
    onMemoryBeat: beatCbs,
    onFinalPursuit: finalCbs,
    get exploration() { return exploration; },
    begin(resumed) {
      if (!resumed) { story.state.forget('explore.done'); story.state.forget('A.encounter'); }
      exploration = new Exploration(Math.random, exploreRequested(), story.state.happened('explore.done'));
      first?.reset(); if (first && story.state.happened('A.encounter')) first.finish();
    },
    off: false,
    frame(dt, pressed, n, third) {
      if (!examine.active) focus();
      { const g = app.play.gun; if (g.state.owned) { const k = g.saved(), sig = `${k.chambers}${k.top}${k.loose}`; if (sig !== gunSig) { gunSig = sig; keepGun(); } } }   // what is in the gun, kept as it changes
      story.update(app.play.player.x, app.play.player.z);                       // the corner's pieces (place C) come and go with the player
      if (this.off) { if (examine.active) examine.end(false); ui?.holding(false, '', false); ui?.frame(dt); return false; }   // his night: nothing of hers moves
      if (!story.state.happened(FINAL.event) && story.state.found.length !== foundSeen) { foundSeen = story.state.found.length; if (finalReached(story.state.found)) beginFinal(); }   // a find that completes it
      finalRoom();
      if (story.state.happened(FINAL.event)) { if (app.hunt) app.hunt.hunt.final = true; if (!finalTold) { finalTold = true; for (const f of finalCbs) f(); } }   // the final pursuit: her pace, and those listening told once
      exploration.update(dt); if (exploration.over && !story.state.happened('explore.done')) story.state.happen('explore.done');
      if (!first) first = build();
      first?.update(dt);
      const useKey = third ? 'KeyF' : 'KeyE';
      if (examine.active) {
        const st = app.hunt?.hunt.state; if (st === 'capture' || st === 'attack') examine.end(false);   // she has you: it drops from your hands
        app.play.input.consumeMouse(mouse);                                     // the mouse turns the object, not the view
        for (let i = 0; i < n; i++) { const k = pressed[i]; if (k === useKey) examine.end(true); else if (k === 'KeyR' || k === 'Mouse2' || k === 'Escape') examine.end(false); }
        const zoom = (app.play.input.isDown('KeyW') ? 1 : 0) - (app.play.input.isDown('KeyS') ? 1 : 0);
        examine.frame(dt, mouse.x, mouse.y, zoom); focus(); ui?.holding(examine.active, third ? 'F' : 'E', examine.item?.takeable ?? false); ui?.frame(dt);
        return true;
      }
      ui?.holding(false, '', false);
      for (let i = 0; i < n; i++) if (pressed[i] === 'KeyJ') { journal = !journal; const p = story.state.progress(); ui?.journal(journal, story.state.journal(), p.found, p.total); }
      ui?.frame(dt);
      return journal;
    },
  };
}

/** A candle's flame: a soft warm teardrop, brightest low in its body (seen at arm's length it is a small glow, not a shape). */
function flameTexture(): CanvasTexture {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null; if (!c) return new CanvasTexture(null as unknown as HTMLCanvasElement);
  c.width = 32; c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(16, 40, 1, 16, 36, 22);
  r.addColorStop(0, 'rgba(255,250,225,1)'); r.addColorStop(0.35, 'rgba(255,196,110,.85)'); r.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 64);
  return new CanvasTexture(c);
}
