/**
 * What is said while you play, shown as captions: what the one you play mutters, and what she whispers. Pure: it is told what is going on each frame and says
 * when a line is due. Every line is original; add to them freely.
 */
import type { HuntState } from '../hunt/Hunt';
import type { PreyState } from '../hunt/Prey';

export type Speaker = 'you' | 'her' | 'them';
export type Cue = 'start' | 'again' | 'walking' | 'standing' | 'running' | 'dark' | 'seen' | 'saw' | 'chased' | 'wounded' | 'lost' | 'goal' | 'watching' | 'coming' | 'searching' | 'noticed' | 'fleeing' | 'hiding';
export interface Line { who: Speaker; text: string; cue: Cue }

export const LINES: Record<Cue, { who: Speaker; lines: readonly string[] }> = {
  start: { who: 'you', lines: ['Okay. Find a house with the lights on.', 'This street was never this long.', 'Just keep walking.', 'Somebody has to be awake. Somebody.'] },
  again: { who: 'you', lines: ['This again. The same street.', 'I have been here before. I know I have.', 'She found me last time. Not this time.', 'Start over. Stay calm.'] },
  walking: { who: 'you', lines: ['That mailbox. I already passed that mailbox.', 'No cars. No dogs. Nothing.', 'Why is every door shut?', 'The lamps sound like they are talking.', 'How long have I been walking?', 'That curtain moved. Didn’t it?', 'If anyone is out here... say something.', 'Too quiet for this many houses.', 'I should have stayed inside.', 'Somewhere a screen door is banging. There’s no wind.'] },
  standing: { who: 'you', lines: ['Don’t stop. Why did you stop?', 'Listen... just listen.', 'My legs won’t stop shaking.', 'Breathe. In. Out.', 'Which way did I come from?'] },
  running: { who: 'you', lines: ['Keep going. Keep going.', 'Don’t trip. Do not trip.', 'My lungs are burning.'] },
  dark: { who: 'you', lines: ['No. Light back on.', 'I can’t see my own hands.', 'Dark is fine. Dark is fine. It isn’t.', 'Things feel closer without it.'] },
  seen: { who: 'you', lines: ['Who is that?', 'Hello...? Are you hurt?', 'She’s just standing there.', 'Why is she looking at me?'] },
  saw: { who: 'you', lines: ['What is that noise?', 'That’s a chainsaw. That is a chainsaw.', 'No. No, no, no.'] },
  chased: { who: 'you', lines: ['Run!', 'Don’t look back. Don’t look back.', 'Get away from me!', 'Move. Move!'] },
  wounded: { who: 'you', lines: ['Agh... my side.', 'It’s deep. Keep moving.', 'Not like this.', 'I’m bleeding. I’m really bleeding.'] },
  lost: { who: 'you', lines: ['...Is she gone?', 'Quiet. Stay quiet.', 'She’ll be back. I know she will.'] },
  goal: { who: 'you', lines: ['There. Every light on.', 'Almost there. Almost.', 'Please let that door be open.'] },
  watching: { who: 'her', lines: ['...there you are.', 'You came back.', 'Don’t walk so fast.', 'I only want you to stay.', 'Nobody leaves this street.', 'Look at me.', 'I kept a light off for you.'] },
  coming: { who: 'her', lines: ['Stay!', 'Stay with me!', 'Don’t you dare run.', 'Mine. Mine. Mine.'] },
  searching: { who: 'her', lines: ['I can hear you breathing.', 'Where did you go?', 'Come out. I’m not angry.', 'You always hide. Every time.'] },
  noticed: { who: 'them', lines: ['Is somebody there?', 'Hello?', 'I heard that...'] },
  fleeing: { who: 'them', lines: ['No, no, no!', 'Help! Somebody!', 'Leave me alone!', 'Please don’t!'] },
  hiding: { who: 'them', lines: ['Don’t breathe.', 'Please go past. Please.', 'She can’t see me. She can’t.'] },
};

export interface Scene {
  speed: number; sprinting: boolean; torch: boolean;
  /** her, while the hunt is on; `seen`: she is in the picture */ hunt: { state: HuntState; seen: boolean; distance: number; wounds: number } | null;
  /** metres to the lit house */ goal: number | null;
}

/** how soon after the line before it each may break in (seconds) */
const BREAKS: Partial<Record<Cue, number>> = { wounded: 0.2, chased: 0.8, saw: 1.4, seen: 1.4, coming: 1.6, lost: 2.5, searching: 2.5, goal: 3.5, dark: 5, start: 0, again: 0 };
const AFTER: readonly HuntState[] = ['charge', 'attack', 'stagger'];

