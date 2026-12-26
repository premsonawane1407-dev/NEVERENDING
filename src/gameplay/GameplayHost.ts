/**
 * The world's interactive layer in the running game: the use key (F from behind the shoulder, E in first person, where F is the torch),
 * the prompt, door sounds through the game's sound engine, and who stands where for the doors (src/gameplay/Gameplay.ts).
 */
import { createThrowing } from './Throwing';
import { createWindows } from './Windows';
import { createSqueeze } from './Squeeze';
import { createFenceClimb } from './FenceClimb';
import { createBarricade } from './Barricade';
import { createDrawers } from './Drawers';
import { BrokenGlass } from './BrokenGlass';
import { DoorAudio } from '../audio/DoorAudio';
import type { LabApp } from '../lab/LabApp';
import { InteractPrompt } from '../ui/InteractPrompt';
import type { Actor } from './Gameplay';
import { setCharacterIndoorLight } from '../characters/CharacterLook';
import { attachStory } from '../story/StoryHost';

export function attachGameplay(app: LabApp): void {
  const g = app.lab.gameplay, play = app.play; if (!app.lab.city) return;
  const prompt = typeof document !== 'undefined' ? new InteractPrompt() : null; let audio: DoorAudio | null = null; let engine: unknown = null;
  const sound = (): DoorAudio | null => { const e = app.menu?.audioEngine ?? null; if (e !== engine) { engine = e; audio = e ? new DoorAudio(e) : null; } return audio; };
  g.onDoorSound = (s, loud, outer, x, y, z) => sound()?.play(s, loud, outer, x, y, z);
  g.onNote = (t) => prompt?.say(t);
  g.onDoorUse = (id) => { const r = g.doors.get(id); if (r) play.body.reachDoor(r.door, r.door.locked); };   // her free hand on it, from behind the shoulder (player/locomotion/DoorReach.ts)
  const me: Actor = { x: 0, y: 0, z: 0, look: 0, r: 0.3 };
  let last = -1, inside = 0, lockedByUs = false;
  const glass = new BrokenGlass(app.lab.scene, app.lab.city?.world.lib.env ?? null); app.glass = glass;                                   // broken glass on floors: walked on, it crunches
  if (app.lab.furnisher) { app.lab.furnisher.onGlass = (x, y, z, seed) => glass.scatter(x, y, z, seed); app.lab.furnisher.onRelease = (x, z, r) => glass.clear(x, z, r); }
  const story = attachStory(app); app.story = story;
  const throwing = createThrowing(app); app.throwing = throwing;
  const barricade = createBarricade(app); app.barricade = barricade; const windows = createWindows(app); app.windows = windows; const squeeze = createSqueeze(app); app.squeeze = squeeze; const climb = createFenceClimb(app); app.fenceClimb = climb; const drawers = createDrawers(app); app.drawers = drawers;   // furniture against a door (4d), windows opened and climbed through (4e)
  play.onPlayFrame = (dt, pressed, n, third, held) => {
    sound();                                                                                          // (made, and its recordings loading, as soon as there is sound: the first door is heard recorded)
    const p = play.player; me.x = p.x; me.z = p.z; me.y = p.y + 1.0; me.r = p.cfg.radius; g.hurry = p.sprinting || p.speed > 2.6;
    me.look = Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw));                                         // the view's heading (the camera looks down -z at yaw 0)
    // something held up to examine, or the journal open: the keys are the story's; while examining the player stands still (HuntHost keeps the lock too)
    const busy = story?.frame(dt, pressed, n, third) ?? false, examining = story?.examine.active ?? false; g.examining = examining;
    if (examining) { play.grab.lock = true; lockedByUs = true; } else if (lockedByUs) { play.grab.lock = false; lockedByUs = false; }
    g.frame(dt, held || examining ? null : me); last = app.time;
    throwing?.frame(dt, pressed, n, held || examining || busy); barricade?.frame(dt); windows?.frame(dt); squeeze.frame(dt); climb.frame(dt); drawers?.frame(dt);
    // indoors (a house floor under the camera) the characters lose most of the sky's light, as the walls do (interiors/daylight.ts), over about half a second
    const cam = app.lab.camera.position, under = g.floors.at(cam.x, cam.z, cam.y - 1.0, 1.2), want = under && under.surface !== 'concrete' ? 1 : 0; inside += (want - inside) * Math.min(1, dt * 4); setCharacterIndoorLight(1 - 0.7 * inside);
    const key = third ? 'KeyF' : 'KeyE';
    if (!busy) for (let i = 0; i < n; i++) if (pressed[i] === key && !held) {
      // from behind the shoulder, a door further than an arm's length: she steps up to it first, then uses it with her free hand (player/locomotion/DoorReach.ts)
      const f = g.interactions.focus, r = third && f ? g.doors.get(f.id) : undefined;
      if (r && r.item === f) play.body.approachDoor(r.door, r.door.spec.closedAt, r.door.locked, () => r.item.use()); else g.use();
    }
    const f = busy ? null : g.interactions.focus, label = f?.label() ?? null; prompt?.set(f && label ? (third ? 'F' : 'E') : null, label); prompt?.frame(dt);
  };
  // doors keep swinging (and the prompt goes) while the game is paused or the opening has the camera
  app.onFrame.push((dt) => { if (app.time !== last && (!play.active || play.paused || play.intro.on)) { g.frame(play.paused ? 0 : dt, null); prompt?.set(null, null); prompt?.frame(dt); if (!play.active) { inside = 0; setCharacterIndoorLight(1); } } });
}
