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
* References: Amnesia: The Dark Descent (2010) and Amnesia: The Bunker (2023), physics doors that can be slammed and held; Resident Evil 2
  (2019) and 3 (2020), doors as the one thing between the player and a pursuer; Dead by Daylight (2016), a pallet dropped on the killer
  stuns for about two seconds, the length this follows. A swung door's edge moves at a few metres a second (1.45 rad/s at 0.9 m is
  1.3 m/s eased; thrown, over 5 m/s), enough to make a person stagger, not to knock her down.
* Checked: unit tests (a leaf thrown shut on someone stops and reports whom it hit and how hard; eased shut it does not count; she reels and
  goes on, and not while she is not out there) and in a browser (`node tools/hunt/slam-check.mjs`: a house's inner door thrown shut on her
  stops at her and she reels; eased shut, she does not).

## Hooks for sound (the sound system is built in its own thread)
* `lab.gameplay.onDoorSound(sound, loud, outer, x, y, z)`: every door sound, 'slam' among them; `lab.gameplay.onHitHer(id, speed)`: a door
  thrown into her.
* `app.hunt.hiding.onChange('enter' | 'exit', spot)`: the player gets into or out of a cupboard or under a bed.
* Her events (`hunt.events`, each update): 'found' (she pulled them out of a hiding place), 'stunned' (a door hit her), 'door' (she opened
  one), 'notice' (she half-saw something), 'heard' (a sound made her stop), with the old 'spawn', 'seen', 'charge', 'strike' and the rest.
* The sound record (`lab.gameplay.sounds`) has what she can hear: the player's footsteps, doors, getting in and out of hiding places.

## Next
* 4b-2: barricading an inward-opening door by pushing a heavy piece against it (she has to force it, loudly). References to take: Amnesia's
  physics doors, Resident Evil 2 (2019) boarding windows.
* 4c throwing: a small object thrown lands with a noise she goes to (Splinter Cell's bottles, The Last of Us's bricks, Hitman's coins).
* 4d windows and narrow passages to escape through.
