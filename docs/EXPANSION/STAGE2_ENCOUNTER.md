# Stage 2b: the quiet at the start, and the first meeting in her house (2026-12-25)

From the owner's plan (ChatGPT documents, Act III, "first encounter"): "The player hears footsteps upstairs. A door opens. The antagonist
appears briefly at the end of a hallway. She does not immediately attack. She stands still, facing the player. The player has time to observe
her. When the player approaches, she disappears from sight." And from the opening of the plan: "explore freely for 8 to 12 minutes" before
the hunt, "no chase" at the first meeting.

## What is built
* **The quiet** (`src/story/Exploration.ts`): she does not hunt for the first 8 to 12 minutes of a run (picked once per run), while the
  first meeting runs, and for 90 s after it. If the player never finds her house the hunt still begins when the quiet is over; the meeting is
  not forced. Counted only while walking around. Once over it stays over for the run (Continue does not give it again). `?explore=0` skips
  it, `?explore=40` makes it 40 s; `?hunt=now` skips it.
* **The first meeting** (`src/story/FirstEncounter.ts`), once per run, inside her house after the player has found three of her things and
  been inside 25 s:
  1. Footsteps cross a room behind a shut door and stop on the other side of it (`src/story/EncounterSound.ts`: heel thud and sole on
     boards, sometimes a board creaking, muffled as through a door, each step placed where it falls). The music goes quiet.
  2. She is put behind that door, where the player cannot see her (checked with the same five-point test as the street sightings).
  3. When the player looks at the door (or after 7 s) it eases open by itself over about 3 s with a long, slow hinge creak (`Door.drift`,
     `DoorAudio` 'drift').
  4. She stands there facing the player, the saw hanging from her hand, the engine off. She does not move; her head follows the player.
     Either square in the doorway's frame (the player looks through the opening at her), or, from down a hall, she steps out of the room into
     the hall, turns to the player and stands.
  5. When the player comes within 3.6 m, or has looked at her for 12 s, or looks away after seeing her, she steps aside out of the doorway's
     frame (back through the door first if she had come out). She is taken away only once the wall hides her, or while the player is not
     looking. When the player gets there the room is empty, and a moment later the door drifts shut.
  The door chosen is one the player can see from where they stand, 3.4 to 10.5 m off, straight through its opening (or down the hall), with
  room for her clear of furniture and of the door's swing. If the player opens the door during the footsteps it is spoiled (she was never
  there) and can come again later. Never while she is hunting or a street scare is showing her.
* **Her face at the meeting (2026-12-26):** she is met as she was that evening, dressed for her date, with no saw: the calm model
  (`huntress_calm`). The saw is first seen when the hunt begins. Why and the references: `PLAN.md`, "Her three faces".
* **Not built from the plan yet:** "upstairs". The walk-in houses have one floor; the footsteps come from a room on the same floor. Stairs
  and an upper floor are a larger change to the houses (stage 1) and are noted for later.
* `?meet=now`: the meeting as soon as the player is inside her house, for trying it.

