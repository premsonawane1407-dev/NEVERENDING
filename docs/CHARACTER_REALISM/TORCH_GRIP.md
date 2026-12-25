# How the protagonists hold the torch

Ram's ask (Dec 25, 2026): make the way the protagonists hold the torch look natural and real, taking reference from Resident Evil and The Last of Us. Every number below is
backed by a source, in line with the project rule that animation and mechanics follow real behaviour. The references are summarised in our own words; nothing from the
games is copied (no models, animations or art), they were studied only for how a light is carried and moved.

## What was wrong

- **First person:** the hand came over the top of the torch with the fingers draped down its side, like picking it up rather than holding it; the forearm left the frame
  sideways, and the torch sat almost in line with the forearm.
- **Third person:** the forearm pointed stiffly at whatever the beam lit (the whole aim was taken by the elbow), the hand stayed open, and the torch floated next to the
  fingers instead of being in the fist.

## What real people and the reference games do

| Source | What it shows | What we took |
|---|---|---|
| The Last of Us (Joel, Ellie) | The player's light is taped to the backpack strap; companions carry theirs in the hand. ([TV Tropes, Hands-Free Handlamp](https://tvtropes.org/pmwiki/pmwiki.php/Main/HandsFreeHandlamp)) | Our people have no strap light, so we follow the companions: one hand, carried low, the beam leading. |
| Resident Evil 2 (2019) | With a pistol, Leon and Claire hold the light by the shoulder or in a Harries-style grip under the gun; Claire also aims one-handed beside the light. ([IMFDB](https://imfdb.org/wiki/Resident_Evil_2_%282019%29)) | Those grips are for shooting. Unarmed, the natural carry is the hammer grip below, not a tactical hold. |
| Resident Evil 7 | Ethan's and Mia's lights are hands-free, switching on by themselves. ([TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/Main/HandsFreeHandlamp)) | Not used: our torch is a thing in the hand. |
| Police low-light training | FBI hold (up and away from the body, angled down), neck index (fist against the jaw), Harries (back of the hands together under a gun). ([Guns & Ammo](https://www.gunsandammo.com/editorial/handheld-flashlight-techniques-are-essential-skills-for-personal-defense/247820)) | All are for searching or shooting. Walking a dark street with nothing else in the hand, people use a plain power grip at hip height, beam a few metres ahead. |
| Hand anatomy (power grip) | A cylinder held with force lies diagonally across the palm, from the heel of the hand to the base of the index finger; the fingers wrap it and the thumb closes over them. | `torchGrip.GRIP.oblique` = 50 degrees between the finger line and the barrel; finger curls 62-76 / 78-86 / 38-44 degrees; thumb over the top. |
| Wrist motion (Ryu, Cooney et al., J Hand Surg 1991, [abstract](https://mayoclinic.elsevierpure.com/en/publications/functional-ranges-of-motion-of-the-wrist-joint/)) | Most daily tasks need about 40 degrees of wrist flexion and extension and about 40 degrees of side-to-side movement together. | The wrist is bent 22 degrees toward the little finger and 10 back: enough to bring the diagonal barrel level, inside the everyday range. This is why the forearm never lines up with the torch. |
| Eye, head and hand timing (Smeets, Hayhoe and Ballard, Exp Brain Res 1996, [PDF](https://personal.fbw.vu.nl/~jsmeets/1996/Eye_head_hand-EBR96.pdf)) | Turning toward something, the eyes go first, the head about 10-50 ms later, the hand about 170-240 ms after the eyes. | The first-person hand keeps trailing the view by a spring of about a tenth to a fifth of a second (unchanged), and the wrist now rolls a few degrees into a turn. |

## The pose, first person (`src/player/ViewModel.ts`, `HandRig.bendWrist`)

- Hammer grip, back of the hand turned up and out (forearm turned over about 30 degrees from a handshake), fingers round the barrel near its tail, thumb across the top.
- Wrist bent 25 degrees toward the little finger and 10 back (`GRIP.main.ulnar`, `ext`): the forearm now comes in from the bottom right corner of the screen.
- Resting place moved a little up, out and forward (`ViewModel.REST`), rolled 4 degrees, so the wrist and the start of the forearm show.
- Weight: speeding up leaves the hand slightly behind, stopping carries it on and it settles back with a small overshoot (an under-damped spring, as a held 200 g load does).
- Running: the torch arm pumps with the stride (one swing per two steps), so the light swings instead of floating level.
- Turning: the wrist rolls a few degrees into the turn as the arm sweeps across.

## The pose, third person (`src/player/torchGrip.ts`, `src/hunt/SurvivorFigure.ts`)

- The hand's orientation is built from the aim: barrel along the beam, back of the hand out to the right and 28 degrees up, the same 50 degree diagonal grip.
- The forearm's line follows from a 22 degree ulnar and 10 degree back bend of the wrist; the elbow is placed where that forearm must start to reach the wrist.
- The wrist sits 30 cm in front of the shoulder, 38 cm below it and 7 cm out from the body (in front of the hip, clear of it). Aiming up lifts the arm, aiming down
  is mostly the wrist.
- Fingers and thumb close round the barrel (all three protagonists share the rig, so one set of joint angles fits them all); the torch model sits in the fist.
- Running keeps the old pump with the stride, now with the hand still gripping.
- Tests: `tests/unit/TorchGrip.test.ts` checks the hand frame, the grip angle, that the wrist stays in its everyday range and where the wrist goes.

Screenshots (before and after, first and third person, standing, walking, running, turning and at night): `/mnt/project-files/neverending/screens/torch/` in the project folder.

## The torch system (Ram, Dec 25, after the first fix)

Ram's brief: the beam follows where you look with a slight delay, the torso catches up if you keep looking, procedural arm IK, raised and lowered poses with a smooth
change, a real spotlight, then walk / run / crouch blending and a fear tremble, for every playable character. His reference pictures: a raised hold at shoulder height
(the main one), a relaxed hold beside the leg, a torch lifted high, a sheet of four poses (raised, lowered, crouching, running). Only the posture in them was used.

| Behaviour | How it works here | Why (source) |
|---|---|---|
| Beam trails the view | The arm aims at what the middle of the picture shows, through a critically damped spring (13 rad/s): settled about a fifth of a second after the view. The beam leaves along the torch, so it trails, shakes and drops with the hand. (`PlayerBody`, `FOLLOW`) | Turning to look, the eyes go first, the head 10-50 ms later, the hand 170-240 ms after the eyes ([Smeets et al. 1996](https://personal.fbw.vu.nl/~jsmeets/1996/Eye_head_hand-EBR96.pdf)). |
| Torso catches up | The chest takes 45 % of a look aside (up to 34 degrees, over the three spine joints) on a slower ease (rate 4/s); the feet come round only when the look stays (existing `chase.faceStep`, 55 degrees). | In natural turns the eyes lead, then the head, then the trunk, then the feet ([Land 2004, Exp Brain Res](https://sussex.figshare.com/articles/journal_contribution/The_coordination_of_rotations_of_the_eyes_head_and_trunk_in_saccadic_turns_produced_in_natural_situations/23334146/1)). |
| Arm IK | Two-bone solve from the shoulder to a wanted wrist, elbow down, out and a little back; the hand is then turned on the forearm for the least wrist strain, and if the wrist would need more than 30 degrees beyond its grip-neutral bend the torch gives way toward the forearm. (`torchGrip.solveArm`, `handOnForearm`) | Wrist functional range about 40 degrees each way ([Ryu et al. 1991](https://mayoclinic.elsevierpure.com/en/publications/functional-ranges-of-motion-of-the-wrist-joint/)). |
| Three holds | Lowered (arm nearly straight by the thigh, beam on the ground ahead), carry (hand at the hip, beam ahead), raised (hand by the shoulder, elbow down and out, forearm up on a slant). One `raise` value 0 / 0.5 / 1 blends them, easing at rate 3/s (about 0.4 s). | Ram's references; police training lists raised and lowered carries for searching and moving ([Guns & Ammo](https://www.gunsandammo.com/editorial/handheld-flashlight-techniques-are-essential-skills-for-personal-defense/247820)). |
| When it rises and falls | Raised when you sweep the view, look up, stand to look, or are frightened; carried when you walk on with the view still; lowered after about 12 s of quiet. Held at the shoulder for a minute with nothing happening, it comes down to the hip; a new look round raises it again. (`acting.raiseTarget`) | Holding the arm up at the shoulder tires the shoulder within minutes (sustained shoulder-flexion endurance studies, e.g. [CDC/NIOSH shoulder endurance](https://stacks.cdc.gov/view/cdc/188634)). |
| Walk, fast walk, run | The existing gait, lean and pump carry on: faster walking shortens the reach and steadies the hand, running pumps the arm with the stride with the torch still in the fist and the beam bobbing. | |
| Fear | The torch comes up to the shoulder, the free hand to the chest (existing guard), and an 8-12 Hz shake rides on the slower hand drift. | Enhanced physiological tremor: 8-12 Hz, made larger by fear and adrenaline ([Physiologic tremor](https://en.wikipedia.org/wiki/Physiologic_tremor)). |
| The light | Already a real three.js spotlight with shadows on High and the volumetric haze reading the same light. Its penumbra went from 1.0 to 0.55: a bright centre about 18 degrees across fading to the 41 degree edge. | An ordinary LED torch throws a hotspot inside a dimmer spill; "balanced" beams are 20-60 degrees ([beam patterns](https://goinggear.com/blogs/knowledge-base/flashlight-beam-patterns-explained-choosing-the-right-light-distribution)); ART_DIRECTION asks for a narrow cone with a hotspot. |

Frame cost: a handful of bone aims and a few dozen multiplies per frame for the one figure; no extra lights, passes or allocations.

### What needs animation clips the repo does not have

The characters have no animation clips at all (every movement is procedural, `HumanAnimator`), so these cannot be made convincing from code alone:

- **Crouch and crouch walk** (sneaking, searching under things): a crouched idle, crouch walk forward / back / sideways, enter and exit.
- **Investigation lean**: a lean in toward something with the light held close, and back.
- **Door interaction**: reach, turn the handle, push and pull open, and the torch moved to the other hand and back (the hand-over needs both hands animated together).
- **Startled reaction / flinch**, looking behind.

The three models use Mixamo-style bone names (RightHandIndex1 and so on), so Mixamo clips retarget by name once the `mixamorig:` prefix is stripped. They come as FBX "without skin" at 30 fps, one file each, downloaded with a free Adobe account (which is Ram's to open). The torch layer then sits on top of them as an upper-body layer.

### For the camera work

- The game's torch light is a child of the camera and `PlayerBody.torch()` places it at the torch in the hand every frame. A camera that is moved after that call (an orbit
  camera, a capture tool) carries the light away with it and lights the character's shoulder from the wrong place, so call `torch()` after the camera's final placement.

## First person, the full system (Ram, Dec 25, his first-person spec)

| Behaviour | How it works here | Why (source) |
|---|---|---|
| Composition | The hand and forearm come in from the lower right with the wrist and the start of the forearm showing; the torch runs diagonally toward the middle (`ViewModel.REST` 0.135, -0.10, -0.42, rolled 6 degrees). | Ram's spec; RE7 / Village and most first-person torch games frame it this way. |
| Wrist leads, forearm follows | Of the lag behind a turn and of the look up / down pose, the forearm takes only 45 % (`WRIST_SHARE` 0.55): `HandRig.setForearm` swings the forearm about the wrist each frame while the hand and torch stay put, so the wrist visibly does the aiming instead of the whole arm turning as one piece. | Eyes, then head, then hand (Smeets et al. 1996); the wrist's everyday range (Ryu et al. 1991). |
| Looking up and down | Up: the hand sinks 3.5 cm in the picture and the forearm tips down (the head tips further than the arm follows). Down: it comes up 2 cm and forward 2 cm, the forearm flatter. The beam still goes where you look. (`fpTorch`) | Ram's spec G / H. |
| Idle | Breathing (unchanged) and a physiological tremor of about a tenth of a degree, too small to notice but never frozen. | Physiological tremor is always present at 8-12 Hz and normally invisible ([Physiologic tremor](https://en.wikipedia.org/wiki/Physiologic_tremor)). |
| Walk, fast walk, run, sprint | As before: bob and sway with the steps, scaled with speed; running lowers the arm and pumps it once per two steps; the torch has weight on starting and stopping. | |
| Fear | The tremor grows about ten times (to about a degree), and more again while sprinting frightened (panic); the arm is held closer and a little higher. A sudden jump in fear jolts the hand in toward the body and up with the beam kicking up 5 degrees, the hand stiffens (half the bob), then it settles. Fear comes from the same reading of the hunt as in third person (`PlayerBody.feel`). | Enhanced physiological tremor under fear and adrenaline; the startle reflex pulls the arms in ([Physiologic tremor](https://en.wikipedia.org/wiki/Physiologic_tremor)). |
| Crouch, looking closely | Crouched: the hand 3.5 cm lower and the beam 8 degrees down onto the ground near you. Looking closely: the torch reaches 6 cm toward the thing and the hand steadies (70 % less shake). Both are hooks (`ViewState.crouch`, `inspect`) waiting for the crouch control and an inspect interaction, which the game does not have yet. | Ram's spec F / K. |
| Sleeves | The Survivor's T-shirt leaves the forearm bare. Daren's jacket and the suit's sleeve are fitted to the arm's own skin a few millimetres off it, from just above the wrist to past the edge of the picture, and the suit shows a white shirt cuff. | Ram's spec 6: consistent sleeve, no gap between hand, wrist and sleeve. |
| The beam | From the lens, along the torch (unchanged: `ViewModel.headPos` / `aim`), bright centre with a soft edge, real distance falloff, shadows on High, fog scattering from the volumetric pass. | |

Frame cost: one extra quaternion set on the hand rig and a few dozen multiplies a frame; the sleeve is two open cylinders (56 triangles) in the overlay pass.

### How real the hand can look

`hands_fp.glb` ("First Person hands rigged", David Fischer, CC BY 4.0) is 8,152 triangles for both arms, with no textures at all (one flat skin colour; no colour, normal, roughness or thickness maps) and three bones per finger. It cannot show knuckle creases, tendons, veins, nails or pores, so it cannot reach the RE7 / Village bar however it is posed or lit. What a replacement needs, for that bar:

- a scanned or sculpted forearm and hand, about 20,000 to 40,000 triangles per arm, nails modelled separately;
- 2K to 4K textures: colour, normal (creases, tendons, veins), roughness, and a thickness or subsurface map (the shader already fakes subsurface glow);
- a skeleton with three joints per finger and the thumb, a separate wrist and a forearm twist bone, rest pose with straight fingers;
- right arm to the elbow at least, cut off-screen; a licence that allows use in a game (CC BY or a bought licence, not editorial-only).

Swapping it in is a new `HandSpec` (bone names) in `HandRig.ts`; the grip fit, wrist, sleeves and reactions all work from that.

### Clips still needed in first person

Door interaction (reach with the left hand, turn the handle, push / pull, the torch shifted aside and back), and picking up / inspecting an object, need clips for the left arm, which the first-person rig does not show yet. They are on the same Mixamo list as third person above (the first-person arms use their own rig, so the clips would be retargeted to it by bone name).

## The closed fist (Ram, Dec 25: "the thumb should be above and fingers below")

Ram's correction, with three reference photographs (a first-person hand in a dark warehouse, a side view of a hand pointing a torch, a large torch held from above):
the thumb lies along the top of the barrel, the four fingers wrap underneath, and together they make a closed tube the torch sits in. The wrist runs nearly in
line with the torch, and the lens sticks out past the index finger.

What was wrong: the first-person hand sat on top of the torch with the fingers curling down over it from above (an overhand hold) and the thumb underneath,
and the third-person thumb was tucked out of sight beside the index finger.

What changed:

- **First person** (`ViewModel.GRIP.main`): the hand turns over so the palm is on the barrel's outer side and the fingers go underneath (`dir -1`, palm 10°
  below the side), the thumb along the top. The wrist bends 35° toward the little finger and 30° back, so the forearm runs almost along the torch, within
  5° up and 16° out, as in the references. 35° is the end of the comfortable range of ulnar deviation (Ryu et al. 1991, functional range about 30-40°).
- **The barrel sits in the palm, not on it**: the palm pad is allowed to take the barrel 6 mm deep (`sink`), as soft tissue does under a grip (fingertip
  pulp measurements give several millimetres at grip forces, Serina, Mote & Rempel 1997; the thicker palm pad gives at least as much), and the barrel lies
  toward the heel of the hand (`slide`), where the palm's crease runs in a power grip (Napier 1956).
- **The fingers close round it** (`HandRig.wrapFist`): the old contact fit stopped a finger the moment any part of it touched, which on a slanted barrel left
  the index straight. Now each finger is searched over its knuckle and middle joint (the tip joint follows the middle at 0.6, the coupling measured on real
  fingers, Rijpkema & Girard 1991) for the pose that carries its tip furthest round the barrel with none of its skin more than 1.5 mm inside it.
  Result: middle and ring tips reach the far side of the barrel (about 160-175° round from the palm), the index and little finger about 120°, the thumb on
  top; nothing passes through the torch. It runs once when the hand is built (about 0.1 s in software rendering).
- **Third person**: see "Third person, wrapped onto the torch" below (the first attempt, fixed joint angles, did not look right to Ram).

Honest limits: the first-person model's fingers are long and thin and its palm is flat, so the fist is less chunky than in the photographs, and the
index finger still curls less than the others. A better hand model (see "How real the hand can look") is what closes the rest of the gap.

Pictures: `screens/torch/fist/` in the project files (before and after from five sides in first person and four in third, and the references beside the result).

## Third person, wrapped onto the torch (Ram, Dec 25: "still doesn't suit well")

What was wrong, measured: with the old fixed finger angles the torch's axis ran 5-28 mm from the knuckle joints, so the barrel sat inside the knuckles and the
fingers hung outside it instead of round it. Turning the joints further could not fix that; the barrel was in the wrong place.

How games and grip research do it, and what was taken from each:

- **Conform the fingers to the held object's shape**, rather than playing a fixed pose: VR hand-grab systems close each finger joint by joint until it
  meets the object's collider (Meta Interaction SDK, "Touch Hand Grab": per-joint overlap spheres, fingers conformed to the object's colliders, open-hand
  limits; https://developers.meta.com/horizon/documentation/unity/unity-isdk-touch-hand-grab-interaction/). Here the torch is a known cylinder, so the same
  result is reached exactly: each finger's middle joint, end joint and tip are put on a circle half a finger's thickness outside the barrel, going round the
  way the finger points (`wrapFinger`), and the bones are swung to them. Each phalanx keeps its length; no joint bends past its range (knuckle 90°,
  middle 110°, end 80°, Hume et al. 1990).
- **Seat the handle in the palm first**: in a power grip the handle lies across the palm just short of the knuckles (Napier 1956), so the barrel's axis is
  now placed from the real knuckle joints, one knuckle-to-palm depth plus the barrel's radius below them (`seatBarrel`), and the torch is drawn there.
- **Check the angles against measured fists**: CT measurements of fingers gripping cylinders (Applied Bionics and Biomechanics 2019,
  https://pmc.ncbi.nlm.nih.gov/articles/PMC6339738) give, for a 10 mm and a 60 mm cylinder, knuckle 64-77° and 35-46°, middle joint 93-111° and 33-49°,
  end joint 48-66° and 27-35°. The wrap gives angles inside that band for this 42 mm torch, because they come from the geometry, not a table.
- **The thumb on top**: the study left the thumb out ("its place varies greatly"); Ram's references put it along the top toward the lens, so `layThumb` lays
  its joints on the barrel's upper surface, each as far toward the lens as its own length reaches.
- The torch itself was a 12-sided tube, visibly faceted at this distance; it is now 24-sided.

The first-person hand keeps its own search (`HandRig.wrapFist`), because that model's fingers have no clean joint chain to aim; both now end with the fingers
on the barrel and nothing passing through it.

Pictures: `screens/torch/fist/` (06-09 third person before and after, 12-13 beside the references, 14-15 Daren and the man in the suit, 16 the game camera).
