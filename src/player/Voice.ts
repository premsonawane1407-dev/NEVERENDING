/** Listens to what is going on in the game and puts the captions up (dialogue.ts decides what is said). */
import type { LabApp } from '../lab/LabApp';
import { Captions } from '../ui/Captions';
import { Chatter } from './dialogue';

export class Voice {
  private readonly chatter = new Chatter(); private readonly captions = new Captions();
  /** how the last run ended, until the next one starts */
  private ended: 'caught' | 'won' | null = null;

  constructor(private readonly app: LabApp) {}

  hide(): void { this.captions.clear(); }

  frame(dt: number): void {
    const app = this.app, play = app.play;
    if (!app.settings.accessibility.captions) { this.captions.clear(); return; }
    if (play.paused || play.intro.on || app.gallery?.open) { this.captions.update(0, false); return; }
    let line = null;
    if (app.asHer) line = app.asHer.prey ? this.chatter.hunted(dt, app.asHer.prey.state) : null;
    else {
      const game = app.hunt, hunt = game?.hunt;
      if (hunt?.state === 'dead' || game?.won) { this.captions.clear(); this.ended = game?.won ? 'won' : 'caught'; return; }      // the end card has the screen
      if (this.ended) { this.chatter.restart(this.ended === 'caught'); this.ended = null; }
      const p = play.player, goal = game?.goal ?? null;
      line = this.chatter.update(dt, {
        speed: p.speed, sprinting: p.sprinting, torch: app.lab.flashlight.on, goal: goal ? Math.hypot(goal.x - p.x, goal.z - p.z) : null,
        hunt: game && hunt ? { state: hunt.state, seen: hunt.state !== 'dormant' && hunt.distance < 45 && game.world.playerSees(hunt.x, hunt.z), distance: hunt.distance, wounds: hunt.wounds } : null,
      });
    }
    if (line) this.captions.say(line);
    this.captions.update(dt, true);
  }
}
