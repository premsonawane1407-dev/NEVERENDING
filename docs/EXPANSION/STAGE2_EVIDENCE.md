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

## Next (stage 2b)
The first encounter in her house (footsteps, a door, her standing at the end of the hall, gone when approached), the meeting place (B) and
the intersection (C), more director events, and the 8 to 12 minutes with no hunt.
