# Stage 3: her perception (2026-12-25)

From the owner's directive, part 4 "Antagonist AI": twelve states; vision with field of view, distance, line of sight, light, crouching,
movement and thresholds by distance; hearing from a sound event system with attenuation and occlusion; a memory that fades; she acts only on
what she saw, heard or remembers, never on the player's real position; she can investigate the wrong room, search without finding, walk past
a hiding place, hear a sound and turn to it, lose sight, search the last known place and go back to patrolling; no teleporting, no instant
turning, no walking through walls or locked doors.

## What was built
* `src/hunt/Perception.ts` (pure): `sightRate` (how fast she becomes aware of someone she has a line of sight to), `hearingError` (how badly
  she places a sound), `Memory` (last known place and how she knows it, last sighting, last sound, suspicion, confidence that halves every
  14 s, the places she has looked, forgotten after 75 s, the current target), and the twelve-word `Mind`.
* `src/hunt/Hunt.ts`: four new body states (`wander`, `patrol`, `suspicious`, `investigate`) beside the old ones, and `hunt.mind`, which names
  what she is doing in the directive's words: dormant, wandering, patrol, suspicious, investigating, searching, stalking (watching, starting
  the saw, following), pursuing (the charge), lostTarget (the first place she runs to after losing them), recovering (after a swing),
  attacking, cooldown (walking off before she is gone).
* Once met (after the first meeting in her house), she comes back **not knowing where the player is**: the director gives her only the area
  (5 to 14 m off them, in a random direction), and she wanders it, looking round at hiding places. She sees, hears or does not.
* **Sight** builds an awareness level instead of a yes or no. Zones of the field: focal to 30 degrees, mid to 60, far to 100, where only
  movement is seen. Near is fast, far slow; crouched, still or in the dark is slower; running, or a torch pointed at her in the dark, faster;
  within 1.4 m (2.2 m moving) she knows at once. At 0.3 she is suspicious (she stops, turns to it at 75 degrees a second and looks), at 1 it
  is a sighting: she watches and starts the saw, and from then on it is the hunt as before. Typical times: someone walking in the open
  10 m ahead of her, under a second; someone standing still 8 m ahead at night, about 1.5 to 2 s; crouched and still at 30 m, more than 6 s.
* **Hearing** comes from the sound record (`src/gameplay/SoundEvents.ts`): the player's footsteps go into it now (running carries about
  16 m, walking about 5, crouching about 2, grass or carpet less), with doors, slams and rattles. Walls between the sound and her (counted by
  rays) take most of it. She places what she hears with an error that grows with faintness, with walls and to her side, so she goes to look
  where she thinks it was, not where they are. A loud sound sends her there faster.
* **Doors**: her paths go through shut, unlocked doors; when one is right ahead of her she stops, opens it with her hand (its sound plays,
  for the player to hear), waits a moment and goes on. A locked door is a wall to her. Her own door noises are not news to her.
* **Searching**: after losing someone, the way they were going first, then where she last knew them, then hiding places near it; in a
  house, its rooms: the room she believes they were in first, the rest in an order of her own, so she may well search the wrong room. She
  skips places she has looked at lately. When the trail goes cold she **patrols** the area for a while (35 s) and then walks off.

## References
* Alien: Isolation (Creative Assembly, 2014), as described by Tommy Thompson, "The Perfect Organism: The AI of Alien: Isolation", Game
  Developer: two tiers, a director that always knows the player's location but only sends the alien to an area, and the alien's own senses
  that must find the player; short rays behind it so that nobody walks up behind it; search points visited in a suboptimal order, "as if it
  is doubting itself"; the alien teleports only twice in the whole game, in cutscenes. Our hint area, rear "touch", room order and walking
  everywhere follow it.
* Splinter Cell: Blacklist (Ubisoft Toronto, 2013), Tommy Thompson, "Bringing Balance to Stealth AI in Splinter Cell: Blacklist", Game
  Developer: several view cones with their own detection thresholds and build rates for near and distant vision; detection builds over
  time; posture changes how much of the body can be seen; sounds as events with distance and priority, longer through chokepoints.
* Dishonored, Thief and Mark of the Ninja, as broken down in "Stealth Game Spotting Deconstruction" (critpoints.net, 2015): Dishonored's
  three-stage meter fills faster the closer and the less dark; partial sightings send a guard to look and back to patrol; in Thief, soft
  ground is quiet, doors dampen sound, sound goes round corners where sight does not, and guards go from aroused to investigating.
* Human vision ("Peripheral vision", Wikipedia, and sources there): about 200 to 220 degrees across; near-peripheral to 30 degrees, mid to
  60, far beyond; the periphery is good at motion; rods, densest about 18 degrees out, give night vision.
* Human hearing ("Sound localization", Wikipedia): about 1 degree of accuracy in front, about 15 degrees at the side; distance judged from
  loudness, reverberation and lost high frequencies, poorly.

## Checked
* Unit tests: `tests/unit/Perception.test.ts` (11: the zones, distance, crouch, stillness, dark, torch and touch; hearing error; memory
  fading, a noise not overruling a fresh sighting; once met she wanders, walks past someone crouched behind a wall, turns toward a sound
  without snapping, goes to look, searches and patrols, sees someone in the open and starts the saw, opens a door on her way, searches the
  room she believed in first) and `tests/unit/Hunt.test.ts` (15, updated: patrol before giving up, a sound placed near and not on the player,
  the torch noticed after a moment).
* Browser: `node tools/hunt/perception-check.mjs` on the streamed city at night: back and met she wanders, knowing the area to 5 to 10 m;
  a slam to her side makes her stop, turn (75 degrees a second at most) and go there; she opens a house's shut front door and walks through;
  standing 8 m ahead of her the player is seen after 1.5 to 5 s and she watches, starts the saw and comes.
* Not this stage: hiding places with their own rules, throwing, barricades and stuns (stage 4); the chainsaw proximity sound (stage 5).
