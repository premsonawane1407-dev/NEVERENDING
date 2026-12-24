/** Who can be played. Data only: a new person is a converted GLB in public/assets/models (see tools/characters/protagonists.mjs) and a `model` name here. */
export interface Protagonist { id: string; name: string; line: string; /** null: not in the game yet */ model: string | null; /** how they walk (default female) */ build?: 'male' }

export const PROTAGONISTS: readonly Protagonist[] = [
  { id: 'survivor', name: 'The Survivor', line: 'A torch, a street, and one house with every light on.', model: 'survivor' },
  { id: 'daren', name: 'Daren', line: 'He is sure he knows this street.', model: 'daren', build: 'male' },
  { id: 'suit', name: 'The Man in the Suit', line: 'Still dressed for somewhere he never arrived.', model: 'suit', build: 'male' },
  { id: 'soon-1', name: 'Unknown', line: 'Coming soon.', model: null },
  { id: 'soon-2', name: 'Unknown', line: 'Coming soon.', model: null },
];

/** The chosen one, or the first who is in the game if the stored choice is not. */
export const protagonist = (id: string): Protagonist & { model: string } => (PROTAGONISTS.find((p) => p.id === id && p.model) ?? PROTAGONISTS.find((p) => p.model)!) as Protagonist & { model: string };
