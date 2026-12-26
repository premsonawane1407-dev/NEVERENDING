# The big change: from a chase to a survival-horror story (2026-12-25)

Owner's brief: three ChatGPT documents (a design, an asset list and a "master directive", 110 pages) asking to turn the game from
"she chases you to the lit house" into an exploration-led psychological survival horror: arrive on a quiet street at night, explore freely
for 8 to 12 minutes, uneasy events, the story of a woman murdered with a chainsaw on her date night found through evidence in five places,
a first meeting with no chase, then a hunt in which she perceives the player only by sight and sound, survival by hiding, doors,
distractions and escape routes, and three endings (Escape, Truth, Lost). The full plan for the owner is the Claude Doc
"THE NEVERENDING: the big change, plan".

Owner's standing rule: every animation, mechanic and change is backed by references from games, documentaries and online sources.
Owner's direction (later the same day): interiors, cutscenes, examining objects and music are designed to the standard of the Resident Evil
games; the principles taken and the rules that follow from them are in `RE_REFERENCES.md`. New assets must match the realism of the existing game.

## Stages (one branch and pull request each, tested in the browser)
1. **Doors, houses you can walk into, using things** (this document's companion: `STAGE1_HOUSES.md`).
2. Exploration and evidence (2a built 2026-12-25: her house, eight pieces of evidence, examining, the journal; `STAGE2_EVIDENCE.md`. 2b built 2026-12-25: no hunt for the first 8 to 12 minutes, the first meeting in her house with no chase; `STAGE2_ENCOUNTER.md`. 2c and 2d built 2026-12-25: the street corner (C) and Marlowe's (B); `STAGE2_EVIDENCE.md`. 2e: the quiet's subtle events and the telephone; `STAGE2_ENCOUNTER.md`): the five story places, evidence objects, a small journal, more director events.
3. Her perception (built 2026-12-25, `STAGE3_PERCEPTION.md`): the 12 states (dormant, wandering, patrol, suspicious, investigating, searching, stalking, pursuing, lost target, recovering, attacking, cooldown), sight with light / distance / crouch / movement, hearing from `src/gameplay/SoundEvents.ts`, fading memory, doors, searching the wrong room.
4. Survival (4a hiding, 4b door slams, 4c throwing, 4d blocking doors, 4e window escapes, 4f fence gaps built 2026-12-26, `STAGE4_SURVIVAL.md`): hiding places with their own rules, throwing, slamming and barricading doors, pushing furniture, short stuns, window escapes.
5. Sound: music (done first, 2026-12-25: `RE_REFERENCES.md`, "Music in the game"); the owner's audio brief of 2026-12-26 in three parts (`STAGE5_SOUND.md`): 5a your body (recorded footsteps by ground and gait, clothes, jumps, breath, heart, room reverb; built 2026-12-26), 5b the town and the houses (built 2026-12-26), 5c her sounds, stingers, hiding and the chase (built 2026-12-26).
6. Look and weather: rain that builds, wet reflections, window light, framing (6a the rain that builds and 6b rain on the windows and the wet ground, built 2026-12-26, `STAGE6_LOOK.md`).
7. Story and the three endings (7a place D, the empty house he rented, and the start of the final pursuit, built 2026-12-26, `STAGE7_STORY.md`; 7b place E, his house, and the memory sequence, built 2026-12-26; 7c the three endings, built 2026-12-26).
8. Polish and frame rate (the draw calls counted, 2026-12-26, `STAGE8_POLISH.md`; the first cut done: trees, props and houses drawn once per kind across the town, the street 761 to 444 draw calls, the same picture; the rest waits on timings from the owner's two machines).

Approved 2026-12-26, being built in stages G1 to G6: one revolver late in the story, a stun and never a kill (`GUN_PLAN.md`; G1 the gun in the hands, G2 the shot, G3 her side, G4 checking and reloading, G5 its sounds and G6 its place in the story, beside the detective's page in place D, all built 2026-12-26).

## Her three faces (owner, 2026-12-26: "Add them to the plan")
The game has four Huntress models: the armed hunter (her body with the separate chainsaw), the older all-in-one chainsaw model, a calm one
(no saw, standing, dressed for her date) and a weeping one (her face in her hands). Until now play used only the armed one. Each is now
given a place in the story, the way horror games let an antagonist's look say what state she is in and what the player is facing:
Resident Evil Village (Lady Dimitrescu first met as a composed hostess, then the hunter), Resident Evil 7 (Mia, first seen as the woman
Ethan came for), Silent Hill 2 (Maria, the same woman in another state), P.T. (Lisa), Fatal Frame (ghosts seen as they were in life and
as they died), The Evil Within, Left 4 Dead (the Witch: a weeping woman the players must not go near, startled by closeness and light,
told by her crying before she is seen; designed so the player chooses to stay away), Amnesia: The Dark Descent (what is seen changes with
what the player knows).
* **Calm: the first meeting (stage 2b) and the Truth ending (stage 7).** In her house she stands in the doorway as she was that evening,
  ready for her date, with no saw: the woman the evidence has been describing. The player does not yet know that the hunter is her; the
  first hunt shows the saw. In the Truth ending's memory sequence she is seen as she was before she went out. (Built now, `StoryHost`.)
* **Weeping: a lure between hunts (stage 4/5, a street appearance) and the Escape ending (stage 7).** Once the player has met her, between
  hunts, she may be found standing on the sidewalk under a lamp, her face in her hands, weeping. She does not come at the player. Go close
  (within about 7 m), shine the torch on her, or be loud near her, and she stops; then the hunt starts right there, with the saw, from a
  few metres away. Leave her alone and after a while she is gone (only ever out of sight). The Escape ending's last shot: the street seen
  from the lit house, and her weeping under the lamp where the player left her: the player lived, the mystery stays. (The lure is built
  now: `src/hunt/scares/Weeping.ts`, a street appearance the scare director paces like the others, after the first meeting with her;
  her weeping sound is the sound work's: `app.hunt.scares.scares.weeping.onChange('weep' | 'hush' | 'startle' | 'gone')`. Checked:
  `tests/unit/Weeping.test.ts`, and in a browser `node tools/hunt/weeping-check.mjs`: placed 26 to 31 m down the street out of sight,
  still weeping watched from 14 m with the torch off, silent 0.8 s after the player came within 3 m, then the hunt started on her spot with
  the saw.)
* **The all-in-one chainsaw model** stays only for `?saw=old`; the armed hunter replaces it everywhere.

## Decisions
* The Huntress stays as the antagonist (her floral dress already reads as dressed for a date); her name is found, not told.
* No Rapier, Yuka or Howler: the game's own collision, path search and Web Audio are working; the directive itself asks to keep working dependencies.
* No animation clips: the game's movement is procedural; Mixamo files cannot be published in this public repository.
* The lit house stops being the end; it becomes the final story place.
* Assets: only CC0 / CC BY (public repository and web site). Not usable here: Fab Standard, Sonniss GDC bundles, Pixabay sounds (all forbid redistributing the files).
