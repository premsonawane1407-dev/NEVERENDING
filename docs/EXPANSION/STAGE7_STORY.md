# Stage 7: the rest of the story and the three endings (2026-12-26)

From the owner's plan (ChatGPT documents, Acts IV, VI and VII): five story places (her home, the date location, a street intersection, "an
abandoned property associated with the serial killer", "the final location containing evidence of her death"); the major hunt begins
"after the player has discovered enough information"; the finale reveals the story "through environmental storytelling and a cinematic
memory sequence", with three endings (Escape, Truth, Lost) "based on evidence and gameplay decisions".

Built in parts: 7a place D; the final pursuit's start; 7b place E; 7c the three endings (all built) and the memory sequence; 7c the three endings (with her faces: calm in the Truth
ending's memory, weeping in the Escape ending's last shot; `PLAN.md`, "Her three faces").

## 7a: place D, the empty house he rented (built)
* **Where** (`src/story/Hideout.ts`): a walk-in house in one of the city's neglected streets, 60 to 450 m from the corner where she was
  taken (he drove her from there) and at least 90 m from her house; where no neglected street is that near, the nearest walk-in house 60 to
  260 m off. Chosen from the city's own lots by their stable keys, so it is the same house on every visit. Furnished as left to rot
  (neglect 0.85 at least: dust, things knocked over), and its front door stands ajar until the player shuts it: a house left open in a
  dead street is what the eye goes to at night. No marker.
* **What is in it** (`src/story/evidence.ts`, place D), all paper, examined and kept like the rest:
  * **His notebook** (major): initials, places and dates going back years, and how each woman lived; the last is C.W., Marlowe's,
    October '94. She was not the first.
  * **An old clipping** (major): a follow-up story from 1993 about another missing woman, Jenna Tate ("J.T." in the notebook), with no
    photograph; on its back, the county's plan to pull down the empty houses on this side of town, put off again.
  * **An unsent card** (not major): the same hand and words as his card to her, for another woman ("Wear the blue coat"; "for M.").
  * **The detective's notes** (major): a page torn from Det. R. Hollis's notebook, December 1994: he traced a cash rental here to a man
    who called himself "D. Fenn", saw a light in the empty house and went in alone; the last line stops mid-sentence. This is where the
    revolver of `GUN_PLAN.md` is found (G6 puts it beside this page: `app.story.story.hideout`, and the page's object in
    `app.story.story.objects().get('D.detective')`).
* **References:** Condemned: Criminal Origins and Se7en (a killer's rented room full of what he kept of his victims, found by the one who
  follows him), Resident Evil 7 (the Baker house's notes from those who came before: the cameraman's tape, the deputy), Outlast (the
  reporter finds the notes of the people who went in before him), The Vanishing of Ethan Carter and Gone Home (the story told by
  everyday paper left where it was used), and true-crime accounts of rental properties taken under false names for cash, which is how such
  men kept their places off any record.
* **Checked:** a unit test (`tests/unit/Story.test.ts`: the four pieces, three majors, the clipping without her photograph, the page that
  stops mid-line) and in a browser (`node tools/story/hideout-shots.mjs`: the house chosen in a neglected street, its front door ajar,
  all four pieces left there and offered, each examined and in the journal, the backs of the clipping and the card read).

