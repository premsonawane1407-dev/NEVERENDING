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

- **C** toggles a crouch; a sprint stands her up. Crouched she moves at 0.8 m/s, about half her walking pace (a deliberate knees-bent walk; to be tuned by eye), turns and stops by the same rules, and stands on planted feet.
- The pose (`HumanAnimator.crouchAndLean`, eased over about a fifth of a second): the pelvis comes down 0.36 m and tips forward 14 degrees, the trunk bends 22 more
  over the knees so her weight stays over her feet, the neck and head take three quarters of it back so she still looks ahead, the stance widens 4 cm a side
  with the toes turned out 8 degrees, the knees bend by the leg IK. The camera comes down 0.32 m with her.
- **Q / E** held lean out left or right to look round a corner, against the view (standing or barely moving): the trunk bends up to 24 degrees sideways, the pelvis
  shifts 5 cm the other way over the stance foot, the head tilts back toward level (Kapandji: ~35 degrees of lateral flexion in the spine; the head righting
  reflex keeps the eyes level), and the camera goes to that shoulder and 0.3 m further out with her. The trunk takes the torch arm with it.

## 3. The plan from here (each stage run and checked in the browser before the next)

| Stage | What | Needs from Ram |
| --- | --- | --- |
| 1 (done) | Locomotion, planted feet, foot locking, inertialization, orbit camera | Play it; say what feels wrong |
| 2 (in progress) | Done: feet on the ground (2b), crouch and lean out (2c). Left: stairs (none to test on yet), camera polish from Ram's notes (default distance, sensitivity, collision fade instead of hiding her) | His notes from playing |
| 3 | Clip layer: an AnimationMixer layer for authored clips under the procedural body, a Mixamo-to-rig converter in `tools/characters/`; jump, fall, land, stumble, step over, vault, climb, drop; doors (approach, reach, push, pull, close); pick up and inspect | The clips in section 4 |
| 4 | Horror reactions: flinch, startled, recoil, stumble back, fall and get up, injured walk, hesitate, nervous idle; secondary motion polish; cinematic camera for scares | The clips in section 4 |

**Rapier:** not recommended yet. The person is kinematic in every game in the brief (RE, TLOU use capsule controllers), and the current collision already
slides her along walls. Rapier would earn its ~1.4 MB WebAssembly and a rewrite of the collision world at stage 3 or 4, for vaulting and climbing against
real geometry, physical doors and props, or a ragdoll when she falls. I suggest deciding then; nothing in stage 1 or 2 needs it.

**Gamepad:** the brief asks for it; the project decisions say keyboard and mouse only. It can be added in stage 2 if Ram wants it.

## 4. Animation clips that would take it further (none exist in the project)

All from Mixamo (free, standard skeleton) or any mocap set on the Mixamo skeleton, so they fit all three people without retargeting maths:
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
