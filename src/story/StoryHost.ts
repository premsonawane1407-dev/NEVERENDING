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
import { evidenceById, ROUNDS_SPOTS } from './evidence';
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
  readonly exploration: Exploration;
  /** a run begins (HuntHost, once play starts): `resumed` for Continue */ begin(resumed: boolean): void;
}

export function attachStory(app: LabApp): StoryController | null {
  const lab = app.lab, city = lab.city, furnisher = lab.furnisher; if (!city || !furnisher) return null;
  void app.stage?.preload(FIRST_MODEL);
  const storage = typeof localStorage !== 'undefined' && !new URLSearchParams(location.search).has('fresh') ? localStorage : null;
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
    story.state.happen(FINAL.event); const hh = app.hunt;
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
    get holdHunt() { return exploration.hold(first?.busy ?? false); },
    get quietLeft() { return exploration.left; },
    get herShown() { return first?.herShown ?? false; },
    get meeting() { return first?.busy ?? false; },
    get first() { return first; },
    get finalPursuit() { return story.state.happened(FINAL.event); },
    onFinalPursuit: finalCbs,
    get exploration() { return exploration; },
    begin(resumed) {
      if (!resumed) { story.state.forget('explore.done'); story.state.forget('A.encounter'); }
      exploration = new Exploration(Math.random, exploreRequested(), story.state.happened('explore.done'));
      first?.reset(); if (first && story.state.happened('A.encounter')) first.finish();
    },
    frame(dt, pressed, n, third) {
      { const g = app.play.gun; if (g.state.owned) { const k = g.saved(), sig = `${k.chambers}${k.top}${k.loose}`; if (sig !== gunSig) { gunSig = sig; keepGun(); } } }   // what is in the gun, kept as it changes
      story.update(app.play.player.x, app.play.player.z);                       // the corner's pieces (place C) come and go with the player
      if (!story.state.happened(FINAL.event) && story.state.found.length !== foundSeen) { foundSeen = story.state.found.length; if (finalReached(story.state.found)) beginFinal(); }   // a find that completes it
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
        examine.frame(dt, mouse.x, mouse.y, zoom); ui?.holding(examine.active, third ? 'F' : 'E', examine.item?.takeable ?? false); ui?.frame(dt);
        return true;
      }
      ui?.holding(false, '', false);
      for (let i = 0; i < n; i++) if (pressed[i] === 'KeyJ') { journal = !journal; const p = story.state.progress(); ui?.journal(journal, story.state.journal(), p.found, p.total); }
      ui?.frame(dt);
      return journal;
    },
  };
}
