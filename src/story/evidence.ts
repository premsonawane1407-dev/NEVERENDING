/**
 * The evidence of her last night (stage 2 of docs/EXPANSION/PLAN.md): what each object is, where it belongs, what it shows when examined and what
 * the player writes in the journal about it. Pure data and rules, no three.js.
 *
 * The story (the owner's ChatGPT plan, Acts III and IV): a woman who lived on this street got ready for a date one Friday night in October and
 * was never seen again; the man she was meeting was the killer. The player pieces this together from her belongings in five places:
 * A her house, B the meeting place, C a street intersection, D an abandoned house he used, E the final room. Her name is found, never told
 * (docs/EXPANSION/PLAN.md, Decisions). Place E (his own house, FinalRoom.ts) opens only once the final pursuit has begun.
 *
 * Every name, date and place here is invented for the game. Objects are the everyday things Gone Home and Resident Evil 7 tell their stories
 * with (a letter left half-written, a calendar, photographs, a newspaper clipping), and several hide a second detail that only turning the
 * object over shows (RE7's examine: the item is turned in the hands to find what is on its back).
 */

export type PlaceId = 'A' | 'B' | 'C' | 'D' | 'E';
export type EvidenceKind = 'portrait' | 'photo' | 'letter' | 'invitation' | 'calendar' | 'clipping' | 'necklace' | 'diary' | 'phone' | 'polaroid' | 'ledger' | 'check' | 'matchbook' | 'revolver' | 'rounds';
/** where an object is left: in a house, the room kind it prefers and whether it stands on a surface or hangs on a wall; out of doors, on the ground (StoryPlaces) */
export interface Spot { rooms: string[]; on: 'surface' | 'wall' | 'ground' }

export interface Evidence {
  id: string;
  place: PlaceId;
  kind: EvidenceKind;
  /** what the prompt and the journal call it */ title: string;
  /** a major piece is needed for the Truth ending (PLAN Act VII); the rest reward careful looking */ major: boolean;
  /** the player keeps it (paper, small things); otherwise it goes back where it was and only the note is kept */ takeable: boolean;
  spot: Spot;
  /** what is written or printed on its face, drawn onto it (src/story/paper.ts) */ face: string[];
  /** what is on the back: found only by turning the object over while examining it */ back?: string[];
  /** the journal line once examined, and the extra line once its back has been seen */ note: string; backNote?: string;
  /** a clipping: the date printed under the masthead (default her story's), and whether it ran with her photograph (default yes) */ dated?: string; portrait?: boolean;
  /** something that works and is not evidence (the revolver, its rounds: GEAR below): in the journal, never counted for the endings */ gear?: true;
}

export const HER = { first: 'Clara', last: 'Whitmore', initials: 'C.W.', him: 'D.', /** his real name, found only in place E */ killer: 'Dale Fenwick', date: 'Friday, October 14', year: 1994, place: "Marlowe's", sister: 'Ellie' } as const;

