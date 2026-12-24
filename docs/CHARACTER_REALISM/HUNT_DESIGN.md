# The chainsaw hunt (Stage 3): design (2026-12-23)

Owner: "yes start working on it ... make sure this looks real and terrifying with her animations and chainsaw, it should give the Resident Evil vibe."
The style reference is the *feel* of that series (a relentless pursuer you hear before you see, a sudden rush, first-person grabs); nothing of it is copied.

**How it is switched on:** choosing NEW GAME in the main menu (`?menu`) is the hunt. `?hunt` also turns it on without the menu (she comes after about 10 s of walking), `?hunt=now` brings her within a few seconds, `?hunt=0` leaves it out. The dev server's plain address still opens the Camera Lab.

## What happens
| State | What she does | What ends it |
|---|---|---|
| Waiting | not there | the delay runs out (8 s): she is placed where you cannot see it happen, ahead of you on your way until you have met her |
| Watching | stands facing you, saw hanging, engine off, head tilting | you look at her for a moment, you come close, or about 12 s |
| Starting the saw | yanks it, the engine coughs twice and catches, she revs and lifts it | about 3.5 s |
| Stalking | walks at you with her limp, engine idling | she is within 13 m and sees you, you run, or 10 s of seeing you |
| Charging | saw held out, sprints at 4.0 m/s for 4.5 s, then lurches for 1.6 s | within reach, or she loses sight of you |
| Swinging | raises the saw overhead (your half-second warning), brings it down | hit or miss |
| Searching | goes to where she last saw or heard you, then checks behind nearby cover | she finds you, or 22 s |
| Leaving | walks off and is removed only when the world hides her | then 25 to 50 s before she can return |

## The way out
* One house 150 to 230 m away has every window and lantern lit, with a warm glow over it (`src/hunt/SafeHouse.ts`). It is picked from the city's own lot records, so it is a real house on a real street.
* "Get to the house with every light on" is said once, and a small mark with the distance points the way (it goes once you are near and looking at it). `&goal=0` leaves the goal out.
* Reach its front walk: the door slams, "YOU GOT INSIDE", and her saw revs outside. Enter or click starts again from the same place with a different house.
* Being killed keeps the same house.

## Her saw and her hands
* The owner's separate saw (`chainsaw.glb`, slimmed to 14 k triangles as `chainsaw_prop.glb`) is put into the empty-handed `huntress_hunter` when the hunt loads (`src/hunt/armSaw.ts`). `?saw=old` uses the first model, whose hands and saw are one piece.
* **Changes made to her body, in the hunt's copy only:** her arms are lengthened 1.4 times (31 cm shoulder to wrist could not reach round a saw; the first model has 46 cm), and her fingers are bent round the two handles.
* Each hand stays on its handle and turns about it the way that bends the wrist least (8 to 34 degrees across the poses).

## You always meet her
Walking straight to the house used to get you in without ever seeing her: she stalks more slowly than you walk and started behind you. Until you have had her in view within 35 m once:
* she appears 18 to 36 m away on your way, hidden at that moment;
* she knows where you are, even through a wall;
* if she is left far behind unseen, she slips away and comes back ahead.
* she does not charge or swing: she comes to about 9 m and waits there with the saw going. The first look at her buys about two and a half seconds.

After that the rules below apply in full. A retry after being killed does not count as a new game.

## Rules
* **No cheating (once you have met her).** She knows where you are only when she sees or hears you. Sight needs a clear line (houses, garages, walls and trunks block it) inside a cone; in the dark the torch gives you away from much further. Hearing: running carries 16 m, walking 5 m, standing still nothing.
* **You can get away.** You cannot simply outrun her for long (your sprint is 3.5 m/s): break her line of sight, turn corners, stop, switch the torch off.
* **She never walks through things.** Paths are searched over the same collision the player uses, and she is never moved in one jump.
* **Two hits.** The first swing that lands wounds you (red edges, a racing heart, she staggers long enough for you to run). The second kills. One setting (`hitsToKill`) makes it one.
* **Death** is a short first-person sequence, then a screen: "SHE FOUND YOU". Enter or click: you are put back where the hunt began and get about 45 seconds of quiet.

