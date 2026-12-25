# Stage 2a: her house, the evidence, examining things, the journal (2026-12-25)

From the owner's plan (ChatGPT documents, Acts III and IV): "The player discovers a house with evidence of someone having lived there. Inside,
they find: a woman's photograph, a damaged handbag, a half-written letter, a broken necklace, an old calendar, a photograph of a couple, a date
invitation, a newspaper clipping about a missing woman." Location A, "her house": "personal belongings, photographs, letters, and a diary".
"Create actual interactable evidence objects. Evidence collection should update a persistent story progression system." "Inventory: keep it
minimal: photographs, letters, keys, small evidence objects, audio recordings, personal belongings."

## What is built
* **Her house** (`src/story/Story.ts`): a walk-in house 50 to 120 m from the start, front door unlocked, in a lived-in street, chosen from the
  city's lots by their stable key, so it is the same house on every visit to the same city ("story locations must have stable identities").
  No marker: it is found by exploring. Furnished as lived in until recently (little neglect, nothing knocked over).
* **Eight pieces of evidence** (`src/story/evidence.ts`): framed portrait, torn couple photograph, unfinished letter to her sister, his
  handwritten card, kitchen calendar with the date ringed, newspaper clipping, broken necklace, diary. Four hide a second detail on the back.
  The handbag from the plan is left out for now: no free model of the needed realism (Poly Haven has none); a procedural one would not match
  the street. Names, dates and places are invented.
* **Real-looking objects** (`src/story/paper.ts`, `EvidenceProps.ts`): photographed paper (ambientCG Paper003 and Paper006, CC0) under
  handwriting and print in real typefaces (Caveat, Great Vibes, Old Standard TT, Special Elite; OFL / Apache, from Fontsource), at real sizes
  (US Letter, 4 x 6 in card and print, a single newspaper column). The photographs are rendered from the game's own characters (her calm
  model, the man in the suit) in a portrait-studio and a lakeside set-up and aged like 1990s prints (`tools/story/bake-photos.mjs`).
* **Examining** (`src/gameplay/Examine.ts`): the use key lifts the object into the view; mouse turns it, W and S bring it closer; turning
  it over shows its back; the use key keeps paper and small things, R puts it back exactly where it was. The world keeps running and the
  torch lights it. The player stands still while holding something; she can still come.
* **Journal** (`J`, `src/ui/StoryUI.ts`): the notes made, in the order found, with what the backs revealed.
* **Progress** (`src/story/StoryState.ts`): found, backs seen and kept things are saved per city in the browser; kept things do not return
  to the house. The first major find cues the story piano (music, stage 5).

## References
* Resident Evil 7: examining moved out of the menu into the player's view; items turned to find hidden detail (PC Gamer, "Resident Evil 7
  teasers portray perusal and puzzle solving": https://www.pcgamer.com/resident-evil-7-teasers-portray-perusal-and-puzzle-solving).
* Gone Home's "Put Back": letting go returns the object to where it was ("it just puts it back nicely instead of throwing it"), Steve Gaynor
  in PC Gamer: https://pcgamer.com/anybody-who-wants-to-copy-put-back-into-their-gamei-invite-you-to-do-so-says-gone-home-creator-on-keeping-a-tidy-house
* Gone Home's storytelling through everyday objects (notes, letters, an answering machine) in a house "dense with artifacts people leave
  behind in their daily lives" (Game Developer: https://www.gamedeveloper.com/design/how-i-gone-home-i-s-design-constraints-lead-to-a-powerful-story).
* RE7's Baker house: family photos and everyday things telling of a normal life gone wrong (`RE_REFERENCES.md`).
* Print ageing: Wilhelm & Brower, "The Permanence and Care of Color Photographs" (1993): chromogenic prints fade unevenly, cyan dye first,
  shifting toward yellow-red.

## Stage 2c: the street corner (place C, 2026-12-25)
From the owner's plan: "Location C: The street intersection. A broken necklace, a damaged phone, and a photograph. This location provides
evidence that something went wrong."
* **Where** (`src/story/Corner.ts`): the nearest crossroads to her house, 35 m or more from it (she left on foot for Marlowe's: the first
  corner on her way), from the city's own street network, so the same corner on every visit to the same city. On the street leading off it
  toward her house, 13 to 16 m from the crossing: the necklace in the gutter against the kerb, the phone on the sidewalk, the instant
  photograph face down by the kerb. They are put down when the player comes within 70 m and taken up past 95 m. No tape and no markers:
  nobody has found them yet.
