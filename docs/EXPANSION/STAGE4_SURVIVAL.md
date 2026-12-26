# Stage 4: survival (2026-12-26)

From the owner's directive, part 6: hiding in wardrobes, under beds, behind furniture and vehicles, in bushes, dark corners, behind
curtains and in storage spaces, "each hiding location requires individual interaction and detection logic", and she "should inspect
suspicious hiding places based on her AI state and evidence"; limited defensive actions (barricading doors, throwing distractions, pushing
movable objects, short environmental stuns, slamming doors, escaping through windows and narrow passages), "not an overpowered combat
system". Tests 4, 6 and 13: hide in a house and she investigates without automatically finding you; distract her with an object; survive
without fighting her.

## 4a: hiding (built)
* **Where**: the pieces of furniture a person really fits in. The game's licensed furniture (all CC0 Poly Haven) has two: the tall painted
  cupboard (`painted_wooden_cabinet_02`, 1.0 by 0.72 m and 2.57 m high: room to stand inside) and the old iron bed frame (`old_bed_frame`,
  raised on legs: room to lie under). Poly Haven has no wardrobe or locker model (checked against its model list, 2026-12-25).
  Behind furniture, cars, bushes, curtains and in dark corners need no interaction: crouching still in the dark there already hides a
  person from her (stage 3: posture, stillness, darkness and line of sight).
* **Getting in**: walk up to it and use it ("Hide inside", "Hide under"). Inside, the player cannot walk but can look round, the view is
  first person, the piece's collider is taken away so that they can be in it, and the screen shows what they would see: the gap between the
  cupboard's two doors, or the room at floor level under the bed's frame. Getting in and out makes a noise into the sound record, which
  she can hear. Under a bed the eye is about 0.27 m off the floor.
