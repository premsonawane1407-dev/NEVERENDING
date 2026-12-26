# Third-person movement and camera (Dec 25, 2026)

Ram's brief: movement, animation and camera at the level of the Resident Evil 2 and 4 remakes and The Last of Us Part II, adapted to a browser game, with a
full 360 degree camera that can show her from the front. His order of work: first idle, walk, sprint, turn and stop, checked with the camera all the way round
her. The torch, the arms and the hands belong to the torch system (`player/torchGrip.ts`, its own branch); this work owns the legs, the pelvis and spine
motion, which way the body faces, the transitions and the camera.

## 1. What is in the game today (the audit)

| Part | What there is | Notes |
| --- | --- | --- |
| Stack | Vite 8, TypeScript 7, three.js 0.187, Vitest | No React (the menus are plain DOM), no Rapier, no AnimationMixer anywhere |
| Physics | `physics/Collision2D.ts`: circles and boxes on the ground plane, spatial hash, slide | Kinematic only; height from `GroundSampler` (curbs as steps) |
| Player | `player/PlayerController.ts`: yaw/pitch aim, accelerating velocity, sprint multiplier, footsteps | 120 Hz fixed steps (`lab/PlayMode.ts`) |
| Third person | `player/PlayerBody.ts` + `player/chase.ts` | The camera always behind the view; the body always turned to the view (`faceStep`), so her front could never be seen |
| Characters | survivor, daren, suit GLBs (and the Huntress) | One 52-bone skeleton with Mixamo bone names (no `mixamorig:` prefix), T-pose bind with world-aligned axes |
| Animation clips | **None in any GLB** | Everything is procedural: `characters/animation/HumanAnimator.ts`, `Gait.ts` (walk to run by speed), `LegIK.ts`, hair springs |
| Body acting | `player/acting.ts` (breathing, fear, lean into starts and turns, glances) | Shared with the torch system |
| Input | WASD, Shift, F, Esc, mouse (pointer lock) | No gamepad (DECISIONS Q5/Q14) |

Because there are no clips, nothing was swapped for mocap and nothing is faked as mocap: stage 1 is built on the procedural animator, made to obey the
physics of a real body. Section 4 lists the clips that would take it further, for Ram to supply.

## 2. Stage 1, built

### Which way she faces, and how she turns (`player/locomotion/Locomotion.ts`)
- **Free mode (default):** keys move her relative to the camera, she turns to face where she goes (the RE remakes' and TLOU2's exploration). Standing still,
  turning the camera does not turn her, so the camera can come round to her face.
- **Focus mode (hold the right mouse button):** the old behaviour, she faces where you look and sidesteps or backs away with the torch on it.
- **Grip-limited turning:** speed x turn rate stays under 5.4 m/s2 (about 0.55 g), so a walk turns tightly and a sprint swings wide or slows (Chang & Kram
  2007, J Exp Biol 210: running on flat curves is limited by the sideways force the stance leg can make). The body never turns faster than its velocity can
  follow, so there is no sideways skating.
- **Slowing into sharp turns:** she keeps 55% (walk) to 30% (sprint) of her speed toward a wish 90+ degrees off (Patla, Prentice, Robinson & Neufeld 1991,
  J Exp Psychol HPP 17; Patla et al. 1999: speed drops in the step before a change of direction).
- **Turning on the spot:** a wish more than 40 degrees off from standing is a turn on the spot, top rate 300 deg/s with an acceleration limit, stepping off as
  she comes round. 180 degrees takes about 0.9 s (Thigpen, Light, Creel & Flynn 2000, Gait Posture 11: 180 degree turns ~1 - 1.5 s in 2 - 4 steps; Hase &
  Stein 1999, J Neurophysiol 81: spin and step turns).
- **Start:** 80 ms of weight shift before the first step (Crenna & Frigo 1991, J Physiol 437: anticipatory postural adjustments 100 - 150 ms before heel-off).
- **Stops:** a walk stops in about a step (7 m/s2), a sprint in two or three (4.5 m/s2 rising as she slows).
- **Sprint reversal:** brake hard (7.5 m/s2) facing forward, plant, turn on the planted foot once almost stopped, push off the other way (Jindrich & Qiao 2009,
  J Biomech: maneuvers are limited by braking; Hader, Palazzi & Buchheit 2015 on change-of-direction mechanics). About a second from a sprint to running back.

