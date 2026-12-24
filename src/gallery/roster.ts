/** Who can be looked at in the studio, and what each of them can be asked to do. Data only. */
import { PROTAGONISTS } from '../player/protagonists';

/** how she handles the chainsaw while a move plays (only the form that carries it) */
export type SawAct = 'rest' | 'start' | 'stalk' | 'charge' | 'strike';
export interface Move { id: string; label: string; /** m/s: above 0 she paces the floor */ speed: number; /** animator style (HumanAnimator STYLES) */ style: string; saw?: SawAct; /** false: she does not turn her head to you */ gaze?: boolean; /** a playable body only: running, or crouched as when hiding */ pose?: 'walk' | 'run' | 'hide' }
export interface Form { id: string; label: string; /** 'armed' (built with the separate saw) or a character file name */ model: string; /** a playable body (SurvivorFigure) and not one of the monsters' */ playable?: boolean; line: string; moves: Move[] }
export interface Antagonist { id: string; name: string; line: string; /** empty: not in the game yet */ forms: Form[]; /** what stands on the floor while she is not there to see */ figure?: 'hollow' | 'none' }

const HUNTRESS: Antagonist = {
  id: 'huntress', name: 'The Huntress', line: 'She still wants to be found.',
  forms: [
    { id: 'saw', label: 'Chainsaw', model: 'armed', line: 'What comes down the street for you.', moves: [
      { id: 'wait', label: 'Waiting', speed: 0, style: 'chainsaw', saw: 'rest' },
      { id: 'start', label: 'Starting the saw', speed: 0, style: 'chainsaw', saw: 'start' },
      { id: 'stalk', label: 'Stalking', speed: 1.15, style: 'chainsaw', saw: 'stalk', gaze: false },
      { id: 'charge', label: 'Charging', speed: 3.8, style: 'chainsaw', saw: 'charge', gaze: false },
      { id: 'strike', label: 'Striking', speed: 0, style: 'chainsaw', saw: 'strike' },
    ] },
    { id: 'hunter', label: 'Hunter', model: 'huntress_hunter', line: 'Empty hands, head down, coming.', moves: [
      { id: 'watch', label: 'Watching you', speed: 0, style: 'hunter' },
      { id: 'walk', label: 'Stalking', speed: 1.15, style: 'hunter', gaze: false },
      { id: 'run', label: 'Running', speed: 3.6, style: 'hunter', gaze: false },
    ] },
    { id: 'calm', label: 'Calm', model: 'huntress_calm', line: 'Before. Or what she lets you see first.', moves: [
      { id: 'stand', label: 'Standing', speed: 0, style: 'calm' },
      { id: 'walk', label: 'Walking', speed: 1.05, style: 'calm', gaze: false },
      { id: 'shake', label: 'Shaking', speed: 0, style: 'distressed' },
    ] },
    { id: 'weep', label: 'Weeping', model: 'huntress_crying', line: 'Do not go closer to comfort her.', moves: [
      { id: 'cry', label: 'Crying', speed: 0, style: 'crying', gaze: false },
      { id: 'walk', label: 'Walking, sobbing', speed: 0.7, style: 'crying', gaze: false },
    ] },
  ],
};

export const ROSTER: readonly Antagonist[] = [
  HUNTRESS,
  { id: 'hollow', name: 'The Hollow', line: 'Very tall. No face. Coming soon.', forms: [], figure: 'hollow' },
  { id: 'unknown-1', name: 'Unknown', line: 'Coming soon.', forms: [], figure: 'none' },
  { id: 'unknown-2', name: 'Unknown', line: 'Coming soon.', forms: [], figure: 'none' },
];

/** The playable people, as the protagonist screen shows them: each in the game has the same four poses; the rest are still to come. */
export const PLAYERS: readonly Antagonist[] = PROTAGONISTS.map((p) => ({
  id: p.id, name: p.name, line: p.line, figure: 'none',
  forms: p.model ? [{ id: 'body', label: 'Body', model: p.model, playable: true, line: p.line, moves: [
    { id: 'stand', label: 'Standing', speed: 0, style: 'calm' },
    { id: 'walk', label: 'Walking', speed: 1.2, style: 'calm', gaze: false },
    { id: 'run', label: 'Running', speed: 3.5, style: 'calm', pose: 'run', gaze: false },
    { id: 'hide', label: 'Hiding', speed: 0, style: 'calm', pose: 'hide' },
  ] }] : [],
}));