export class Chatter {
  private t = 0; private since = 99; private opening: Cue = 'start'; private opened = false;
  private waiting: Array<{ cue: Cue; in: number; left: number }> = [];
  private ambient = 14; private whisper = 5; private still = 0; private dark = -1;
  private seen = false; private goal = false; private was: HuntState = 'dormant'; private wounds = 0; private torch = true; private prey: PreyState | '' = '';
  private readonly bags = new Map<Cue, string[]>(); private readonly last = new Map<Cue, string>();
  private a: number;

  constructor(seed = 11) { this.a = seed >>> 0; }
  private rnd(): number { let t = (this.a = (this.a + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  private between(a: number, b: number): number { return a + (b - a) * this.rnd(); }

  /** a new run; `again` = after being caught */
  restart(again: boolean): void {
    this.t = 0; this.since = 99; this.opening = again ? 'again' : 'start'; this.opened = false; this.waiting = []; this.ambient = 14; this.whisper = 5; this.still = 0; this.dark = -1;
    this.seen = false; this.goal = false; this.was = 'dormant'; this.wounds = 0; this.torch = true; this.prey = '';
  }

  /** every line of a cue is used once before any is used again, and never twice running */
  private line(cue: Cue): Line {
    let bag = this.bags.get(cue);
    if (!bag?.length) { bag = [...LINES[cue].lines]; this.bags.set(cue, bag); }
    let i = Math.floor(this.rnd() * bag.length);
    if (bag[i] === this.last.get(cue) && bag.length > 1) i = (i + 1) % bag.length;
    const text = bag.splice(i, 1)[0]!; this.last.set(cue, text); this.since = 0;
    return { who: LINES[cue].who, text, cue };
  }

  private want(cue: Cue, after = 0): void { this.waiting.push({ cue, in: after, left: 4 }); }

  update(dt: number, s: Scene): Line | null {
    this.t += dt; this.since += dt;
    const h = s.hunt, state = h?.state ?? 'dormant', about = !!h && state !== 'dormant' && state !== 'dead';
    if (!this.opened && this.t >= 2.5) { this.opened = true; this.want(this.opening); }
    if (h) {
      if (h.wounds > this.wounds) this.want('wounded');
      this.wounds = h.wounds;
      if (about && h.seen && !this.seen && state !== 'capture') { this.seen = true; this.want('seen'); }
      if (state === 'startSaw' && this.was !== 'startSaw') this.want('saw');
      if (state === 'charge' && !AFTER.includes(this.was)) { this.want('chased'); this.want('coming', 2.4); }
      if (AFTER.includes(this.was) && (state === 'search' || state === 'leave')) { this.want('lost', 0.8); if (state === 'search') this.want('searching', 5); }
    }
    this.was = state;
    if (!this.goal && s.goal !== null && s.goal < 32) { this.goal = true; this.want('goal'); }
    if (this.torch && !s.torch) this.dark = 1.5; else if (s.torch) this.dark = -1;
    this.torch = s.torch;
    if (this.dark > 0) { this.dark -= dt; if (this.dark <= 0) this.want('dark'); }

    // ---- what has just happened comes first: the most pressing line that may break in now
    let pick: (typeof this.waiting)[number] | null = null;
    for (const w of this.waiting) { if (w.in > 0) { w.in -= dt; continue; } w.left -= dt; if (this.since >= (BREAKS[w.cue] ?? 3) && (!pick || (BREAKS[w.cue] ?? 3) < (BREAKS[pick.cue] ?? 3))) pick = w; }
    this.waiting = this.waiting.filter((w) => w.left > 0 && w !== pick);
    if (pick) return this.line(pick.cue);

    // ---- her, while she watches and follows
    if (about && (state === 'observe' || state === 'stalk') && h!.distance < 40) {
      this.whisper -= dt;
      if (this.whisper <= 0 && this.since > 3.5) { this.whisper = this.between(10, 18); return this.line('watching'); }
    }
    // ---- and, when nothing is going on, thinking aloud
    this.still = s.speed < 0.3 ? this.still + dt : 0;
    if (!about && !this.waiting.length && this.dark <= 0) {                                        // a thought never gets in ahead of a reaction
      this.ambient -= dt;
      if (this.still > 11 && this.since > 9) { this.still = -20; this.ambient = this.between(16, 30); return this.line('standing'); }
      if (this.ambient <= 0 && this.since > 8 && s.speed >= 0.3) { this.ambient = this.between(16, 32); return this.line(s.sprinting ? 'running' : 'walking'); }
    }
    return null;
  }

  /** playing as the Huntress: what the one you are after comes out with */
  hunted(dt: number, state: PreyState): Line | null {
    this.since += dt; const was = this.prey; this.prey = state;
    if (state === was) return null;
    const cue: Cue | null = state === 'look' ? 'noticed' : state === 'run' ? 'fleeing' : state === 'hide' ? 'hiding' : null;
    return cue && this.since > 2.5 ? this.line(cue) : null;
  }
}

/** how long a caption stays up (seconds) */
export const reading = (text: string): number => Math.max(2.4, Math.min(5.2, 1.6 + text.length * 0.06));