* **Her side** (`Hunt.ts`): nobody is seen inside one, even from right in front of it. She looks into the one she **saw them get into**
  (as the alien in Alien: Isolation does with a locker, and Outlast's pursuers with beds and lockers), into one near where she **heard
  something** (70%), and otherwise only now and then into one near where she searches (25%, more when she is more suspicious): she can walk
  past the one they are in. Looking in takes 1.6 s, standing at its open side; she never "looks in" from across the room when she cannot
  get to it. If they are in it she has them.
* References: Alien: Isolation (Creative Assembly, 2014; lockers, and the alien checking one it saw the player enter), Outlast (Red
  Barrels, 2013; beds and lockers), Amnesia: The Dark Descent (Frictional, 2010; wardrobes), Resident Evil 7 (Capcom, 2017).
* Checked: unit tests (`tests/unit/Perception.test.ts`, "hiding": not seen from in front of it; found when she saw them get in; walked
  past with nothing seen or heard; found where she heard something) and in a browser (`node tools/hunt/hide-check.mjs`: a furnished
  house's iron bed offered, got under, held still in first person with its collider off; she stood in front of it looking at it and saw
  nobody; she saw them get in, looked in and found them; out again, the bed solid again). The cupboard runs the same code; the browser check
  found a bed first.

## 4b: slamming a door into her (built)
* Running (sprinting, or faster than 2.6 m/s), the player throws an open door shut instead of easing it to (Door.slam: it swings on by
  itself and bangs into the frame). A leaf swung shut hard into her stops on her and hits her: she reels for 1.2 to 2.2 s, longer the
  harder it hit, then goes on from what she knows (Hunt.stun, the mind's "recovering"). Eased shut, a door just stops against her. The
  bang is heard (the sound record). A door opening swings past her, so a door she opens herself never jams on her.
  Since Dec 26 the blow also pushes her: she is shoved off the leaf, her knees give and she steps back to catch it (STAGGER.md).
* References: Amnesia: The Dark Descent (2010) and Amnesia: The Bunker (2023), physics doors that can be slammed and held; Resident Evil 2
  (2019) and 3 (2020), doors as the one thing between the player and a pursuer; Dead by Daylight (2016), a pallet dropped on the killer
  stuns for about two seconds, the length this follows. A swung door's edge moves at a few metres a second (1.45 rad/s at 0.9 m is
  1.3 m/s eased; thrown, over 5 m/s), enough to make a person stagger, not to knock her down.
* Checked: unit tests (a leaf thrown shut on someone stops and reports whom it hit and how hard; eased shut it does not count; she reels and
  goes on, and not while she is not out there) and in a browser (`node tools/hunt/slam-check.mjs`: a house's inner door thrown shut on her
  stops at her and she reels; eased shut, she does not).

## 4c: throwing something to draw her away (built)
* The small things in the furnished houses (alarm clock, picture frame, kettle, enamel pot, candlestick) can be picked up ("Pick up", one
  at a time) and thrown with **G** where the player is looking: 8.5 m/s, leaving about 15 degrees above the view, on a real arc (gravity
  9.81), spinning, bouncing back a little off a wall. A casual overarm throw of a small object is 8 to 12 m/s; this carries 6 to 12 m on
  level ground: across a room, out of a door, over a garden. Where it lands it makes a crash into the sound record (a picture frame
  breaks, a pot or kettle clangs; loud 0.65 to 1), marked as not the player's: she places it, turns to it, goes to look and searches
  round it, and it tells her nothing about where the player is. What was thrown lies where it fell and can be picked up again.
* References: Splinter Cell (2002 on), bottles and cans to pull a guard away; The Last of Us (2013), bottles and bricks; Hitman (2016),
  coins; the directive's test 6.
* Checked: a unit test (a thrown thing's noise draws her to it and does not move where she believes the player is) and in a browser
  (`node tools/hunt/throw-check.mjs`: an enamel pot picked up in a furnished house, thrown 7.7 m across the room; she, 16 m off out of
  sight, stopped, went to look and came within 0.4 m of where it fell).

## Hooks for sound (the sound system is built in its own thread)
* `lab.gameplay.onDoorSound(sound, loud, outer, x, y, z)`: every door sound, 'slam' among them; `lab.gameplay.onHitHer(id, speed)`: a door
  thrown into her.
* `app.hunt.hiding.onChange('enter' | 'exit', spot)`: the player gets into or out of a cupboard or under a bed.
* `app.throwing.onThrow(model)` and `app.throwing.onLand(model, x, y, z, loud)`: a thing thrown and where it lands.
* Her events (`hunt.events`, each update): 'found' (she pulled them out of a hiding place), 'stunned' (a door hit her), 'door' (she opened
  one), 'notice' (she half-saw something), 'heard' (a sound made her stop), with the old 'spawn', 'seen', 'charge', 'strike' and the rest.
* The sound record (`lab.gameplay.sounds`) has what she can hear: the player's footsteps, doors, getting in and out of hiding places.

## 4d: blocking a door with furniture (built)
* A door that opens toward the player can be blocked from their side: "Block the door" drags the nearest low piece of furniture on that
  side (a chair, small table, bench, nightstand, chest of drawers; not the tall cupboard or the beds) against it, eased over 0.85 s with a
  scrape she can hear. The piece stands in the door's swing, so the door opens only a crack. She throws her shoulder into it, each shove
  a bang heard through the house and a 1.15 s pause, the piece giving a hand's breadth each time, three shoves for a light piece and four
  for a heavy one; at the last it gives, the piece skids aside into the room and the door swings open. "Unblock" drags it back. A door
  that opens away from the player is not offered: she would only pull it open.
* References: Amnesia: The Dark Descent and The Bunker (Frictional; furniture pushed against doors, monsters bashing through them),
  Resident Evil 2 (2019; boarded windows broken through over several blows), Outlast (a cabinet pushed across a door).
* Checked: a unit test (she stops at each shove and goes on once it gives) and in a browser (`node tools/hunt/block-check.mjs`: a
  house's inner door blocked with a piece from the room; she came at it from the other side, shoved it twice and the third time it gave).
  After it gives she sometimes goes round by another way: her paths are planned on a 0.4 m grid, and an inner doorway with its door
  standing open and the piece pushed aside is a tight fit for it.
* Hooks for sound: `app.barricade.onChange('block' | 'clear' | 'shove' | 'gave', doorId)`; the shoves also go to `onDoorSound` as slams.

## 4e: escaping through a window (built)
* Every ground-floor window of a walk-in house that a person fits through (the lower half at least 0.55 m tall and 0.5 m wide, the sill
  no higher than 1.12 m, after the IRC R310 escape-opening sizes) can be opened from inside or out: "Open the window" slides the lower
  sash up behind the upper one over 1.1 s, a scrape she can hear (the sound record). The glass of the lower half goes and the raised sash's
  rail shows across the middle. Then "Climb out" (or "Climb in") takes the player over the sill in 2.1 s: a step to the sill, head down
  under the sash (the eye drops 0.3 to 0.75 m by the opening's height), out and up on the far side, with a thump as they land. The view is
  first person while climbing. A foundation shrub under the window does not stop it; anything solid where the climb lands does.
* She does not follow through it: the opening is small, she is a big woman with a running chainsaw, and her paths are planned on the floor
  where the wall under a window is a wall, so she goes round by a door. The escape is the length of her detour; she still sees through the
  glass and hears the sash and the landing.
* References: Dead by Daylight (window vaults: the survivor's slow vault 1.5 s, the killer's 1.7 s; windows are where a chase turns), The
  Last of Us Part II and the Resident Evil remakes (context actions with the camera kept in the head), Outlast (climbing through to break
  a line of sight), IRC R310 (Minnesota DLI and St Paul handouts: 24 in clear height, 20 in width, 44 in sill).
* Checked: unit tests (`tests/unit/Windows.test.ts`: what fits, the climb's line and dip) and in a browser (`node tools/hunt/window-check.mjs`:
  a 1.10 x 1.30 m window with a 0.74 m sill opened with a noise, the player climbed out 0.53 m clear of the wall, and she, sent after them
  from inside the room, did not come through it but went round).
* Hooks for sound: `app.windows.onChange('open' | 'out' | 'in', windowId)`; the sash and the landing are in the sound record as
  `disturb` events.

* Fixed on the way (4a): when she saw the player get under a bed but could not stand at its open side (the bed in a tight corner, her
  floor grid too coarse there), she gave up on it; now, stuck within 1.9 m of the piece, she bends to it from where she is. The hiding
  browser check also waits for her sight to settle on the player before they hide, instead of three frames.

## 4f: squeezing through a gap in a fence (built)
* About one board fence in three (privacy fences of 6 m or more) has boards missing in one section away from its ends: a slot 0.34 m wide,
  with the fallen board lying in the grass below it (`world/Fences.ts`, `FENCE_GAP`; decided by its own generator, so the other boards
  are as before). The slot is too narrow to walk through (the player is 0.6 m wide), and the fence's collider is two pieces with it
  between. "Squeeze through" turns the player side-on and works them through it in 2.2 s, clothes on the boards making a noise she can
  hear close by; first person while in the slot, looking where they are going.
* She cannot follow: an adult side-on needs about the depth of their chest (ANSUR II: about 0.25 m); she is big and the saw is wider than
  the slot, and her paths are planned on the floor where the slot is a wall, so she goes round the end of the fence.
* References: The Last of Us (squeeze-through gaps as a slow, committed context action), Resident Evil 2 (2019) and 3 (2020) (gaps the
  player uses and Mr. X and Nemesis must go round), Outlast 2 (crawl spaces and gaps pursuers cannot use), ANSUR II (US Army anthropometric
  survey, chest depth).
* Checked: unit tests (`tests/unit/FenceGap.test.ts`) and in a browser (`node tools/hunt/squeeze-check.mjs`: a 0.34 m slot; walking at it the
  player stays on their side; "Squeeze through" took them through, with a noise; she, set after them from the side they left, did not
  come through it but went round, crossing the fence line 6.4 m along).
* Hooks for sound: `app.squeeze.onChange('through', gapId)`; the noise is a `disturb` event in the sound record.

## Next
Stage 4 is complete. Next: stage 6 (look and weather), then stage 7 (story and the three endings) and 8 (polish).
