/**
 * The story in the running game (stage 2): picks her house when the city is ready, lets the Furnisher leave her things in it, and handles
 * examining them (gameplay/Examine.ts) and the journal (J). Called from the play frame before the use key is read: while something is held
 * up, or the journal is open, the keys are the story's.
 */
import type { LabApp } from '../lab/LabApp';
import { Examine } from '../gameplay/Examine';
import { StoryUI } from '../ui/StoryUI';
import { evidenceAt } from './evidence';
import { Story } from './Story';

export interface StoryController { readonly story: Story; readonly examine: Examine; readonly ui: StoryUI | null; frame(dt: number, pressed: readonly string[], n: number, third: boolean): boolean; get busy(): boolean }

export function attachStory(app: LabApp): StoryController | null {
  const lab = app.lab, city = lab.city, furnisher = lab.furnisher; if (!city || !furnisher) return null;
  const storage = typeof localStorage !== 'undefined' && !new URLSearchParams(location.search).has('fresh') ? localStorage : null;
  const examine = new Examine(lab.camera, lab.scene), ui = typeof document !== 'undefined' ? new StoryUI() : null;
  let cued = false;
  const story = new Story(storage, city.world.seed, {
    load: (name) => furnisher.piece(name),
    add: (i) => lab.gameplay.interactions.add(i), remove: (id) => lab.gameplay.interactions.remove(id),
    inside: () => { const p = app.play.player, f = lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1.0); return !!f && f.surface !== 'concrete'; },     // (the front step is concrete: outside)
    examine: (id, obj, e) => {
      examine.begin({ id, root: obj.root, w: obj.w, h: obj.h, hasBack: !!e.back, takeable: e.takeable });
      if (story.state.find(id)) { ui?.say('Added to the journal'); if (e.major && !cued) { cued = true; app.hunt?.music?.cue('story', 0.5); } }         // the first piece of her: the story's piano
    },
  });
  examine.onBack = (id) => { if (story.state.seeBack(id)) ui?.say('Something is written on the back'); };
  examine.onDone = (id, kept) => { if (kept && story.state.take(id)) { lab.gameplay.interactions.remove(id); const e = evidenceAt('A').find((x) => x.id === id); ui?.say(`Kept: ${e?.title ?? 'it'}`); } };
  if (lab.spawn) story.choose(city.world, lab.spawn);
  furnisher.story = story;
  let journal = false; const mouse = { x: 0, y: 0 };

  return {
    story, examine, ui,
    get busy() { return examine.active || journal; },
    frame(dt, pressed, n, third) {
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
      for (let i = 0; i < n; i++) if (pressed[i] === 'KeyJ') { journal = !journal; const p = story.state.progress('A'); ui?.journal(journal, story.state.journal(), p.found, p.total); }
      ui?.frame(dt);
      return journal;
    },
  };
}