* **The necklace** moved here from her house (it was "broken, not unclasped": it belongs where she was grabbed). Her house now holds seven pieces.
* **Her phone** (`EvidenceProps.ts`): a flip phone of 1989 to 1995 (about 6 x 15 x 2.3 cm, a flip over the keypad, a stub antenna, a battery
  pack on the back), unbranded; the flip snapped off and lying beside it, the display cracked and still lit in the period's yellow-green
  backlight, showing what she was dialling: "9 1". The glow is the one light at the corner that is not a street lamp: it is how the corner is
  noticed at night. On the back, a label-maker strip: "If found please call 555-0143, Ellie" (555-01xx numbers are reserved for fiction).
  The US had about 24 million cellular subscribers by the end of 1994 (CTIA wireless industry survey), so a phone of her own is plausible.
* **The instant photograph** (`paper.ts` polaroid, `tools/story/bake-porch.mjs`): integral film of the period at its real size (88 x 107 mm, a
  79 mm square picture, the wide bottom strip people wrote on); the picture is her house at night from across the street, porch light on, her
  small at the door, rendered from the game's own street and her model, then given the look of instant film shot at night without flash
  (soft, low contrast, cyan shadows and warm lights, heavy grain). On the strip, in the same hand as his card: "Fri. 8:41". He dropped it.
* Also fixed: the pieces in her house now take the turn the furnishing chose for them (it was being dropped).
* A hook for the locomotion work: `Gameplay.onDoorUse(id, x, y, z, opening)` when the player uses a door, with its handle's position.
* Checked: unit tests (`tests/unit/Corner.test.ts`: four cities; the gutter is asphalt, the sidewalk concrete, all within 20 m of the
  crossing, the same every time) and in a browser (`node tools/story/corner-shots.mjs`, night: all three put down, each offered from beside
  it, each examined and kept, the phone turned over to its label; pictures in the project folder `neverending/screens/expansion/stage2c/`).

## Stage 2d: Marlowe's, the meeting place (place B, 2026-12-25)
From the owner's plan: "Location B: The meeting place. A small restaurant or café where the date was supposed to happen. The player finds
evidence that she was waiting for someone."
* **Where** (`src/story/Marlowes.ts`): the city is all houses, so Marlowe's is what small American towns have, a restaurant in a converted
  house: a walk-in house with its front door open, 70 to 230 m from her house and past the corner on her way there (her house, the corner,
  Marlowe's), a colonial where there is one. A hand-painted sign (dark green board, cream script, a gilt rule, as such signs were done) hangs
  from a post on the front lawn, its arm toward the street and its faces up and down it, so it is read from the sidewalk.
* **Inside** (`furnish(..., 'restaurant')`): the front rooms are a dining room of tables for two, 80 cm rounds (the usual two-top is a 24 or
  30 inch round: KaTom, "Restaurant dining table sizes", https://www.katom.com/learning-center/restaurant-dining-table-sizes.html) with a chair
  each side and a candle on each, in rows with a waiter's way between the chairs; the hall is the host stand (a console with the book and the
  wine); the kitchen and back rooms are as they were. New Poly Haven models (CC0): `round_wooden_table_02`, `wooden_candlestick`, `wine_bottles_01`.
* **Her things** (`evidence.ts`, `paper.ts`): the reservation book on the host stand (a bound ledger: Friday, October 14, "8:00, 'D.', 2,
  table 6, quiet"; in red pen the host's note that she waited, he never came in, and at 9:50 a man at the door left her a note); on her
  table, the guest check from a green waiter's pad (one guest at a table set for two, two glasses of red, paid in cash at 9:58; the waiter's
  scribble on the back) and a Marlowe's matchbook. Inside its cover, in the hand of his card: "Don't make a scene. Come outside, I am parked
  at the corner. - D." That is the note, and it leads to the corner (place C).
* Checked: unit tests (`tests/unit/Marlowes.test.ts`: four cities, past the corner, the sign on grass, the same every time; the restaurant
  layout in all three kinds of house: tables for two, two chairs and a candle each, her things on a table and the book on the stand, no sofa
  or television in the dining room) and in a browser (`node tools/story/marlowes-shots.mjs`: the sign up, the three pieces placed and offered,
  each examined, the check and matchbook turned over; pictures in `neverending/screens/expansion/stage2d/`).

## Next
More director events (the plan's Act II "something is wrong": subtle disturbances), then stage 3 (her perception).