## The final pursuit begins (built)
* **When** (`src/story/FinalPursuit.ts`): the moment the player, with at least 7 of the major pieces from her house, Marlowe's and the corner
  found, also has a major piece of place D (his notebook, the old clipping or the detective's notes): when they understand who he was and that
  she was not the first (the owner's Act VI: "The player has discovered enough information for the major hunt to begin"). Whichever comes
  last sets it off. It stays begun for the city (StoryState event `final.pursuit`).
* **What changes:** she is called back 6 to 12 s later if she is away, and from then on she is back between hunts in half the time
  (`Hunt.final`). Place E and the endings (7b, 7c) follow from it.
* **The signal for other code:** `app.story.finalPursuit` (true once begun) and `app.story.onFinalPursuit` (a list of callbacks, each told
  once when it begins, or on load if it already had). The gun plan's revolver waits for it (GUN_PLAN.md: found "once the final pursuit has
  begun").
* **References:** Resident Evil 2 (2019; Mr. X arrives once the player has made enough progress, and hunts the rest of the way), Alien:
  Isolation (the pressure of the last act), Outlast (the last stretch is one long pursuit).
* **Checked:** unit tests (`tests/unit/FinalPursuit.test.ts`) and in a browser (`node tools/story/final-check.mjs`: seven majors, not yet; a
  major of place D, begun, its listeners told once, the hunt marked final and she due in 7.6 s).

## 7b: place E, his house, and the memory there (built)
* **Where** (`src/story/FinalRoom.ts`): a walk-in house in a lived-in street 110 to 320 m from the empty house he rented, chosen from the
  city's own lots by their stable keys. It is the house with every light on: the lit house the player has made for since the first night
  (the owner's opening, "a distant house with one illuminated window"; the detective's notes, "a light in here at night. Power was cut in
  Nov."). The finale connects the opening mystery to the killer this way, as the owner's plan asks.
* **Before the final pursuit** its doors are locked and its windows will not open: it is a house like any other.
* **Once it begins** the hunt's lit house is his (`HuntController.finalGoal`), on every run. Its front door stands open, and reaching its
  front walk no longer ends the night: the player has to go in. The room at its heart (the dining room, else the living room) holds only a
  table for two with its candle and a console (`furnish` use 'final'). A warm light hangs over the table with no lamp and no flame.
* **What is there** (evidence.ts, all four major): a place card on the table ("Clara"; on its back, "The table I promised you"); the power
  company's final notice to Mr. Dale Fenwick at this house (the name "D. Fenn" hid); his last pages (she ran when she saw the car; a saw in
  the street at night and his own gone from the shed; no power and the light still on; she at his table, then at his door); a January 1995
  clipping (Fenwick missing since before Christmas, the detective Hollis too). What happened to the killer is left to the player: the
  pages and the saw she carries say enough. No gore, as the plan asks.
* **The memory** (`src/story/Memory.ts`): once the last of the four is put down, the room is seen as it was that night, in short shots cut
  hard to black. First the table with its candle lit and her beside it in her dress, waiting (her calm face, PLAN "Her three faces"). Then
  her face, turning to whoever has come in. Then the dark doorway, seen from where she stood, the light guttering. Then the candle goes out.
  It lasts about ten seconds. The hunt is held and the keys are off.
  The look: colour drained toward sepia, softened, grain and a vignette.
* **The end:** with every major piece found, the night ends ('THE NIGHT ENDS'). Otherwise it ends as the lit house always did. Stage 7c
  gives each ending its own last shot and adds the Lost ending.
* **Hooks:** `app.story.remembering` (true while it plays) and `app.story.onMemoryBeat` (told 'in', 'room', 'cut', 'look', 'door', 'out' as
  the candle goes out, and 'back') for its sound.
* **References:**
  * What Remains of Edith Finch and The Vanishing of Ethan Carter: a past moment staged in the room the player stands in.
  * Silent Hill 2 and Resident Evil 7: flashbacks drained of colour, soft and grainy, cut hard to black.
  * Layers of Fear: the memory breaks off on a cut, not a fade.
  * Film flashbacks: shots of one to three seconds, each showing one thing.
* **Checked:**
  * Unit tests: `tests/unit/Memory.test.ts`, and the Story tests for place E (the place card lands on the table for two in all three house
    kinds).
  * In a browser (`node tools/story/final-room-shots.mjs`): his house is 190 m from place D and locked before the final pursuit. Once it
    begins, the lit house is his, its door is open, and arriving does not end the night. The four pieces are on the table. The memory plays
    and gives the view back. THE NIGHT ENDS. Pictures are in the project folder: neverending/screens/expansion/final-room.

## 7c: the three endings (built)
* **Escape:** the player reaches the lit house before knowing the truth, or reaches his house without every major piece.
  * The last shot (`src/hunt/EndingShot.ts`) holds for about six seconds on the porch of the lit house, looking back at the street.
  * She stands on the far sidewalk with her face in her hands, weeping where the player left her, and her weeping is heard.
  * Then the card: YOU GOT INSIDE. The player lived; the mystery stays.
* **Truth:** every major piece of all five places is found and the memory has played.
  * The shot holds on the empty street from his porch. The light that would not go off goes off.
  * The screen slowly whitens, like a morning coming up.
  * Then the card: THE NIGHT ENDS.
* **Lost:** she catches the player during the final pursuit.
  * The card is THE SAME NIGHT AGAIN.
  * Begin again puts them back where this night started, not at the last checkpoint. Everything found stays found, and the final pursuit
    goes on.
  * Before the final pursuit, being caught is still SHE FOUND YOU and a retry from the checkpoint.
* **How:** the shots use PlayMode's intro layer, as the memory does. HuntHost keeps the run going under a story memory or an ending shot,
  instead of resetting it as it does for the menu.
* **References:**
  * Silent Hill 2: each ending ends on one held image, then the card.
  * Resident Evil 7 and Village: a slow fade to white.
  * Outlast: the last shot looks back at what was escaped.
  * Amnesia: The Dark Descent: the ending is set by what the player found and did.
* **Checked:**
  * `tests/unit/EndingShot.test.ts`.
  * In a browser, `node tools/story/endings-check.mjs`: the Escape shot holds before its card, and the Lost card and its restart from the
    night's start work.
  * `node tools/story/final-room-shots.mjs` checks the Truth shot and THE NIGHT ENDS.
  * Pictures are in the project folder: neverending/screens/expansion/endings and final-room.