export const EVIDENCE: readonly Evidence[] = [
  {
    id: 'A.portrait', place: 'A', kind: 'portrait', title: 'Framed photograph', major: true, takeable: false, spot: { rooms: ['bedroom', 'living'], on: 'surface' },
    face: [], note: 'A woman in a floral dress, smiling at whoever held the camera. Her house is full of her.',
  },
  {
    id: 'A.photo', place: 'A', kind: 'photo', title: 'Torn photograph', major: true, takeable: true, spot: { rooms: ['living', 'bedroom'], on: 'surface' },
    face: [], back: ['D. & me', 'Lake Ferris, August'],
    note: 'Her and a man by a lake. His half has been torn away.', backNote: 'On the back: "D. & me, Lake Ferris, August". She never wrote his name.',
  },
  {
    id: 'A.letter', place: 'A', kind: 'letter', title: 'Unfinished letter', major: true, takeable: true, spot: { rooms: ['dining', 'study', 'kitchen', 'living'], on: 'surface' },
    face: ['Dear Ellie,', '', 'I finally said yes. Dinner on Friday,', "he's booked a table at Marlowe's.", "Don't laugh. I know I said I'd never", 'again, but he is different. He listens.', 'He remembers things I only said once.', '', "I'll tell you everything after. If"],
    note: "A letter to her sister, Ellie, stopped mid-sentence. She was meeting him on Friday at Marlowe's.",
  },
  {
    id: 'A.invitation', place: 'A', kind: 'invitation', title: 'Handwritten card', major: false, takeable: true, spot: { rooms: ['living', 'bedroom'], on: 'surface' },
    face: ['Friday.', "Marlowe's, eight o'clock.", 'Wear the dress.', '— D.'], back: ["Don't tell anyone yet.", 'Let it be ours for a while.'],
    note: 'A card from "D.": dinner at Marlowe\'s at eight on Friday. "Wear the dress."', backNote: 'On the back: "Don\'t tell anyone yet." He wanted no one to know.',
  },
  {
    id: 'A.calendar', place: 'A', kind: 'calendar', title: 'Kitchen calendar', major: false, takeable: false, spot: { rooms: ['kitchen', 'dining'], on: 'wall' },
    face: ['October 1994'], note: "October 1994. Friday the 14th is circled: \"Marlowe's 8\". Nothing is written after it.",
  },
  {
    id: 'A.clipping', place: 'A', kind: 'clipping', title: 'Newspaper clipping', major: true, takeable: true, spot: { rooms: ['kitchen', 'dining', 'study'], on: 'surface' },
    face: ['THE ASHGROVE HERALD', 'LOCAL WOMAN MISSING', 'Clara Whitmore, 29, was last seen on the', 'evening of Friday, October 14, leaving her', 'home on foot. Police ask anyone who saw', 'her that night to come forward. Friends', 'say she had plans for dinner but did not', 'name the man she was meeting.'],
    back: ['...RAIN EXPECTED THROUGH THE WEEKEND...', 'Second woman reported missing in', 'Ferris County this year, after the'],
    note: 'Clara Whitmore, 29, missing since Friday, October 14. She left on foot for a dinner with a man no one could name.',
    backNote: 'The other side is cut off mid-story: a second woman missing in the county that year.',
  },
  {
    id: 'A.diary', place: 'A', kind: 'diary', title: 'Diary', major: true, takeable: true, spot: { rooms: ['bedroom', 'study'], on: 'surface' },
    face: ['Oct 9', 'He knew where I work before I told him.', 'I suppose someone mentioned it.', '', 'Oct 12', 'Saw his car on our street again.', 'He says he was just passing.', 'He is sweet about it. I think.'],
    note: 'Her diary. In the days before, he knew things she had not told him, and his car kept passing her street.',
  },
  // ---- B: Marlowe's, the restaurant where she waited (the owner's plan: "A small restaurant or café where the date was supposed to happen. The
  //      player finds evidence that she was waiting for someone."). He booked, never came in, and sent a note to her table.
  {
    id: 'B.ledger', place: 'B', kind: 'ledger', title: 'Reservation book', major: true, takeable: false, spot: { rooms: ['hall'], on: 'surface' },
    face: ['6:30|Hadley|4|', '7:00|Brennan|2|', '7:15|Okafor|3|window', '8:00|"D."|2|table 6, quiet', '!she waited. he never came in.', '!9:50 a man at the door asked for', '!table 6, left her a note. Did not', '!give a name.'],
    note: 'Friday, October 14: a table for two at eight, booked under "D." only. In red pen: she waited, he never came in; at 9:50 a man at the door left her a note.',
  },
  {
    id: 'B.check', place: 'B', kind: 'check', title: 'Guest check', major: true, takeable: true, spot: { rooms: ['dining', 'living'], on: 'surface' },
    face: ['6|1 (2 set)|M.', 'Glass red|3.50', 'Glass red|3.50', 'Bread|—', '=paid cash 9:58|7.00'], back: ['Lady waited from 8.', 'Said he is always late.', 'Read the note & ran out.', 'Left her coat?'],
    note: 'The check from table 6: one guest at a table set for two, two glasses of red wine, paid in cash at 9:58.', backNote: 'On the back, the waiter: she waited from eight, read the note and ran out. Maybe left her coat.',
  },
  {
    id: 'B.matchbook', place: 'B', kind: 'matchbook', title: 'Matchbook', major: true, takeable: true, spot: { rooms: ['dining', 'living'], on: 'surface' },
    face: ["Marlowe's", 'fine dining since 1971', '112 Ashgrove Ave'], back: ["Don't make a scene.", 'Come outside, I am', 'parked at the corner.', '— D.'],
    note: "A matchbook from Marlowe's, left on her table.", backNote: 'Inside the cover, in the hand of the card from "D.": "Don\'t make a scene. Come outside, I am parked at the corner." This was the note.',
  },
  // ---- C: the street corner on her way to Marlowe's. Something went wrong here (the owner's plan: "a broken necklace, a damaged phone, and a photograph").
  {
    id: 'C.necklace', place: 'C', kind: 'necklace', title: 'Broken necklace', major: true, takeable: true, spot: { rooms: [], on: 'ground' },
    face: ['C.W.'], back: ['always', '— D.'],
    note: 'In the gutter at the corner: a thin chain, snapped, with a locket marked "C.W."', backNote: 'Engraved inside: "always, D." It was broken, not unclasped. Pulled.',
  },
  {
    id: 'C.phone', place: 'C', kind: 'phone', title: 'Broken phone', major: true, takeable: true, spot: { rooms: [], on: 'ground' },
    face: [], back: ['IF FOUND PLEASE CALL', '555-0143  ELLIE'],
    note: 'A cellular phone on the sidewalk, its flip snapped off at the hinge. The cracked screen is still lit with what she was dialling when it fell: 9 1.', backNote: 'A label on the back: "If found please call 555-0143, Ellie". Hers.',
  },
  {
    id: 'C.polaroid', place: 'C', kind: 'polaroid', title: 'Instant photograph', major: true, takeable: true, spot: { rooms: [], on: 'ground' },
    face: ['Fri. 8:41'],
    note: 'A Polaroid that lay face down by the kerb: a house at night, porch light on, taken from across the street. Her house. On the strip, in the same hand as the card from "D.": "Fri. 8:41". He was outside, watching her leave.',
  },
  // ---- D: the empty house he rented (the owner's plan: "An abandoned property associated with the serial killer"; "Evidence of the serial
  //      killer"; "The connection between the abandoned properties and the events"). A dead street's house, rented for cash under a name
  //      that was not his. What he kept here shows she was not the first; and a detective who came here alone in 1994 left his notebook.
  {
    id: 'D.notebook', place: 'D', kind: 'diary', title: 'His notebook', major: true, takeable: true, spot: { rooms: ['bedroom', 'study', 'living'], on: 'surface' },
    face: ["M.R. - Ashgrove Fair, Aug '91", 'blue coat. walks home alone.', 'trusts anyone who listens.', '', "J.T. - county library, Nov '92", 'Tues & Thurs. the back way.', '', "C.W. - Marlowe's, Oct '94", 'the dress. she said yes.', 'no one knows about me. good.'],
    note: 'A notebook in the hand of the cards from "D.": initials, places and dates going back years, and how each woman lived. The last is C.W., Marlowe\'s, October \'94: "the dress. she said yes."',
  },
  {
    id: 'D.clipping', place: 'D', kind: 'clipping', title: 'Old clipping', major: true, takeable: true, spot: { rooms: ['kitchen', 'living', 'study'], on: 'surface' }, dated: 'Thursday, March 4, 1993', portrait: false,
    face: ['THE ASHGROVE HERALD', 'NO TRACE OF JENNA TATE', 'Jenna Tate, 24, has not been seen since', 'she left the county library on a', 'Tuesday evening last November.', 'Her family have put up a reward.', 'Police say there is no sign she', 'left the county.'],
    back: ['...PLAN TO PULL DOWN THE EMPTY', 'houses on the east side has been', 'put off again for lack of funds...'],
    note: 'An old clipping kept here: Jenna Tate, 24, missing since leaving the county library one November evening in 1992. "J.T." in the notebook.',
    backNote: "On the back: the county's plan to pull down the empty houses on this side of town, put off again. No one comes here.",
  },
  {
    id: 'D.card', place: 'D', kind: 'invitation', title: 'Unsent card', major: false, takeable: true, spot: { rooms: ['bedroom', 'study', 'kitchen'], on: 'surface' },
    face: ['Saturday.', 'The fair, by the wheel, at nine.', 'Wear the blue coat.', '- D.'], back: ['for M.', "Don't tell anyone yet."],
    note: 'One of his cards, never given: the same hand, the same words, another woman. "Wear the blue coat."', backNote: `On the back: "for M. Don't tell anyone yet." M.R., the first name in the notebook.`,
  },
  {
    id: 'D.detective', place: 'D', kind: 'letter', title: "Detective's notes", major: true, takeable: true, spot: { rooms: ['hall', 'living', 'kitchen'], on: 'surface' },
    face: ['Det. R. Hollis, Ferris Co. S.O.', 'Dec 19, 1994', '', 'Whitmore. Rental on the east side,', 'paid cash from Sept, name given', 'as "D. Fenn". There is no D. Fenn.', '', 'Neighbor says a light in here', 'at night. Power was cut in Nov.', '', 'Going in alone. If anyone', "reads this, she isn't"],
    note: `A page torn from a detective's notebook, December 1994: he traced a cash rental here to a man who called himself "D. Fenn" and does not exist. He saw a light in an empty house and went in alone. The last line stops mid-sentence.`,
  },
  // ---- E: the final room, his own house (FinalRoom.ts): the table laid for two, his real name, his last pages, and what became of him
  {
    id: 'E.placecard', place: 'E', kind: 'invitation', title: 'Place card', major: true, takeable: true, spot: { rooms: ['final'], on: 'surface' },
    face: ['Clara'], back: ['The table I promised you.', '- D.'],
    note: 'A table laid for two in the lit room, waiting, the candle burnt down to nothing. At one place, a folded card in the hand of the cards from "D.": "Clara".',
    backNote: `On the back: "The table I promised you." The dinner at Marlowe's he never came in for, laid here, for the two of them.`,
  },
  {
    id: 'E.notice', place: 'E', kind: 'letter', title: 'Final notice', major: true, takeable: true, spot: { rooms: ['hall', 'kitchen', 'living'], on: 'surface' },
    face: ['FERRIS COUNTY POWER & LIGHT', 'FINAL NOTICE           Nov 2, 1994', '', 'MR. DALE FENWICK', '', 'Your account is unpaid since', 'September. Service to this address', 'will be disconnected on November 30.', '', 'This notice will not be repeated.'],
    note: 'A final notice from the power company to Mr. Dale Fenwick at this house: the power was to be cut on November 30, 1994. "D. Fenn" was Dale Fenwick, and this was his own house.',
  },
  {
    id: 'E.pages', place: 'E', kind: 'diary', title: 'His last pages', major: true, takeable: true, spot: { rooms: ['bedroom', 'study', 'living'], on: 'surface' },
    face: ['Oct 14. she saw the car and ran.', 'she was not supposed to run.', '', 'Nov 3. a saw in the street at night.', 'mine is gone from the shed.', '', 'Dec 2. no power. the light is on.', 'she sits at the table and waits.', '', 'Dec 22. she is at the door.'],
    note: 'The last pages of his notebook. After that Friday he heard a saw in the street at night, and his own was gone. The power was cut and the light stayed on. By December she was waiting at his table, then at his door. Then nothing.',
  },
  {
    id: 'E.clipping', place: 'E', kind: 'clipping', title: 'Newspaper clipping', major: true, takeable: true, spot: { rooms: ['kitchen', 'living', 'study', 'hall'], on: 'surface' }, dated: 'Monday, January 9, 1995', portrait: false,
    face: ['THE ASHGROVE HERALD', 'EAST SIDE MAN STILL MISSING', 'Dale Fenwick, 41, has not been seen', 'since before Christmas. Neighbours', 'say his house had no power for weeks,', 'but a light showed in every window.', 'Police would not say whether he is', 'linked to the Whitmore case.'],
    back: ['...DET. R. HOLLIS, MISSING SINCE', 'December 19, was last seen driving', 'to the east side. The search...'],
    note: 'January 1995: Dale Fenwick, 41, missing since before Christmas. His house had no power, and still every window was lit. Clara Whitmore was never found.',
    backNote: 'On the back: the detective, Hollis, missing since December 19. Neither man came back from this side of town.',
  },
];

