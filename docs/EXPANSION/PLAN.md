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
4. Survival (4a hiding, 4b door slams, 4c throwing, 4d blocking doors, 4e window escapes built 2026-12-26, `STAGE4_SURVIVAL.md`): hiding places with their own rules, throwing, slamming and barricading doors, pushing furniture, short stuns, window escapes.
5. Sound: music (done first, 2026-12-25: `RE_REFERENCES.md`, "Music in the game"); the owner's audio brief of 2026-12-26 in three parts (`STAGE5_SOUND.md`): 5a your body (recorded footsteps by ground and gait, clothes, jumps, breath, heart, room reverb; built 2026-12-26), 5b the town and the houses (built 2026-12-26), 5c her sounds, stingers, hiding and the chase (built 2026-12-26).
6. Look and weather: rain that builds, wet reflections, window light, framing.
7. Story and the three endings.
8. Polish and frame rate.

Approved 2026-12-26, being built in stages G1 to G6: one revolver late in the story, a stun and never a kill (`GUN_PLAN.md`).

## Decisions
* The Huntress stays as the antagonist (her floral dress already reads as dressed for a date); her name is found, not told.
* No Rapier, Yuka or Howler: the game's own collision, path search and Web Audio are working; the directive itself asks to keep working dependencies.
* No animation clips: the game's movement is procedural; Mixamo files cannot be published in this public repository.
* The lit house stops being the end; it becomes the final story place.
* Assets: only CC0 / CC BY (public repository and web site). Not usable here: Fab Standard, Sonniss GDC bundles, Pixabay sounds (all forbid redistributing the files).
