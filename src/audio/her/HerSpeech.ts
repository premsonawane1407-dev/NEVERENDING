/**
 * Her few words (the owner, 2026-12-26: "Start her speech"). She is Clara Whitmore, killed on the night of her date (story/evidence.ts), and
 * what little she says is what she said, or heard, that night: she is still looking for the man who never came to the table, still pleading,
 * still repeating his "don't be afraid". Pure: from her state of mind, her distance, whether the player is hidden, and the time, it says when
 * she speaks and which line. HerVoice asks it before each breath; WeepSound and the memory take their own lines (PLEAD, MEMORY_LINE).
 *
 * The lines (one performer, Reitanna on Freesound, CC0: the same woman whose growls, grunts and crying are hers, so it stays one voice):
 *  - "Where are you?"        searching, when she has lost you and is looking (her_say_where)
 *  - "I know you're here."   drawn out, when you are hidden and she is searching close by the place you are in (her_say_know)
 *  - "Don't be afraid."      stalking, coming on slowly at you: his words from that night in her mouth (her_say_afraid)
 *  - "Please."               now and then inside her weeping, and once in the Escape ending's last shot (her_say_please, WeepSound)
 *  - "Yes?"                  in the memory, as she turns to whoever has come into the room (her_say_yes, HuntHost)
 *
 * Why so few, and when (references):
 *  - Fatal Frame II (2003): the ghosts are heard "muttering stuff they said before they died", one repeating "It hurts", one "calling out for a
 *    lost loved one" (Dread Central, "Dissonant Voices: the unsettling sounds of Fatal Frame II"). Her lines are fragments of her own last night.
 *  - Resident Evil 7 (2017): Marguerite Baker talks as she searches the house and as she comes for Ethan ("Come on now with me"); Outlast:
 *    Whistleblower (2014): Eddie Gluskin calls to the player as he hunts him. A hunter's voice says where she is and that she is looking.
 *  - Alien: Isolation and Resident Evil 2's Mr. X say nothing at all, and the charge here stays wordless (growl and panting, HerVoice): words in
 *    the chase would only blunt it.
 *  - Lines lose their power when repeated: Valve's dialogue rules remember what was said and do not say it again soon (Ruskin, "Rule databases
 *    for contextual dialog and game logic", GDC 2012); players name the repeated bark as the thing they tire of (PC Gamer, "Which NPC bark are
 *    you most sick of hearing?"). So: each line at most once a hunt, any line at most every 70 s, at most two a hunt, and never the same line
 *    twice running.
 *  - Words have to be near to be words: a normal voice is about 60 dB(A) at 1 m and a raised one about 66 (ISO 9921's table of vocal effort),
 *    falling 6 dB with each doubling of distance, so a murmur is lost in a night street's bed beyond 8 - 10 m and a call carries about twice as
 *    far. So "where are you?" is called (raised, heard to 18 m), "don't be afraid" is said low and only inside 7 m, and "I know you're here" is
 *    said by the place you hide, through its doors. Measured in the renders (tools/audio/her-render.mjs): the call stands about 5 dB over the
 *    street's bed in the speech band at 11 m.
 */
import type { Mind } from '../../hunt/Perception';
import type { Rng } from '../rng';

export type Line = 'where' | 'know' | 'afraid';
export const LINE_BANK: Record<Line, string> = { where: 'her_say_where', know: 'her_say_know', afraid: 'her_say_afraid' };
/** each line: the state (or hiding) it belongs to, where she must be (m), how long in it before she may speak (s), its chance at each try, dB */
export const SPEECH = {
  where: { minds: ['searching', 'lostTarget'] as Mind[], near: 4, far: 18, after: 3, chance: 0.35, db: 10 },
  know: { minds: ['searching', 'investigating'] as Mind[], near: 1.5, far: 8, after: 2.5, chance: 0.6, db: -3 },
  afraid: { minds: ['stalking'] as Mind[], near: 3, far: 7, after: 1.5, chance: 0.5, db: 10 },
  /** any line at most every `cool` s; at most `perHunt` lines a hunt; a try every `every` s while a line could fall */ cool: 70, perHunt: 2, every: 2.2,
  /** how long her breath waits after a line (s) */ breath: 1.2,
} as const;
/** her pleading inside the weeping: one stretch in `one` (not the first), at most every `cool` s, this far under the crying (dB) */
export const PLEAD = { one: 4, cool: 22, db: -3, /** in the Escape ending's shot, this long after it begins (s) */ escape: 2.4 } as const;
/** the memory's one word: at its 'look' beat, this long in (s), as her head comes round (Memory.ts: she meets the eye at 35 % of the beat) */
export const MEMORY_LINE = { bank: 'her_say_yes', at: 0.75, db: -4 } as const;
export const SPEECH_BANKS = ['her_say_where', 'her_say_know', 'her_say_afraid', 'her_say_please', 'her_say_yes'];

export class HerSpeech {
  private since = 1e9; private inMind = 0; private mind: Mind = 'dormant'; private tryIn = 0; private hunt = 0; private last: Line | null = null;
  private readonly used = new Set<Line>();
  /** what was said, by line (tests and checks) */ readonly said: Record<string, number> = {};
  constructor(private readonly rng: Rng) {}

  /** Advance by `dt`; returns the line to say now, or null. `hidden`: the player is in a hiding place. */
  update(dt: number, mind: Mind, distance: number, hidden: boolean): Line | null {
    this.since += dt;
    if (mind !== this.mind) {
      if (mind === 'dormant' || mind === 'cooldown') { this.hunt = 0; this.used.clear(); }   // a hunt is over: next time she may speak again
      this.mind = mind; this.inMind = 0; this.tryIn = 0;
    }
    this.inMind += dt; if ((this.tryIn -= dt) > 0) return null; this.tryIn = SPEECH.every;
    if (this.since < SPEECH.cool || this.hunt >= SPEECH.perHunt) return null;
    const line = this.pick(mind, distance, hidden); if (!line || this.rng() >= SPEECH[line].chance) return null;
    this.since = 0; this.hunt++; this.used.add(line); this.last = line; this.said[line] = (this.said[line] ?? 0) + 1;
    return line;
  }
  private pick(mind: Mind, d: number, hidden: boolean): Line | null {
    const ok = (l: Line): boolean => { const s = SPEECH[l]; return s.minds.includes(mind) && d >= s.near && d <= s.far && this.inMind >= s.after && !this.used.has(l) && this.last !== l; };
    if (hidden) return ok('know') ? 'know' : null;          // hidden, she does not ask where you are: she knows
    if (ok('afraid')) return 'afraid';
    if (ok('where')) return 'where';
    return null;
  }
}
