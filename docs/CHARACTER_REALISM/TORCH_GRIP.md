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