## How she is made to look it
* The saw is posed (carry, charge, overhead, swing) and both arms follow it by two-bone IK, so her hands cannot slide off the handles (`sawPose.ts`). With `?saw=old`, triangles the model generator welded between the saw and her dress or legs are also cut at load (`splitWelds.ts`).
* The engine shakes her hands. Real chain links travel round the bar when she revs and rest at idle, and exhaust smoke comes off the motor (`src/hunt/SawFx.ts`). Why the first model could not be taken apart: `CHAINSAW_MODEL_AUDIT.md`.
* Sound is generated in the browser (engine, pull cord, her steps in time with her feet, your steps, heartbeat, breathing, wind, a sting when you are seen). It is placed in 3-D, so you can tell where she is with your eyes shut. Recorded samples could replace it later.

## The antagonist studio
Main menu, **Antagonists**: a black room with one spotlight (`src/gallery/`). The Huntress in four forms with their animations; The Hollow and two unknowns are shown as coming soon (The Hollow is a placeholder silhouette, not its design). Words float at the sides; arrows change who and which pose, Space the form, drag turns, the wheel zooms, Esc goes back. "Play as her" starts the mode below.

## Play as her
The hunt turned round (`src/hunt/PlayAsHer.ts`, `Prey.ts`, `SurvivorFigure.ts`). You are her with the saw, seen from over her shoulder; a young woman with a torch walks for the one lit house.
* Mouse looks, WASD moves, **Shift** charges (4.1 m/s for about 7 s, then she lurches until her breath is back), **click** or Space swings, **right button** revs.
* They walk at 1.3 m/s, look back now and then, run at 3.2 when they see or hear you, tire, and may hide behind something with the torch out. Creep up in silence and they do not know; rev, charge or swing and they freeze for 0.65 s, then run.
* A swing within 2.6 m in front of you takes them. If they reach the house they got away. Enter or click for another hunt; Esc pauses.
* A mark with their distance shows where their torch is when you cannot see them; none while the torch is out.
* **The survivor** is a young woman: "Realistic Female" by Biviyt (**CC BY-SA 4.0**, DECISIONS.md section 16), converted by `tools/characters/prey.mjs` onto our skeleton so she walks and runs on the same animator as the Huntress. She holds the torch in her right hand, crouches to hide and goes over backwards when caught. Her heels are part of the model, so she runs in them.

## Her skin and hair
Sweat (a damp film, beads, thin runs) and darker hair are drawn by the character shader (`CharacterLook.ts`, `sweat` and `hairShade`), in the street as well as in the studio.

## Testing
* `?hunt` / `?hunt=now` (she comes within seconds, 20 to 32 m out, and returns quickly), with `npm run dev` or a new build.
* `node tools/hunt/hunt-e2e.mjs`: the whole hunt played through in the streamed city (appearance, kill, retry, escape, no walking through solids or jumps). Stills in `captures/hunt/e2e/`.
* `node tools/hunt/asher-e2e.mjs`: play as her: camera, walking, the survivor getting home, the swing, running from the saw, leaving. Stills in `captures/hunt/asher/`.
* `node tools/hunt/flow-e2e.mjs`: from the main menu through New Game to reaching the house, playing again, and leaving the street. Stills in `captures/hunt/flow/`.
* `tests/unit/Hunt.test.ts`, `SawPose.test.ts`, `SawFx.test.ts`, `SafeHouse.test.ts`, `Prey.test.ts`.
* Not judged by a person yet: how it sounds, how it feels to play, and the frame rate on the dedicated GPU.

## Not in this pass
Her face does not change (the mesh has no facial rig), she does not open doors or climb, there is no health pickup, the Stage 1 sightings do not run while the hunt is on, and getting inside is a title card: there is no interior yet.