### Feet that stay on the ground
- **Planted standing feet** (`characters/animation/FootPlanter.ts`): each foot has a place in the world; the body turns and shifts over it and the foot steps
  (lifted on a low arc, 0.22 - 0.34 s, quicker in a fast turn) only when left more than 8.5 cm or 22 degrees behind. Feet take turns, never both up, the pelvis
  shifts over the foot that carries her (Akram, Frank & Fraser 2010 on turning step timing). A small settling step squares the feet after she stops.
- **Foot locking on the move** (`HumanAnimator.lockFeet`): while a foot carries her weight (the gait's own stance window), it stays where it came down in the
  world, through speed changes, stops, starts and turns. The stride is a function of the speed, so without this a foot on the ground drifted whenever the
  speed changed.
- **Quicker steps while a stride fades in:** the phase runs faster while the gait weight is low, so the shorter first steps still keep pace with the ground.
- **Spinning on the spot is done by the planted feet,** not by a stride turning with the body.

Measured in a real browser (`tools/perf/locomotion-shots.mjs`; a foot counts as on the ground while its ankle is within 6 mm of its standing height above the
ground under it and not rising or falling), mean ankle speed on the ground: standing 0, walking 0.016 m/s, walk to stop 0.05, turn on the spot 0.03, sprint 0.10,
sprint reversed 0.10, sprint circle 0.03 (a planted foot sliding at walking pace would read 1.5). Before the locking, the stance foot slid at up to 4 m/s in the
middle of a sprint reversal.

### Inertialized transitions (`characters/animation/Inertializer.ts`)
When the pose source switches at once (planted feet to the walk, the walk to planted feet, the free mode to the focus mode, the plant of a reversal), the
difference between what was on screen and the new pose is carried over and decayed by Bollo's quintic, starting with the old pose's velocity and ending with
none (David Bollo, "Inertialization: High-Performance Animation Transitions in Gears of War", GDC 2018; Daniel Holden, "Dead Blending", 2023). Legs, pelvis and
spine only; the arms and the torch are laid over afterwards by the torch system.

### The camera (`camera/OrbitCamera.ts`)
- Full 360 degrees round her, pitch +-52 degrees; her face from the front, her back from behind, either side.
- Pivot at shoulder height, beside her by the shoulder offset along the camera's right, so she sits off the middle of the picture.
- **V** swaps the shoulder (eased about a third of a second), **mouse wheel** zooms (0.75x to 2.6x), a **middle click** swings the camera back behind her
  (cancelled by moving the mouse). (Stage 1 had Q and C for these; C is now crouch and Q / E lean out.)
- The mouse turns the camera at once and exactly; only the pivot follows the body, on a critically damped spring (11 rad/s across, 16 rad/s up and down), so a
  start, a stop or a sharp turn shows as a short lag, never as shake (John Nesky, "50 Game Camera Mistakes", GDC 2014; Mark Haigh-Hutchinson, "Real-Time
  Cameras", 2009).
- Walls: three rays across the lens width; pulled in at once, let out at 2.4 m/s; the shoulder offset is cut back beside a wall; never below the ground
  (looking up it comes in instead).
- Default distance 1.3x the old close shot (she fills the left third from the hips up, as in the RE remakes); the wheel takes it from 0.75x to 2.6x.
- **Torch and head attention:** standing, she lights where you look up to 100 degrees aside, fading out by 150; walking, up to 60 degrees, fading by 115 (Patla
  & Vickers 1997, NeuroReport 8: walkers fixate the path one to two steps ahead). With the camera in front of her she lights her own way, not the camera.
  Exposed to the torch system as `PlayerBody.lookTarget` (yaw, pitch, weight).

### Hooks for the torch system
- `PlayerBody.lookTarget`: where the torch and head should go, and how much.
- `PlayerBody.loco` (heading, turn rate, phase: idle / start / move / stop / turn / pivot, mode): to pick a carried, raised or lowered torch per phase.
- `HumanAnimator.inertialize(seconds)`: blend out of an arm-pose switch the same way.
- Inertialization stops at the spine, so the torch's arm IK always solves on the final trunk.

### Cost
CPU per frame of play (headless, the whole of `PlayMode.update` with the person posed): 0.5 - 0.9 ms with the ground pass. The rendering is unchanged.

## 2b. Stage 2, first part: feet on the real ground (Dec 25)

`HumanAnimator.groundFeet` (the one you play; `ground` is the street's own height function): after the legs are posed on the plane she stands on, each ankle is
moved by the height of the ground under it and the pelvis drops by what the lower foot needs, eased over about a fifth of a second and carried through the
body's own instant curb steps; each leg is then solved again with its knee bending the way it was, and the foot keeps its turn and is tipped to the slope along it
(up to 25 degrees). This is the pelvis-to-the-lower-foot, two-bone-leg scheme of the RE remakes and TLOU2 (and of Unreal Engine 5's Foot Placement animation node), on the
game's own 2D ground; it runs for planted, locked and swinging feet alike.

Measured in the browser across the Lab street's curb (18 cm): before, standing across it one foot floated 18 cm above the gutter or sank 3 cm into the
pavement; after, both ankles sit exactly at their standing height above the ground under them, and the pelvis drops 18 cm (`tools/perf/ground-shots.mjs`).
Not yet: stairs were not checked (the Lab street has none to test on), and the drop is not limited by how far a knee
can comfortably bend on a very high step.

## 2c. Stage 2, second part: crouching and leaning out (Dec 25)

- **C** toggles a crouch. The first version (a fixed pose eased in) has been replaced by the crouch system in 2d.
- **Q / E** held lean out left or right to look round a corner, against the view (standing or barely moving): the trunk bends up to 24 degrees sideways, the pelvis
  shifts 5 cm the other way over the stance foot, the head tilts back toward level (Kapandji: ~35 degrees of lateral flexion in the spine; the head righting
  reflex keeps the eyes level), and the camera goes to that shoulder and 0.3 m further out with her. The trunk takes the torch arm with it.

## 2d. Stage 2, third part: the crouch system (Dec 25, from Ram's crouch notes and his 8 reference pictures)

Code: `player/locomotion/Crouch.ts` (states, posture, speeds, height; plain numbers, tested), `HumanAnimator.crouchAndLean` and `plantedLegs` (the posture on
the body), `Collision2D.addCeiling` / `headroomAt` (overhangs), `player/locomotion/LocoDebug.ts` (the debug view). Every number is in `CROUCH_CFG`.

**Keys:** C crouch / stand. Shift held while crouched: a fast crouch; held on for 1.1 s, she comes up into a run. Q / E lean out as before. F8, or `?locodebug`
in the address, shows the debug view: her collider as a wire cylinder as tall as she is now (red while an overhang keeps her down), the overhangs near her
in orange, and a line of text with the state, speed, height, headroom and posture.

```mermaid
stateDiagram-v2
  [*] --> STANDING_IDLE
  STANDING_IDLE --> STANDING_WALK: moves
  STANDING_WALK --> STANDING_RUN: over 2.4 m/s
  STANDING_RUN --> STANDING_WALK
  STANDING_WALK --> STANDING_IDLE: stops
  STANDING_IDLE --> CROUCH_ENTER: C
  STANDING_WALK --> CROUCH_ENTER: C
  STANDING_RUN --> CROUCH_ENTER: C
  CROUCH_ENTER --> CROUCH_IDLE: down, still
  CROUCH_ENTER --> CROUCH_WALK: down, moving
  CROUCH_IDLE --> CROUCH_WALK: moves
  CROUCH_WALK --> CROUCH_IDLE: stops
  CROUCH_WALK --> CROUCH_FAST: shift (or over 1.25 m/s)
  CROUCH_FAST --> CROUCH_WALK: shift let go
  CROUCH_IDLE --> CROUCH_EXIT: C, headroom
  CROUCH_WALK --> CROUCH_EXIT: C, headroom
  CROUCH_FAST --> CROUCH_EXIT: shift held 1.1 s, or C, headroom
  CROUCH_ENTER --> CROUCH_EXIT: C again on the way down
  CROUCH_EXIT --> CROUCH_ENTER: C again on the way up
  CROUCH_EXIT --> STANDING_IDLE: up, still
  CROUCH_EXIT --> STANDING_WALK: up, moving
```

The states are read from the body, not the other way round. Each part (the knees and pelvis, the trunk, the head) chases its own target on its own damped
spring, so pressing C twice quickly, a sprint or a blow simply turns the movement round where it is: no pop, whatever the timing (tested: the pelvis never
moves faster than a person's). The same is what an inertialized blend between authored clips gives in the RE remakes and TLOU2.

| | Crouched still | Crouched walk | Fast crouch |
| --- | --- | --- | --- |
| Pelvis down / back | 0.47 m / 0.10 m | 0.40 m / 0.06 m | 0.33 m / 0.05 m |
| Pelvis + trunk forward bend | 18 + 26 degrees | 15 + 22 | 20 + 34 |
| Speed, accel, braking | | 0.85 m/s, 3.2 m/s2, 5 m/s2 | 1.7 m/s |
| Feet | split: the right one 11 cm back and 34 degrees up on its toes, the left 6 cm forward, 5 cm wider each side, toes out 10 degrees | wider track, low swing (3.5 cm), toes down first | the same, longer strides |

- **Going down:** the knees and pelvis start at once, the trunk 0.07 s later, the head comes back up to look ahead (it gives back 80 % of the bend). That is the
  order measured in people (Burdett 1982, Schenkman et al. 1990: hips and knees together, the trunk flexing over the feet to keep the centre of mass over them).
  The pelvis goes back as well as down so the weight stays over the middle of the feet, as in every reference picture.
- **Crouched still:** a slow breath shows in the back and pelvis, the planted feet shift her weight as standing, and the head looks round in small glances
  that come back (on top of where the camera points). The rear foot steps back onto its toes, so one knee is lower (Ram's pictures 1, 3, 5).
- **Crouched walk:** a toes-first, low, careful step on a wider track with more pelvis turn and drop, the shoulders against it; foot locking keeps the planted
  foot still (mean slide 0.06 m/s over 4 s of crouched walking, against 0.02 for a normal walk).
- **Getting up:** from still, the trunk tips about 7 degrees further over the feet first, the legs extend, the trunk comes up last and the body rises a few
  millimetres past standing and settles (the pelvis spring is slightly underdamped). On the move it does not tip: the weight is already over the feet, and
  the fast crouch rises gradually into a run (picture 06).
- **Overhangs:** `addCeiling(x, z, hx, hz, rot, height)` makes a box that stops only someone taller than its underside. Her height is 1.75 m standing and
  1.2 m crouched, eased between. She cannot stand up under an overhang lower than 1.8 m (C does nothing but turn the debug ring red) and stands as soon as she is
  out from under it if she asked to. The overhang never pulls her down by itself. No overhangs are placed in the street yet; the tool puts a 1.45 m one in for
  the pictures.
- **Directions:** in the free mode she turns to where she goes (hips first, the shoulders and head after, as standing). Holding the right mouse button
  (focus) she crouch-walks forwards, backwards, sideways and on the diagonals against the view, slower backwards (70 %) and sideways (85 %).
- **Upper body:** the head and torch arm keep following the view within their limits whatever the legs do.
- **Camera:** comes down with her head (85 % of how far the head bone has come down from standing, eased), not by a fixed amount.

**What it does not do yet, and where clips would raise it:** the hands stay with the torch system (the other thread owns the arms), so she does not yet put a
hand on the floor or a wall as in pictures 2, 4 and 7, or rest the free hand on a thigh. Those want either the arm IK from the torch thread with a contact
point, or Mixamo clips: "Crouch Idle", "Crouched Walking", "Crouch Walk Left / Right / Back", "Crouch To Stand", "Stand To Crouch", "Crouch Turn Left 90 /
Right 90", "Sneaking Forward". With the stage 3 clip layer they would carry the authored weight shifts and hand contacts; the procedural posture here would then
stay as the layer that adapts them to the ground and overhangs. Tools: `tools/perf/crouch-system-shots.mjs` (pictures and the foot-slide figure).

## 2e. Stage 2, fourth part: the camera fade near walls (Dec 25)

When a wall behind the camera pushes it in close, she no longer drops out of the picture at once. She thins out instead, the way the RE remakes and TLOU2 do
it: a screen-door dither (`characters/DitherFade.ts`), where each pixel of her is kept or dropped against a fixed 4x4 ordered pattern. She stays an opaque
object, so there is no sorting trouble with hair and skin, and her shadow stays on the ground because the shadow pass is not patched. How much of her is drawn
goes by how far the camera is from a capsule round her body (feet to head, 0.24 m round): all of her from 0.7 m off, none by 0.12 m, eased, so a camera
sliding along a wall never pops her. The torch in her hand fades with her; its light does not. Pictures: `tools/perf/wall-fade-shots.mjs`.

## 2f. Stage 3, first part: the clip layer (Dec 25)

`characters/animation/ClipLayer.ts`: authored clips (Mixamo, or any mocap on the Mixamo skeleton) played over the procedural body. Her walk, turns, planted
feet, crouch and the torch arm stay; a clip takes over the bones its mask gives it, by a weight that fades in and out, so a vault, a door or a startle comes
in and hands back without a pop. The RE remakes and TLOU2 build their characters the same way: a locomotion base with authored clips layered and masked over it.

- **Fitting a clip to her:** each bone's change from the clip skeleton's rest pose is taken as a world rotation and put over her own rest pose. That works
  between skeletons exported differently (an FBX armature rotated -90 degrees and in centimetres fits a GLB in metres; tested), as long as both rest in a
  T-pose facing the same way, which Mixamo gives. The hips' rise and fall is scaled to her hip height.
- **Root motion:** the hips' travel over the ground is taken out of the pose and collected (`takeRootMotion`). A clip played with `drives: true` (a vault,
  a stumble, a step back) has the body while it is mostly in: the keys stop moving her and the clip's travel does, turned to the way she faces and moved
  through the same collision as walking, so a wall stops her (`PlayerController` `push`). Its travel counts at the clip's weight, whichever bones it moves, so
  an upper-body stumble can move her while her own legs step under it at its speed.
- **Masks:** `full`, `keepTorch` (the default: everything but the torch arm), `upper`, `upperKeepTorch`, `lower`, or any per-bone weight.
- **Fades and crossfades:** fade-in, fade-out before the end, `stop(fade)`; a new clip crossfades over the one playing. Looping clips wrap.
- **Order in the frame:** after the legs and trunk, and before the feet are put on the real ground, the torch arm, the hands and the hair. So a clip's
  feet land on a curb or a slope like hers (a clip is made on flat ground), and the torch and the hair follow the clip's pose.
- **No three.js AnimationMixer:** the tracks are sampled directly, so the clip blends over whatever the body has just posed, bone by bone.
- **Tested** with clips made in code (7 tests), and in the browser with a startle made in code (`tools/perf/clip-layer-shots.mjs`). That clip is hand-keyed
  and crude; real clips are what will make the movement look authored.
- **Travel, tested** in the browser with a stumble made in code (`tools/perf/clip-travel-shots.mjs`): 0.8 m in the open (the fades take a little of its
  0.9 m), stopped at a wall 0.5 m ahead exactly where her collider meets it, and down off the curb with both feet on the gutter at the same height.

**Where the clips come from (Dec 25):** Mixamo cannot be used from here (it needs WebGL in the browser, and Adobe's FAQ allows its clips inside a game
but not sharing the raw files, so raw Mixamo files must never go into this public repository). The clips are real motion capture from the **CMU Graphics Lab
Motion Capture Database**, whose terms say it "may be copied, modified, or redistributed without permission" (credits in `public/assets/clips/CREDITS.md`):
a forward jump, a small stumble, a run and jump over, a run over a low obstacle, a run and duck under, ducking from something thrown, and looking around with
a flashlight (CMU subject 77, "careful actions").

- **Baking:** `node tools/characters/bake-bvh.mjs <bvh dir>` cuts the part wanted from each CMU BVH file (the MotionBuilder-friendly conversion by
  B. Hahne, whose first frame is a T-pose facing +z), resamples it to 30 frames a second, turns it to face +z at its start, renames the joints to hers and
  writes a small JSON file (31 to 72 KB) to `public/assets/clips/`. The BVH files are fetched from a public copy of that conversion
  (`https://raw.githubusercontent.com/meshula/cmu-mocap/master/data/<subject>/<motion>.bvh`); only the baked files are kept in the repo.
- **In the game:** `player/MocapClips.ts` loads each clip the first time it is wanted and fits it to her (`characters/animation/BakedClip.ts`). `?clips` in
  the address lets keys 1 to 7 play them in third person; nothing in play starts them yet (a jump key, and spotting a low wall to vault or a beam to duck
  under, are the next step).
- **Doors:** CMU has no door clips. Opening a door is better done with the arm IK from the torch work reaching for the real handle, or with Mixamo clips
  downloaded by Ram and baked the same way, never committed raw.

## 2g. Stage 3, second part: the clips in play (Dec 25)

`src/player/locomotion/Moves.ts` picks a move from what she is doing and what is just ahead of her, the way The Last of Us Part II gives one button a jump,
a vault or a climb by what is in front of you, and the Resident Evil remakes do with their context actions:

| What happens | The clip (CMU) | Rule |
|---|---|---|
| Space, still or walking | jump-forward (13_11) | a standing two-footed jump forward, about 1.2 m |
| Space, running (over 2.2 m/s) | run-jump-over (127_25) | a running leap, about 5 m |
| Space with a picket or chain-link fence within 1.2 m | run-jump-over, started so the top of the leap comes over the fence | the fence's collider does not stop her while she is higher than its top plus 0.1 m |
| Running (over 2 m/s) at a beam 0.95 to 1.75 m up | duck-under (127_29), by itself | her collider is 1.1 m tall while it plays; walking, she crouches with C instead |

- Fences carry their height on the collider (`top`, Collision2D): picket 1.2 m, chain-link 1.24 m, privacy 1.88 m. Only up to 1.3 m is vaulted, so a privacy
  fence, a wall or a house is not: right in front of one, Space does nothing (she would need a climb, which has no clip yet).
- No jump from a crouch. The clips are loaded when she first appears, so a move starts on the same frame as the key.
- Checked in the browser (`tools/perf/moves-shots.mjs`): standing jump moved her 1.2 m; the running leap, the vault over a real picket fence at z 13 and the duck
  under a 1.45 m beam all carried her through at running speed. Tests in `tests/unit/Moves.test.ts`.

## 2h. Stage 4, first part: reactions with no key (Dec 25)

`Reactions` in `src/player/locomotion/Moves.ts`, third person only:

- **A flinch at the first sight of the Huntress** (the hunt's `seen`, the same moment as the sting): startle-duck (CMU 77_09), unless she is running,
  crouched or held. Alan Wake 2's Saga and the RE2 remake's Leon flinch at a sudden sight; a real startle is a duck of the head and shoulders.
- **A look round after standing still** 9 to 16 s (random): CMU 139_03 "Looking Around", from the waist up so her feet keep her own stance, broken off
  the moment she moves. RE2's Leon and TLOU2's Ellie look about when the player stops; people alone in the dark check over their shoulders.
  (77_05 "look around with flashlight" was tried first: the actor searches bent low the whole time, which read as hunched over, so it was replaced.)
- **No stagger when she is hit yet.** The CMU stumbles are a small stumble on a turn (91_59) and walking into someone (22_12 / 23_12), not a blow; tried and
  dropped. The hunt's camera jolt carries the hit until a real hit reaction is found.
  (Dec 26: the Huntress now staggers by physics instead, steps and all, docs/EXPANSION/STAGGER.md; the same could later drive the survivor.)
- **No climb over tall fences yet.** Searched for a real, licensed clip: CMU has only playground and ladder climbing (subject 1, 13_33) and step-stool
  step-overs (40_07); the LAAS parkour set has vaults and muscle-ups but no licence and only marker data; HDM05 (CC BY-SA) has no climbing; Bandai
  Namco's and Ubisoft's LAFAN1 sets are non-commercial. None shows a 1.9 m fence climbed over, so nothing was built rather than fake it.
  (Dec 26: built in code instead, as a first-person context action, Space or the use key: docs/EXPANSION/STAGGER.md, "Climbing a tall fence".)
- Checked with `tools/perf/reaction-shots.mjs`; tests in `tests/unit/Moves.test.ts`.

## 2i. Stage 3, doors: her free hand on a door (Dec 26)

`src/player/locomotion/DoorReach.ts`, wired in `gameplay/GameplayHost.ts` (the doors' own `onDoorUse` hook) and `hunt/SurvivorFigure.ts` (the arm):

- **F from further than an arm's length:** she first walks up to the door at a steady walk, the last step toward it, so she ends facing it (you walk up to a
  door face on). She stands about 0.36 m off it, with her left shoulder in front of the handle. A movement key cancels the walk and uses the door at once.
- **The hand first, then the door:** her left hand goes out to the handle in about a third of a second (a short aimed reach), and the door starts to swing
  (or rattles, when locked) only as the hand gets there, the way a hand turns a knob before a door moves. The hand rides the leaf as it swings away, then
  lets go where it left it and comes back once the door has gone out of reach. A locked door: hand on the knob, the rattle, hand back.
- **The torch stays in her right hand**, as Leon in the RE2 remake opens doors with his free hand. TLOU2's door work (Kurt Margenau and Maksym Zhuravlov,
  2021) is the reference for the hand riding the door instead of a canned clip. The handle is taken 0.95 m above the floor she stands on (knobs are
  0.86 to 1.0 m up).
- Third person only; in first person, or when she cannot be seen, the door is used at once as before.
- Checked with `tools/perf/door-reach-shots.mjs` in a real walk-in house: an unlocked front door and a locked one, F pressed from 1.35 m.
  Tests in `tests/unit/DoorReach.test.ts`.

## 3. The plan from here (each stage run and checked in the browser before the next)

| Stage | What | Needs from Ram |
| --- | --- | --- |
| 1 (done) | Locomotion, planted feet, foot locking, inertialization, orbit camera | Play it; say what feels wrong |
| 2 (in progress) | Done: feet on the ground (2b), lean out (2c), the crouch system (2d), the camera fade near walls (2e). Left: stairs (none to test on yet), camera polish from Ram's notes (default distance, sensitivity) | His notes from playing |
| 3 (started) | Done: the clip layer (2f; loads Mixamo FBX directly, so no converter is needed). Done too: root motion into the body, feet on the ground under clips, 7 CMU mocap clips baked in. Left: starting them in play (jump key, vault and duck triggers); jump, fall, land, stumble, step over, vault, climb, drop; doors (approach, reach, push, pull, close); pick up and inspect | The clips in section 4 |
| 4 | Horror reactions: flinch, startled, recoil, stumble back, fall and get up, injured walk, hesitate, nervous idle; secondary motion polish; cinematic camera for scares | The clips in section 4 |

**Rapier:** not recommended yet. The person is kinematic in every game in the brief (RE, TLOU use capsule controllers), and the current collision already
slides her along walls. Rapier would earn its ~1.4 MB WebAssembly and a rewrite of the collision world at stage 3 or 4, for vaulting and climbing against
real geometry, physical doors and props, or a ragdoll when she falls. I suggest deciding then; nothing in stage 1 or 2 needs it.

**Gamepad:** the brief asks for it; the project decisions say keyboard and mouse only. It can be added in stage 2 if Ram wants it.

## 4. Animation clips that would take it further (none exist in the project)

**Licences first:** raw Mixamo files must not be committed to this public repository (Adobe's Mixamo FAQ allows the clips inside a game, not sharing the
files). Bake any Mixamo clip into the game's own clip format and commit only that, or prefer free motion capture with an open licence, as in 2f (CMU).

From Mixamo (free, standard skeleton) or any mocap set on the Mixamo skeleton, so they fit all three people without retargeting maths:
- **Rig:** Mixamo standard skeleton, bone names `mixamorig:Hips`, `mixamorig:Spine` ... (the converter strips the prefix); T-pose or A-pose is fine.
- **Download:** FBX Binary or glTF, **Without Skin**, 30 fps, **In Place off** for moves that travel (vault, climb, stumble), on for cycles; one file per clip.
- **Character for the preview:** any female for the survivor (a female clip set where Mixamo has one), male for Daren and the suit.

| Group | Clips (Mixamo search words) | Why procedural is not enough |
| --- | --- | --- |
| Jumping | jump (standing), running jump, falling idle, landing, hard landing | ballistic body shape and the knee bend on landing |
| Obstacles | step over (knee height), vault over low wall (~1 m), climb up a ledge (~1.5 m), drop down from a ledge | hands on the obstacle, full-body timing |
| Balance | stumble forward, trip and recover, stumble backwards | the catch step and the arms |
| Doors | open door push one hand, open door pull one hand, close door, opening a door slowly (looking in) | reach and hand on the handle; the torch stays in the other hand |
| Objects | pick up from the floor, pick up from a table, look at an object in the hand, put down | the bend and the reach |
| Reactions | startled (front), startled looking behind, flinch, fear recoil, falling back to the ground, getting up from the back, getting up from the front | large fast whole-body reactions |
| Injury | injured walk, injured idle, hit reaction (front, back), collapse | the limp exists procedurally; these would replace it |
| Optional locomotion upgrade | female walk, jog, run, walk to stop, run to stop, standing turn 90 left/right, standing turn 180, walk turn 180 | the procedural versions are in now; mocap would add the small irregularities of a real person |
