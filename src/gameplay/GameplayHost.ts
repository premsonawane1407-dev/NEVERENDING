/**
 * The world's interactive layer in the running game: the use key (F from behind the shoulder, E in first person, where F is the torch),
 * the prompt, door sounds through the game's sound engine, and who stands where for the doors (src/gameplay/Gameplay.ts).
 */
import { DoorAudio } from '../audio/DoorAudio';
import type { LabApp } from '../lab/LabApp';
import { InteractPrompt } from '../ui/InteractPrompt';
import type { Actor } from './Gameplay';
import { setCharacterIndoorLight } from '../characters/CharacterLook';

export function attachGameplay(app: LabApp): void {
  const g = app.lab.gameplay, play = app.play; if (!app.lab.city) return;
  const prompt = typeof document !== 'undefined' ? new InteractPrompt() : null; let audio: DoorAudio | null = null; let engine: unknown = null;
  const sound = (): DoorAudio | null => { const e = app.menu?.audioEngine ?? null; if (e !== engine) { engine = e; audio = e ? new DoorAudio(e) : null; } return audio; };
  g.onDoorSound = (s, loud, outer, x, y, z) => sound()?.play(s, loud, outer, x, y, z);
  g.onNote = (t) => prompt?.say(t);
  const me: Actor = { x: 0, y: 0, z: 0, look: 0, r: 0.3 };
  let last = -1, inside = 0;
  play.onPlayFrame = (dt, pressed, n, third, held) => {
    const p = play.player; me.x = p.x; me.z = p.z; me.y = p.y + 1.0; me.r = p.cfg.radius;
    me.look = Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw));                                         // the view's heading (the camera looks down -z at yaw 0)
    g.frame(dt, held ? null : me); last = app.time;
    // indoors (a house floor under the camera) the characters lose most of the sky's light, as the walls do (interiors/daylight.ts), over about half a second
    const cam = app.lab.camera.position, under = g.floors.at(cam.x, cam.z, cam.y - 1.0, 1.2), want = under && under.surface !== 'concrete' ? 1 : 0; inside += (want - inside) * Math.min(1, dt * 4); setCharacterIndoorLight(1 - 0.7 * inside);
    const key = third ? 'KeyF' : 'KeyE';
    for (let i = 0; i < n; i++) if (pressed[i] === key && !held) g.use();
    const f = g.interactions.focus, label = f?.label() ?? null; prompt?.set(f && label ? (third ? 'F' : 'E') : null, label); prompt?.frame(dt);
  };
  // doors keep swinging (and the prompt goes) while the game is paused or the opening has the camera
  app.onFrame.push((dt) => { if (app.time !== last && (!play.active || play.paused || play.intro.on)) { g.frame(play.paused ? 0 : dt, null); prompt?.set(null, null); prompt?.frame(dt); if (!play.active) { inside = 0; setCharacterIndoorLight(1); } } });
}