/**
 * What can be found that works (docs/EXPANSION/GUN_PLAN.md, G6): the detective's revolver, left beside his page in the empty house (D.detective,
 * placed together, Story.itemsFor), and a box with the last of his rounds, left in one of a few places chosen once per city (StoryHost:
 * Amnesia: The Bunker's randomised placement, so a replay cannot walk straight to it), only on the levels that have a loose round
 * (hunt/difficulty.ts GUN_BY_LEVEL). They go in the journal but never count toward a place's pieces or the Truth ending.
 */
export const GEAR: readonly Evidence[] = [
  {
    id: 'D.revolver', place: 'D', kind: 'revolver', title: 'Revolver (.38)', major: false, takeable: true, gear: true, spot: { rooms: ['hall', 'living', 'kitchen'], on: 'surface' },
    face: [],
    note: "The detective's revolver, a snub-nosed .38, lying by his page. Most of its chambers hold fired cases: he fired again and again at something here, and never came back for it.",
  },
  {
    id: 'D.rounds', place: 'D', kind: 'rounds', title: 'Box of .38 rounds', major: false, takeable: true, gear: true, spot: { rooms: ['bedroom', 'kitchen'], on: 'surface' },
    face: ['.38 SPECIAL', '158 GR. LEAD ROUND NOSE', '50 CENTER FIRE CARTRIDGES'], back: ['Hollis'],
    note: 'A box of .38 Special rounds, nearly empty: the last of them rattle in it. The same calibre as the detective\'s revolver.',
    backNote: 'On the bottom, in pen: "Hollis". The detective\'s own box.',
  },
];
/** Where the box of rounds can be (the plan's short list): Marlowe's back rooms, where he asked about her, or a back room of the house he went into alone. */
export const ROUNDS_SPOTS: ReadonlyArray<{ place: PlaceId; rooms: string[] }> = [{ place: 'B', rooms: ['kitchen', 'hall', 'dining'] }, { place: 'D', rooms: ['bedroom', 'kitchen', 'study'] }];

export const evidenceAt = (place: PlaceId): Evidence[] => EVIDENCE.filter((e) => e.place === place);
export const evidenceById = (id: string): Evidence | undefined => EVIDENCE.find((e) => e.id === id) ?? GEAR.find((e) => e.id === id);