## Why it is done this way (references)
* Halloween (1978): the Shape is seen standing still in the open, watching, and is simply gone when someone goes to where he stood; the
  camera never shows him go. A figure that only watches is more frightening than one that acts (A.V. Club, "Halloween gets its best scares
  from the creepiness of being followed": https://www.avclub.com/halloween-gets-its-best-scares-from-the-creepiness-of-b-1798273585;
  Filmsite review: https://www.filmsite.org/hall2.html). Hence: she stands still, does not attack, and is gone when approached or looked away
  from.
* Resident Evil 7 (2017): the first-person view limits what can be seen; people vanish or move out of view and the house changes between
  visits (Kotaku, "Why the Resident Evil 7 demo is so scary": https://kotaku.com/why-the-resident-evil-7-demo-is-so-scary-1782754319).
  Doors are slow, heavy moments of not knowing what is behind them (Dread Central, "Pathways to Ruin: the masterful design of Resident
  Evil's doors": https://www.dreadcentral.com/editorials/481530/pathways-to-ruin-the-masterful-design-of-resident-evils-doors/;
  Kotaku, "Resident Evil 7 definitely got the doors right": https://kotaku.com/resident-evil-7-definitely-got-the-doors-right-1791798862).
  Hence: the door opens slowly by itself, and the music falls silent so the footsteps and the hinge are heard.
* Sound: footsteps and the hinge creak are built as in Andy Farnell, "Designing Sound" (MIT Press 2010), the footsteps and creaking-door
  chapters: a heel impact ringing the boards and joists (about 60 to 200 Hz), the sole rolling off, stick-slip pulses for the hinge (slower
  travel, slips further apart). A hollow-core interior door cuts some 20 to 25 dB, most above 1 kHz, so the steps are low-passed near 900 Hz.
  A slow, deliberate walk is about 80 steps a minute (0.74 s a step).
* The owner's rules for her sightings (`src/characters/encounter/SiteEncounter.ts`): never placed in view; removed only when the world hides
  her (or nobody is looking); no fading, no teleporting in view; she walks at a person's speed.

## How it was checked
* Unit tests (`tests/unit/FirstEncounter.test.ts`, 13): the places in a colonial house, both ways round and turned; the whole meeting through
  the study door from the kitchen; looking away and back; coming out into the hall; spoiling it by opening the door; waiting for the evidence,
  the time inside and the hunt; once only; the quiet's timing; a door drifting open and shut; the music hush; the story events.
* In a browser (`node tools/story/meet-check.mjs`, software rendering, night): 15 checks pass in her house (a ranch, the bathroom door
  seen from the hall): footsteps, put there unseen, door opening, seen standing, steps aside when approached, gone behind the wall, door
  drifts shut, the hunt dormant throughout, music hushed, largest step 2.2 cm a frame, recorded as happened. Pictures in the project folder
  `neverending/screens/expansion/stage2b/`.

## Stage 2e: something is wrong (the quiet's events, 2026-12-25)
From the owner's plan, Act II: "Start introducing subtle disturbances. Do not use constant jumpscares." with examples, and "Not every event
should happen in every playthrough. Sometimes nothing happens for several minutes. That silence is important."
* During the quiet (before she has hunted), the street scares' director now runs with only the subtle kinds and its own pacing
  (`ScareDirector` QUIET_KINDS, QUIET_PACING): a street lamp dying behind the player ("a streetlight turns off behind the player"), a distant
  door shutting ("a distant door slowly closes"), a sound close behind ("a metal object falls somewhere behind"), the fog bank, a figure at
  an upstairs window ("a female silhouette briefly appears at an upstairs window"), the distant figure that is gone when looked at ("a
  distant figure disappears when the player turns toward it"), and, new, **a telephone ringing inside a house**. Not her close in the street
  (wall peek, tree, doorway): the first time she is seen close is the first meeting. First one after 45 s, then 60 to 120 s apart, a
  150 s silence after every two, each kind at most once in 200 s, each run's selection at random: a handful in a quiet of 8 to 12 minutes.
* **The telephone** (`src/hunt/scares/PhoneEvent.ts`): a period electromechanical ringer, a clapper driven by the 20 Hz ringing current
  striking two bells (about 1.06 and 1.48 kHz) in turn, 20 strikes a second, in the North American cadence of 2 s ringing and 4 s silence
  (Bell System practice; the ringer of the Western Electric 500 desk set), heard through the walls of a house 14 to 40 m off (low-passed near
  2 kHz), 4 to 7 rings, then stopping as when the caller gives up. Also between her hunts, as one of the street events.
* Not built: "a curtain moves when there is no wind" (the windows' curtains are painted into the window cards, stage 1) and "a faint female
  humming from a house" (needs a recorded voice under a free licence; the sources this project can reach have none that fits).
* Checked: unit tests (`tests/unit/ScareDirector.test.ts`: in 12 minutes of quiet a handful of events, only subtle kinds, the first after the
  breather, the gaps kept, a long silence; nothing before she is met when there is no quiet) and in a browser (`node tools/story/quiet-check.mjs`:
  four minutes of game time with quick pacing, she never hunted, the events came, the telephone rang in houses 23 to 39 m off, no close appearance).
