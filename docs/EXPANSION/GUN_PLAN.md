# A gun late in the story: the plan (2026-12-26)

**Approved by the owner on 2026-12-26, as written: the first option in each of the six choices below (the endings question left for stage 7).**

Owner's question: "How feasible would it be to add a gun as the story progresses?" and then "Write the plan". This is the plan only.
Nothing here is built until the owner says yes. It is written to fit what already exists (stages 1 to 5) and the owner's rules: every
choice backed by references from games, documentaries and online sources, real-life behaviour, assets that match the game's realism, and
only CC0 or CC BY assets in the public repository.

## In short
* **One revolver, found late, almost empty.** A snub-nosed .38 that belonged to the detective who reopened Clara's case in 1994 and never
  came back from the abandoned house (place D). It is found there, at the start of the final pursuit, with **two live rounds and four
  fired cases** in the cylinder. One more round is hidden elsewhere. **Three bullets in the whole game on Normal.**
* **A shot never kills her.** A hit makes her fold for about three seconds and the chainsaw's engine stalls, so she has to pull-start it
  again. Two hits close together make her withdraw for a while, and she comes back angrier. A miss does nothing to her.
* **Every shot costs you.** It is the loudest thing in the game: she hears it from anywhere in the town and comes to it. Indoors it leaves
  you half-deaf for several seconds, and the flash spoils your eyes' adjustment to the dark.
* **It handles like a real gun.** A heavy double-action trigger, aim that shakes with your breathing and fear, a sharp flip on recoil,
  and a slow reload one round at a time with the torch tucked away.
* **No combat system.** No ammo counter, no crosshair by default, no weapon wheel. It is one more tool beside the doors, hiding places,
  thrown things and windows, the way Amnesia: The Bunker treats its one gun.

## What the owner's brief already says
The owner's design document (part 6, "Defensive mechanics") asks for defence without making the player "a combat-oriented superhero":
a "temporary stun ... to create a brief opportunity to escape, not kill the antagonist", "every defensive action must have a cost, risk,
or limitation", "the antagonist should recover and resume hunting", and "avoid introducing an excessive weapon or inventory system". A
single, nearly empty revolver that only stuns fits that; a gun with spare ammunition would not.

## How other games handle a scarce gun against a pursuer who can't be killed

| Game | What the gun does to the pursuer | What we take |
|---|---|---|
| Amnesia: The Bunker (Frictional, 2023) | The only gun in the game, a six-shot revolver found nearly empty; ammunition "so rare" that a reviewer never filled it. A shot stuns the Beast "long enough to maybe escape"; two hits in a row send it back into the walls; creative lead Fredrik Olsson: "pissing it off will only make it more aggressive the next time". Shots are extremely loud, draw the Beast and leave Henri's ears ringing. Reload is "a two-step process": swing the cylinder open, then load one bullet at a time. The gun is "more tool than weapon". | The closest reference, nearly point for point: found nearly empty, a stun and not a kill, two hits make her withdraw, she is angrier after, the noise draws her, deafness, a manual reload. |
| Resident Evil 2 (2019) | Mr. X "can't be killed with any weapon, but you can slow him down". | Shooting buys time and never wins. |
| Resident Evil 3 (2020) | Nemesis "won't stay down for long"; downing him fully drops a supply case. | We do not reward shooting her with loot: the gun must never be worth using for its own sake. |
| Resident Evil Village (2021) | Shooting Lady Dimitrescu "may stagger her for a moment or two"; shooting draws her, so guides advise against firing often. | A short stagger; the shot gives you away. |
| Resident Evil 7 (2017) | Jack Baker falls after several shots to the chest and gets back up. | The stagger reads as real (she folds, recovers), not as a hit counter. |
| Silent Hill 2 (2024 remake) | Pyramid Head can't be killed; damage only shortens the encounter's timer. | Her presence ends because she withdraws, not because she dies. |
| Alien: Isolation (2014) | Guns exist for the human enemies; "any reckless shout, gunshot, light or explosion" can bring the alien. | The gun's noise is the danger. |
| Outlast (2013) | No weapons at all; Red Barrels felt "a no-weapons approach would be a nice challenge", citing Amnesia: The Dark Descent as proof of "how effective a non-combat design can be". | The reason the gun comes only near the end: the first hour stays helpless. |

## How a real revolver behaves (what the feel is built from)
* **Trigger.** Most double-action revolvers pull at about 11 to 12 pounds through a long stroke; the revolver is "easy to shoot but it is
  difficult to shoot well", because the heavy pull drags the sights off target (Shooting Illustrated). Cocking the hammer first
  (single action) gives a short, light pull of a few pounds.
* **A snub-nosed .38.** A very short sight radius, so small aiming errors matter more; "considerably more recoil" than a larger revolver;
  considerable muzzle flash; flash and recoil together slow recovery between shots (Gun Digest, testing a Colt Detective Special). By my
  own arithmetic (a 158 grain bullet at about 230 m/s from a 0.6 kg gun) the free recoil is about 4 m/s and 5 joules, which the wrists
  turn into a sharp upward flip: the plan uses 15 to 20 degrees of muzzle flip, settling in about 0.35 s, to be tuned against reference
  footage.
* **Hitting anything under stress is hard.** The RAND study of New York police shootings (1998 to 2006) found an 18 percent hit rate in
  gunfights and 37 percent at seven yards or closer (via PolitiFact). A frightened civilian with a snub-nose should hit her at a few
  metres and rarely past fifteen.
* **Loudness.** Handguns larger than .22 calibre peak at about 148 to 171 dB at the shooter's ear; a single unprotected shot can cause
  acoustic trauma, and ringing (tinnitus) is the warning sign (review in PMC, 2017). Indoors it is worse, because the walls reflect it.
* **Night vision.** Muzzle flash "can really mess up your low-light vision", more than it gives away your position (Lucky Gunner Lounge).
* **Reloading with loose rounds is slow.** A drill of one shot, six loose rounds loaded and another shot takes a little over 12 seconds
  for a practised shooter with a .38-sized revolver (AllOutdoor). With only one to three rounds to load, and frightened, 4 to 6 s.

## The story: where the gun appears and why
**Recommended: the detective's revolver, found in place D.** The story's evidence (src/story/evidence.ts) already has a cold case in 1994:
Clara Whitmore, her date "D.", Marlowe's. A Colt Detective Special was a common plain-clothes police revolver in that era, which suits a
detective who reopened the case alone. In the abandoned house the killer used (place D, still to be built in stage 7), the player finds
his coat, a notebook whose last entry ends mid-line, and the revolver, with four fired cases and two live rounds in the cylinder. He fired
four times at something that did not fall. The gun is a piece of evidence that also works.

* **When:** it can only be found once the final pursuit has begun (the owner's Act VI: "only after the player has discovered enough of
  the story"), so the first meeting and the whole hunt before it stay helpless, as in Outlast and the first hours of Alien: Isolation.
* **The third round:** a single loose .38 round in a small paper box in one of a few likely places (a kitchen drawer at Marlowe's, the
  detective's coat pocket found elsewhere, a nightstand), chosen per run from a short list, like Amnesia: The Bunker's randomised item
  placement, so that a replay can't just walk to it.
* **Alternatives the owner may prefer:** (a) Clara's father's old revolver in her house (place A), found earlier but empty, with the
  rounds found later: a longer arc, but it puts a gun into the exploration part, which the brief keeps quiet; (b) no story owner at all, a
  gun lying in a random house: simplest, but it tells nothing.

**Does it touch the endings?** Recommended: no. The gun is a survival tool and the three endings stay as planned. One option to consider
later, in stage 7: the Truth ending could ask that the player never shot her, since she is the victim and not the killer. This is the
owner's call.

## What a shot does to her (Hunt.ts)
* **A hit** (a ray from the muzzle against her body; anywhere counts, no headshot bonus): she folds forward and sideways for 2.5 to 3.5 s
  (longer than a door slam's 1.2 to 2.2 s, about as long as Amnesia's stun), using the existing stagger state, and the chainsaw's engine
  stalls when her throttle hand lets go. She has to pull-start it again (one to three pulls of the cord, the existing yank and rev
  events), which costs another second or two and makes a sound the player will learn to dread. Then she goes on from what she knows,
  usually charging, because she now knows exactly where the shot came from.
* **A second hit within 15 s** makes her withdraw: she turns and walks away (the existing leave state) and is gone for longer than an
  ordinary return, like the Beast going back into the walls after two hits.
* **Angrier after a hit** (Olsson's warning): for the rest of the run, each hit shortens her time away and raises how long she keeps
  searching (`returnMin`, `returnMax`, `searchFor`, `patience`), by a little each time.
* **A miss** does nothing to her body, and gives the player away.
* **The noise:** a new sound kind `shot` in `src/gameplay/SoundEvents.ts`, carrying about 400 m (in reality a gunshot carries much further;
  400 m covers the whole streamed town), marked as the player's. She places it with the existing hearing error, which grows with distance
  and walls, so from far away she goes to the right street and from nearby to the right room. Within 25 m she knows exactly.
* **No loot, no score.** Shooting her gives nothing but time.

## Aiming
* **Draw and put away:** the gun is drawn with a key (proposed **1**, or **H**) and put away the same way. Drawn, it is held low and the
  torch moves to the left hand.
* **Aim:** hold the right mouse button. The gun comes up in 0.35 s into a two-handed hold with the torch under it (the Harries hold: the
  backs of the two hands together, the beam along the barrel, as in police low-light training and as Leon and Claire do in the Resident
  Evil 2 remake; already cited in docs/CHARACTER_REALISM/TORCH_GRIP.md). In third person the camera draws in over the shoulder, as in the
  remakes; aiming replaces the right button's "focus" while the gun is out.
* **Sway** comes from the body, built on the tremor model that already moves the torch (src/player/fpTorch.ts): a fine 8 to 12 Hz shake
  that grows with fear, a slow rise and fall with each breath that grows after running and fades as breathing settles (the breath system
  of stage 5a), and a small kick with each heartbeat when the heart is racing. Held still, the aim settles over about a second.
* **The trigger:** pressing fire starts the double-action pull: 0.3 s in which the hammer visibly rises and the aim is dragged a little
  low and to the left (for a right-handed shooter, the classic sign of a jerked heavy trigger). The shot goes where the sights point when
  it breaks. Optional depth: cock the hammer first (a tap of the fire key's partner, proposed the middle mouse button) for a light,
  steadier pull, at the cost of a click she can hear up close.
* **The gun's own spread:** a few centimetres at 7 m, so a steady hand hits what it points at and the misses come from the person.
* **No crosshair by default** (Amnesia, Outlast): the front sight and the torch beam show where it points. An option in Settings could add
  a small dot that closes in as the aim settles, like the Resident Evil 2 remake's reticle.

## Recoil and flash
* **First person:** the hands and gun flip up 15 to 20 degrees and come back in about 0.35 s; the view itself jolts 1 to 2 degrees. No
  second shot for about 0.5 s.
* **The flash** lights the room for one frame (a short-lived point light at the muzzle, so walls and her figure appear for an instant), then
  the eyes' adjustment to the dark is set back: the existing auto-exposure dips and a faint afterimage of the flash lingers for 1.5 to 3 s,
  less when the torch is on or outdoors under street lights.
* **Third person:** the arms take the flip through the same two-bone arm solve that poses the torch arm; the body rocks back slightly.

## Reloading and checking the rounds
* **Reload** (proposed **R**, which already cancels examining; the two never happen at once): thumb the latch, swing the cylinder out to
  the left, tip the muzzle up and push the ejector rod (the empties fall to the floor, a clatter she can hear at a few metres), muzzle
  down, push rounds in one at a time (about 1.2 s each, slower when frightened), swing it shut. The torch is tucked under the left arm
  for the reload, so its beam points wherever the elbow points: the room goes dark where you were looking. It can be stopped at any time;
  the rounds already in stay in.
* **Checking:** a short press of R swings the cylinder out and back: you see the brass of live rounds and the dark primers of fired ones.
  This is the only way to count, as with a real revolver.
* **Animated in code, without paid clips** (the game's movement is procedural; Mixamo files cannot be published here): each step is a
  short sequence of hand targets and finger poses, the way the door reach (src/player/locomotion/DoorReach.ts) and the torch grip
  (src/player/HandRig.ts, two hands, one mirrored) already work. The model is split into frame, cylinder with its crane, hammer, trigger
  and ejector rod so that each can move on its own. Poses come from real reload footage; The Last of Us Part II's revolver reload, in which Ellie "holds the frame and cylinder in place with one hand as she slots in bullets
  with the other", is the game reference for doing it in first person at a human pace.

## Holding it with the torch (first and third person)
* **Lowered (drawn, not aiming):** the gun hangs in the right hand by the thigh, finger along the frame; the torch is in the left hand in
  the existing carry, so walking and searching look as they do now.
* **Aiming:** the Harries hold above. **Opening a door:** the gun stays up and the left hand, with the torch, reaches (the door reach
  already keeps the light hand free in the same way Leon does).
* **Third person:** the survivor figures (src/hunt/SurvivorFigure.ts and the protagonists) use the same three holds; the existing grip code
  says it was written for "a torch in one hand when they are not also holding a gun", so the gun grip is its partner.
* **Hiding, climbing, throwing:** the gun is put away by itself for climbing through a window and for throwing, and can stay in the hand
  in a hiding place (aiming through the gap in a cupboard is allowed, which is a real, frightening choice).

## Sound
Everything goes through the stage 5 sound system (`src/audio`), with its room reverb, walls and distances.
* **The shot:** a close, dry recording for the player, mixed with the room: the existing room reverb gives a small room's slap and a
  hall's tail. Outdoors, the street's echo off the house fronts. Only the player has a gun, so only the player's perspective is needed.
* **After an indoor shot:** the world is muffled (the master bus through a low-pass filter, around 1 kHz, and 10 to 12 dB down) with a
  thin ringing near 4 kHz, fading over 6 to 10 s; outdoors about half as long. Cost: her footsteps and breathing are muffled too, just when
  she comes.
* **The mechanism:** hammer, dry fire on an empty chamber (the click that tells you you're out), cylinder turning, latch and swing-out,
  ejector and empties on wood, tile or concrete (the floor types of stage 5a), rounds pushed in, cylinder shut.
* **Her side:** a hit's grunt and breath (from her existing voice set, stage 5c), the saw's engine stalling and her pulls on the cord.
* **Music:** no new music. The existing tension layer drops to silence for the stun, the way it does when she loses you, then comes back.

## On the screen
* No ammo counter, no crosshair (unless the option is on), no weapon wheel.
* The prompt "Take the revolver" when it is found; it goes into the journal with the detective's notebook.
* The pause card lists "Revolver (.38)" and the loose rounds carried, but not how many are in the cylinder: that is checked by hand.

## Difficulty (src/hunt/difficulty.ts)

| | Easy | Normal | Difficult | Extreme |
|---|---|---|---|---|
| Rounds in the whole game | 5 (2 in the gun, 3 loose) | 3 (2 in the gun, 1 loose) | 2 (in the gun) | 1 (in the gun) |
| Stun from a hit | 3.5 s | 3 s | 2.5 s | 2 s |
| Two hits make her withdraw | within 20 s | within 15 s | within 10 s | no: she never withdraws |
| How far the shot carries | 300 m | 400 m | whole town | whole town |
| Aim sway | less | as described | as described | more |

## Assets and their licences
Only CC0 or CC BY can go into the public repository. Checked on each source page on 2026-12-26.

**The gun model (pick one):**
1. **Recommended: "Detective Special Revolver"** by LonesomeDucky, OpenGameArt, **CC0** (2025): "Low-poly model of a Colt Detective
   Special-like revolver with PBR textures and basic skinning", a .blend file. The right gun for the story, period-correct, blued steel and
   chequered wooden grips that look real in its preview. Its triangle count and texture size are not stated; it will be checked and, if
   needed, its textures sharpened to match the game, as was done for the furniture.
2. **"Service Pistol"** by Mateusz Sadek, **Poly Haven, CC0** (2026): 27,548 polygons, 4K textures, "a worn pistol with realistic metal
   surfaces, two grip variants (wood and blue tape), detachable magazines, and bullets". The most realistic model available and the same
   source as the game's furniture, but a semi-automatic: a magazine reload instead of the revolver's, and a slide that moves.
3. "Revolver Game Asset" by loafbrr_1, OpenGameArt, CC0: comes with its own reload and shot animations and a box of .357 rounds, but a
   stylised, 1K-texture look that would not match the game.
4. "Old Revolver" by Lucian Pavel, OpenGameArt, CC0 (4,000 triangles, 2K): an old European service revolver, older-looking than 1994.
5. "Webley Mark II Revolver" by ulf, OpenGameArt, CC BY 3.0: a 19th-century break-top, wrong for the period.

Not usable: "Colt Police Positive" (CC BY-SA 3.0 and GPL), "Three guns: Nagant, Steyr, Valmet" and "Small Revolver" (CC BY-SA 3.0).
Sketchfab has CC BY revolvers, but this build machine cannot reach Sketchfab's download service.

**Recordings (Freesound, all CC0 on their pages):**

| Use | Sound | Notes |
|---|---|---|
| The shot, close | Nox_Sound, "Weapon_Revolver_Shots_Stereo" (541818) | revolver at 2 m, short concrete reverb, 7 shots, 48 kHz / 24 bit |
| The shot, a .38 | reishugo, "Revolver calibre 38 - dois disparos" (346905) | a police .38 revolver, two shots |
| The shot, a snub | DarkShroom, "snub_nose_357_magnum" (645316); Shark_Anthony, "357 Magnum Revolver Gunshot" (683186) | short-barrel and lightweight revolvers |
| Indoors | chris_81, "gunshot indoors" (388051); acidsnowflake, "Small pistol gunshot indoors" (402789) | a real shot in a medium room; a 9 mm in a small room |
| Through a wall | mahecic, "Pocket Pistol gunshot 2 (Outside of room)" (803497) | the same shot from outside the room |
| Hammer, dry fire | Nox_Sound, "Weapon_Revolver_Hammer_Mono" (540065) and "Weapon_Revolver_DryFire_Mono" (540066); AugustSandberg, "Revolver Dryfire" (508745) | a Ruger GP100 cocked and dry fired, double and single action, 96 kHz |
| Cylinder, reload | Guy_Personface, "Revolver Cylinder Turn" (795318); Dredile, "Clean Revolver Reload" (177863); serøutōnin--deprivəd, "22lr Revolver ejecting bullets from cylinder" (693125) | Dredile asks for credit, which CREDITS.md gives anyway |
| Empties on the floor | GrayJoy, "Brass bullet shell casing drop onto concrete" (210102); GryffDavid, "Bouncing Shell Casings" (318964) | found under Freesound's CC0 filter; each page to be checked before use |

The build machine cannot listen, so as with the music and the other sounds, renders go into the project folder for the owner to judge by
ear before anything is merged.

## Build stages (one branch and pull request each, after approval)
* **G1, the gun in the hands:** the model brought in and split into moving parts; draw, put away, lowered and aimed holds with the torch in
  first and third person; aim sway; no shooting yet. Checked with screenshots in both views, day and night, beside reference pictures.
* **G2, the shot:** the trigger pull, the ray against her and the world, recoil, the flash and its afterimage, empties left in the
  cylinder, dry fire when empty. Checked with unit tests (where a shot goes under sway, what counts as a hit) and screenshots.
* **G3, her side:** the stun with the saw stalling and the restart, the withdrawal on a second hit, angrier after, the `shot` sound in her
  hearing, the difficulty table. Unit tests in tests/unit/Hunt.test.ts and a browser check like the others in tools/hunt (shot near her:
  stunned; shot far off: she goes to it; two hits: she leaves).
* **G4, reload and checking:** the reload steps with the torch tucked, partial reloads, checking the cylinder. Screenshots of each step.
* **G5, sound:** the recordings sorted, cut and normalised into the sound banks, room reverb, the muffled hearing and ringing, the
  mechanism, renders for the owner.
* **G6, in the story:** the detective's things and the revolver placed in place D and the loose round's spots, once stage 7 builds place D;
  until then the gun can be tried from the lab for testing. (Built 2026-12-26: see G6 below; `?gun` still hands it over at the start.)

G1 to G5 do not depend on place D and can be built before stage 7. They change Hunt.ts, the view model, the survivor figures and the sound
banks, so each waits for whatever the other stages have open on those files to merge first, to avoid conflicts.

## G1: the gun in the hands (built 2026-12-26)
* **The model**: "Detective Special Revolver" (LonesomeDucky, OpenGameArt, CC0), converted with Blender's own Python (`tools/assets/revolver.py`):
  the six cartridges split into their own parts under the cylinder's bone, so each can be live, fired or gone, and pushed out by the ejector;
  then `tools/assets/process-revolver.mjs` (textures to JPEG, meshopt): 1.6 MB, 4,604 triangles. Its four bones move about the gun's own
  axes (`src/gun/Revolver.ts`): the hammer back 55 degrees, the trigger 22, the crane out 85 degrees to the left, the cylinder clockwise seen
  from behind, 60 degrees a chamber, as a Colt turns. The grip, the sights, the bore (in line with the top chamber, not the cylinder's axis)
  and the trigger are measured from the skinned mesh itself.
* **The chambers** (`src/gun/cylinder.ts`): found with four fired cases and two live rounds, the next two to come up; a double-action pull
  turns and fires, cocking turns at once; swung out nothing fires; the ejector drops only the fired cases, the live rounds go back by hand;
  loose rounds go into the chamber that comes up soonest.
* **The states** (`src/gun/GunState.ts`): away, drawing (1.05 s: the torch passes to the left hand below the frame, the gun comes out),
  lowered (a low ready), raising (0.35 s), aimed, lowering (0.3 s), putting away (0.95 s). 1 or H draws and puts it away; the right mouse
  button, held, raises it. It lowers by itself, and cannot be raised, while the hands are needed for something else (climbing through a
  window, holding something to throw, examining, in her grip). The finger stays along the frame until the gun is up, then goes onto the
  trigger (the first rule of every firearms course).
* **The aim's wander** (`src/gun/aim.ts`): the 8 - 12 Hz tremor, a slow drift, the breath (from the same breath and heart models the body's
  sounds use, `audio/body/Breathing.ts`, run by the gun so the aim follows the breathing without the sound engine), a kick at each heartbeat,
  the overshoot of a fresh raise that settles in about a second, walking with it up, crouching steadier, and the heavy double-action pull
  dragging low and left (the pull itself comes with G2).
* **First person** (`src/gun/GunView.ts`, `player/ViewModel.ts`): the same rigged hand as the torch's fitted to the grip by contact, the thumb
  down the left side of the frame; the torch in the left hand. Lowered, the gun is at a low ready, bottom right, and the torch is carried by
  the chest. Raised, the rear sight is on the line of sight 0.58 m from the eye (two-handed, arms nearly straight: the isosceles stance) and
  the torch hand goes under the gun hand with its beam on the same point (the Harries hold: "the support wrist goes under the strong wrist and
  bends upward, so the backs of the hands lock together", Shooting Illustrated; "the light moves with the muzzle at all times", American
  Rifleman). Each forearm comes from where its elbow is (`HandRig.aimForearm`), so the arms read as arms and not as sticks.
* **Third person** (`hunt/SurvivorFigure.ts`): the right arm solved to the gun, the hand closed round its grip, the index along the frame;
  the left hand holds the torch, by the chest while the gun is low, under the gun hand when it is up; drawing, both hands meet at the belly
  where the torch changes hands, then the right goes to the hip for the gun. Lowered, the gun stays in front of the body; raised, it goes
  where they look.
* **Testing until the story places it**: `?gun` in the address gives the revolver at the start.
* Fixed on the way: a mirrored hand's wrist (the left hand) could not be turned about its wrist (`HandRig.setForearm`): quaternions cannot
  carry the mirror through, so it is now solved with matrices.
* Checked: unit tests (`tests/unit/Gun.test.ts`, 15: the chambers as found, the Colt's turn, cocking, ejecting and loading; the states, the
  busy hands, a raise let go halfway; the wander's size with fear, breath and crouching, the settle, the trigger's drag) and in a browser
  (`node tools/gun/hold-check.mjs`: drawn, lowered, raised with the front sight 0.2 degrees off the middle, third person lowered and raised,
  put away; pictures saved).
* References added: "Flashlight Shooting Techniques" (Shooting Illustrated, 2011): https://www.shootingillustrated.com/articles/2011/2/9/flashlight-shooting-techniques/ ;
  "Basic Flashlight Techniques" (American Rifleman): https://www.americanrifleman.org/content/basic-flashlight-techniques/ ; Era et al. 1996,
  "Postural stability and skilled performance", https://pubmed.ncbi.nlm.nih.gov/8850636/

## G2: the shot (built 2026-12-26)
* **The trigger** (`src/gun/GunHost.ts`, `TRIGGER`): the left button, held with the gun up, pulls the double-action trigger through its stroke in
  0.3 s; the hammer rises and the cylinder turns with it, locking at three quarters of the stroke, and the hammer falls at the end. Let go early
  and the trigger goes forward with the cylinder left where it got; let go after it locked and the cylinder has turned one chamber with nothing
  fired, as a "staged" double-action trigger does on a real Colt. The middle button thumbs the hammer back (the turn is done at once, and the
  trigger comes back most of its travel by itself, as on the real gun); a short 0.08 s pull then fires it with a fifth of the drag. The hammer
  is eased down by itself when the gun is put away. After the hammer falls the trigger stays back until the button is let go, and there is no
  second pull for half a second (the gun has to come back down from its flip). In third person the middle button no longer recentres the
  camera while the gun is in the hand.
* **Where it goes** (`src/gun/shot.ts`): from the eye along the view, turned by the aim's wander at the instant the hammer fell (as much of it
  as the view draws: half with the camera's sway turned off in Settings), plus the gun's own 1.5 mrad. It stops at the first wall, house,
  door, tree, pole or car (over a low fence, a car's roof or a porch's steps it passes; through a bush or a hedge it passes), at the ground,
  or at her: a standing cylinder 0.48 m across and her height, split into head, body and legs for G3. A .38 Special leaves a 2-inch barrel
  at about 230 m/s and drops a few millimetres over a street's length, so the path is straight. Every wall stops it: she is never hit
  through one by luck.
* **Recoil**: the gun flips up 17 degrees and back 3 cm, peaking 60 ms after the shot and back down in about a third of a second
  (t/T e^(1-t/T)), the torch with it (the two hands are pressed together in the Harries hold, so the beam jumps up and comes back); the view
  jolts 1.6 degrees up and a little to one side (less with "impacts" turned down).
* **The flash** (`src/gun/MuzzleFlash.ts`): drawn for the shot's frame and faintly the next, an orange-yellow ball with ragged tongues at the
  muzzle and a thin sheet out of each side of the cylinder gap (drawn on a canvas, three shapes turned at random); a warm light into the
  street for that frame (made with the gun and kept at zero between shots, so the scene's shaders are built once), pulled back off a wall
  the gun is pressed against; a small light on the hands. Then the eyes: the exposure is set back up to 1.4 EV in full dark, recovering
  with a 0.85 s time constant, and an afterimage hangs where the flash was on the screen, yellow-white fading through pink to violet (a
  positive afterimage's "flight of colours"), for 1.5 to 3 s, shorter and fainter with the torch on or in daylight. References: police
  low-light firearms training ("muzzle flash will destroy your night vision"); the plan's 1.5 to 3 s.
* **The empties** stay in the cylinder (darkened cases) until G4's reload; a pull on a fired case or an empty chamber clicks.
* **Checked**: `tests/unit/GunShot.test.ts` (the direction, what counts as a hit and which part, walls and low fences, the ground, hit rates
  under a frightened person's sway at 5 and 15 m, the recoil's shape, the trigger: timing, staging, cocking, no fire when lowered or busy,
  the flash's frames) and `tools/gun/shot-check.mjs` in a browser at night: a shot at her chest from six metres hits her body; three frames
  on the flip is near its top and the flash's light is gone; the afterimage fades over two and a half seconds; the next round at the ground
  stops on it; the third pull clicks with six fired cases in the cylinder; third person fires with the flash at the figure's muzzle.
  Pictures in the project folder, `neverending/screens/gun/g2`.
* **For G3**: `PlayMode.onShot(shot, outcome)` is called each time the hammer falls (outcome null for a click).

## G3: her side (built 2026-12-26)
* **A hit** (`Hunt.shot`, called by `src/hunt/HuntHost.ts` from `PlayMode.onShot` when the shot stopped on her; anywhere on her counts the
  same): she folds lower and longer than a door's blow (the stagger state, deeper and twisted), for `shotStun` s with half a second either way
  (3 s on Normal), gives a cry of pain (her existing `her_pain` recordings), and the saw stalls: the revs fall away in about 0.7 s with a cough
  or two, as an engine does when the throttle is let go under load. She knows exactly where the shot came from (the flash). Then she pulls the
  cord one to three times (the existing start's yanks, catch and revs, the first pulls skipped) and, with the saw going, charges if she can see
  them or is within 25 m, otherwise searches from where the shot came from.
* **A second hit within 15 s** (`withdrawWithin`, by difficulty: 20, 15, 10, never on Extreme) and she withdraws: when the stagger ends she
  walks away with the saw dead in her hand, to a free spot 20 to 40 m off on her side (not past the player, as the ordinary way out to a
  spawn point can be), and nothing turns her back this time; she stays away `withdrawAway` (1.8) times an ordinary absence.
* **Angrier** (`anger`, `angerK`): each hit, up to four, makes her 12 percent less patient before charging, 12 percent longer searching and
  12 percent sooner back, for the rest of the run (a death and retry keeps it; a new run forgets it).
* **The noise** (`src/gameplay/SoundEvents.ts`): a new kind `shot` carrying 400 m on Normal (300 on Easy, 1200, the whole town, on
  Difficult and Extreme, through `SoundEvents.carryOver` set from the difficulty), and through walls far better than other sounds (each wall
  leaves 70 percent of its reach, against 32 percent: a wall takes about 35 dB off a 155 dB shot, which is still loud). Within 25 m she
  places it exactly; further off with the hearing error that grows with distance and walls. A shot heard while she is away (once met) brings
  her back within 6 s. A dry click and the hammer thumbed back are a new kind `click`, heard two or three metres off.
* **Difficulty** (`src/hunt/difficulty.ts`): her side in each level's `tune` (`shotStun`, `withdrawWithin`, `shotCarry`); the gun's side in
  `GUN_BY_LEVEL` (rounds in the gun and loose, as the table above; the aim's wander 0.8 on Easy, 1.2 on Extreme).
* **Checked**: `tests/unit/Hunt.test.ts` (the stun, the stall and the pull-start, the withdrawal and its longer absence, two hits far apart,
  Extreme, anger and what forgets it, a shot while she is away) and `tests/unit/GunShot.test.ts` (the shot's reach in the open and through
  walls, the click, the difficulty values); `tools/hunt/gun-check.mjs` in a browser at night: she comes with the saw running; the shot hits
  her at 9 m, she folds and the saw dies; she pulls the cord and comes on; the second hit sends her walking away with the saw dead; she is
  gone for 69 s; a shot then brings her back within 6 s. Pictures in the project folder, `neverending/screens/gun/g3`.

## G4: checking and reloading (built 2026-12-26)
* **The steps** (`src/gun/reload.ts`): with the gun lowered in the hand, a short press of R checks: the cylinder is swung out by the torch hand
  (its light thrown past the open cylinder onto the chambers), tipped toward the face for 0.85 s, and shut; nothing changes in it. Held past
  0.35 s, when there is anything to do (fired cases, or a loose round and room), the check becomes a reload: the torch goes under the left
  arm (its beam now where the elbow points, down and to the left: the room goes dark where you were looking), the muzzle up and the left
  thumb on the ejector rod knocks the fired cases out at the top of its stroke (the live rounds are pushed out with them and go back in),
  the muzzle down and each loose round taken from the coat pocket and pushed into the chamber that comes under the hammer soonest
  (0.55 s to fetch, 0.65 s to push home: the plan's 1.2 s each, up to 60 percent slower at full fear), the cylinder shut with the palm and
  the torch back into the hand. Pressing R again, raising the gun, putting it away or the hands being needed stops it: the hand finishes
  what it is doing, the cylinder is shut, and the rounds already in stay in. Nothing fires while the cylinder is open; the hammer cannot be
  cocked during it, and a cocked gun cannot be opened.
* **The hands** (`src/gun/reloadPose.ts`, the same for both views, in the gun's own frame): the gun is brought in front of the chest and
  turned for each step (opening and shutting: muzzle a little down, the open side tipped 22 to 28 degrees toward the face; the ejector:
  muzzle up 50 degrees; loading: muzzle down 12 degrees, tipped 32); the free left hand (the same rigged hand, open) goes from the pocket
  to under the cylinder, to the rod (cupped, thumb out), to the pocket and back with a round between thumb and fingers, up behind the
  chamber and thumbs it in, then flat against the cylinder's side to shut it. The places come from reload footage of a Colt Detective
  Special and The Last of Us Part II's revolver reload (one hand holds the frame and cylinder, the other slots the rounds, at a human pace).
  First person: `ViewModel.poseReload`, the wrists allowed to bend further during it; third person: `SurvivorFigure.poseGun`, the left arm
  solved to the free hand, the torch under the arm, the pocket at the left hip.
* **The cases**: knocked out at the rod's stroke, they fall to the floor: a light clatter in the street's sound record (`fall`, a few
  metres). Their own recording comes with G5.
* **Rounds by difficulty** (`GUN_BY_LEVEL`): `?gun` now hands over the found gun and the loose rounds of the difficulty (one on Normal), so the
  reload can be tried until the story places them (G6).
* **Checked**: `tests/unit/GunReload.test.ts` (a check changes nothing; a reload empties the cases and loads the round with the live ones
  kept; about 1.2 s a round, slower frightened; stopped part way the rounds in stay in and it is shut; nothing to do makes it only a check;
  only lowered, no firing while open, raising stops it) and `tools/gun/reload-check.mjs` in a browser at night, first and third person,
  with a picture of each step in the project folder, `neverending/screens/gun/g4`.
* **Not yet**: the cases are not drawn falling (they leave the chambers at the rod's stroke); fingers are shaped by set curls, not fitted by
  contact as on the grip and the torch.

## G5: the gun's sounds (built 2026-12-26)
* **The recordings** (`tools/assets/sfx.json`, the `gun_` banks; all CC0 from Freesound, licence read on each page on 2026-12-26; credits in
  `assets/manifest.json` and `assets/CREDITS.md`): the shot from four revolver recordings (Nox_Sound's revolver shots, reishugo's .38, Shark_Anthony's
  and DarkShroom's snub .357), 11 takes; a room's shot from chris_81's and acidsnowflake's indoor recordings; the hammer (Nox_Sound), dry fire
  (Nox_Sound, AugustSandberg, 29 takes), the cylinder and a round going in (Guy_Personface, Dredile), the ejector (seroutonin) and brass on a
  hard floor (GrayJoy, GryffDavid, 30 takes). Cut into single sounds at their onsets and levelled by `node tools/assets/sfx.mjs gun_shot ...`
  (which now fetches only the named banks' sources). The plan's "through a wall" recording is left out: only the player has a gun.
* **Played** (`src/audio/GunSound.ts`, wired in `src/hunt/HuntHost.ts`): the shot dry and into the reverb of where the listener is (the room's
  or the street's), with a recorded room shot laid under it indoors; the click on a fired case or an empty chamber; the hammer thumbed back;
  the cylinder opened and shut and each round pushed home; the ejector and the cases landing a moment later, duller on grass or carpet.
* **The ears** (`AudioEngine.deafen`): straight after a shot the whole mix goes through a low-pass at about 1 kHz and 11 dB down, held for a
  quarter of the time and then opening, with a faint ringing near 4 kHz fading with it: 8 s indoors, 4 s and half as deep outdoors (a .38 at
  the ear is 155 to 160 dB, past the ear's own protection; the muffled, ringing aftermath is what shooters describe as a temporary
  threshold shift, most of it above 2 kHz). Her feet and breath are muffled with everything else.
* **Checked**: `tools/audio/gun-render.mjs` renders the scenes in `src/audio/gun/gunOffline.ts` through the live engine: no clipping; the shot
  20 dB or more over the street's bed; indoors the bed 4 dB under where it was two seconds on and back by 11 s; the clicks, the mechanism
  and the cases heard, the reload never louder than -19 dB. **The renders are for the owner's ears** (the build machine cannot listen), in
  the project folder, `neverending/audio/gun`: `shot_on_the_street`, `shot_in_a_room` (her steps going past after the shot, muffled),
  `two_shots_then_empty`, `cock_and_fire`, `check_then_reload`.

## G6: in the story (built 2026-12-26)
* **Where it lies** (`src/story/evidence.ts` GEAR, `src/story/Story.ts`): in the empty house he rented (place D, stage 7a), on the same table as
  the detective's page, put down with its grip over the page's edge (one item to the furnisher, `D.detective+D.revolver`, laid side by side),
  lying on its left side as a revolver set down does, hammer down, the chambers as he left them (`Cylinder.found`, the difficulty's live
  rounds). It is the player's own model (`revolver.glb`), a separate copy taking the house's fog. The prompt is "Take the revolver"; taking
  it is the game's examine (it comes up to the eye and turns, RE7's way), then keep. It goes in the journal and counts toward nothing (the
  endings read only the evidence).
* **Taking it** (`src/story/StoryHost.ts`, `LabApp.armGun`): the model is loaded into the hands and onto the figure then, not at the start,
  and the gun is given as found ("Kept: the revolver. 1 or H to draw it"). What is in it and in the coat (the six chambers, the one under the
  hammer, the loose rounds) is kept in the story's save (`StoryState.gun`) whenever it changes, so a later visit gets the gun back as it was
  put away: a reload cannot refill it.
* **The last round** (the plan's "one more round hidden elsewhere"): a printed board box of .38 Special (`paper.ts cartridgeBox`, unbranded,
  "Hollis" in pen on its bottom), left in one of the plan's places, chosen once per city and kept (`ROUNDS_SPOTS`: Marlowe's back rooms or a
  back room of place D; Amnesia: The Bunker's randomised placement). It holds the difficulty's loose rounds (three on Easy, one on Normal)
  and is not left at all on Difficult and Extreme. Found before the gun, its rounds wait in the coat.
* **When:** only once the final pursuit has begun (`story/FinalPursuit.ts`, the story event `final.pursuit`: a major piece of place D found
  after most of her night is pieced together). Until then its place on the table beside the page is kept empty (the furnisher still lays
  out the pair, `Story.placed` holds the gun back); when the pursuit begins, often with the page in the player's hands, it is put there
  (`Story.reveal`, on `onFinalPursuit`), as she is called. The box of rounds waits for the pursuit the same way.
* **Checked**: `tests/unit/GunStory.test.ts` (gear never counted; the pair as one item, the gun alone once the page is taken, gone once
  taken and on the next visit; the box only where it was chosen; the gun's place kept empty until the final pursuit and filled once when it begins; the kept gun and damaged records; the save and restore round trip; the pair
  placed with the rest in each house plan) and `tools/gun/story-check.mjs` in a browser at night and at dusk: the page alone before the final pursuit, then the revolver 0.17 m from the
  page on the same surface, offered as "Take the revolver", examined and kept with two live and four fired, in the journal and kept, drawn in
  the house; the box found where the story left it and one round in the coat. Pictures in the project folder, `neverending/screens/gun/g6`.
* **The pause card** (`ui/PauseMenu.ts setCarried`, from `PlayMode.syncMenu`): once the gun is carried, a line under the title, "Carried:
  Revolver (.38), one loose round", with "What is in the cylinder you only know by opening it (R)" under it: never the chambers. The
  controls list has the gun's keys (1 or H, the right button held, the left to fire, the middle to cock, R to check and hold R to reload).

## Choices for the owner
1. The revolver (recommended, the detective's Colt Detective Special look) or Poly Haven's semi-automatic pistol (the best-looking model).
2. Where it comes from: the detective in place D (recommended), Clara's father in her house, or no story at all.
3. How many rounds: 3 on Normal as in the table, or another number.
4. Whether two hits close together make her withdraw for a while.
5. No crosshair (recommended) or the optional settling dot.
6. Whether shooting her should matter to the endings (recommended: not now; decide in stage 7).

## Sources
* PC Gamer, "12 takeaways after an hour with the next Amnesia game, which contains exactly one gun": https://www.pcgamer.com/12-takeaways-after-an-hour-with-the-next-amnesia-game-which-contains-exactly-one-gun
* Amnesia wiki, "Gun (The Bunker)": https://amnesia.fandom.com/wiki/Gun_(The_Bunker)
* Game Developer, "A design examination on Resident Evil 2 Remake": https://www.gamedeveloper.com/design/a-design-examination-on-resident-evil-2-remake
* TheGamer, "Resident Evil 3: Nemesis drops": https://www.thegamer.com/resident-evil-3-nemesis-drops/
* Push Square, "Resident Evil Village: can you kill Lady Dimitrescu?": https://pushsquare.com/guides/resident-evil-village-can-you-kill-lady-dimitrescu
* GameSpot, "New Resident Evil 7 gameplay video shows an immortal enemy": https://www.gamespot.com/articles/new-resident-evil-7-gameplay-video-shows-an-immort/1100-6444811/
* GamesRadar, "How to beat Pyramid Head in Silent Hill 2 Remake": https://www.gamesradar.com/games/survival-horror/silent-hill-2-remake-pyramid-head-boss-fight
* GamesRadar, "Alien: Isolation: how guns and human enemies make it far, far scarier": https://www.gamesradar.com/uk/alien-isolation-how-guns-and-human-enemies-make-it-far-far-scarier
* XXL, "Philippe Morin wants players to suffer in Red Barrels' new survival horror video game": https://www.xxlmag.com/new-survival-horror-video-game-red-barrels-weapons-free/
* GamesRadar, "The Last of Us 2 animator shows off intricate reload animations": https://www.gamesradar.com/the-last-of-us-2-animator-shows-off-intricate-reload-animations-you-may-have-missed
* Shooting Illustrated, "Mastering the double-action revolver": https://www.shootingillustrated.com/articles/2019/10/18/mastering-the-double-action-revolver
* Gun Digest, "Shooting the snubnose revolver": https://gundigest.com/article/shooting-the-snubnose-revolver
* AllOutdoor, "Reloading with loose rounds: revolver vs pistol": https://www.alloutdoor.com/?p=395004
* PolitiFact, on the RAND study of NYPD shootings and other hit rates: https://politifact.com/factchecks/2018/may/25/shannon-watts/do-more-7-10-police-bullets-miss-their-mark-gun-co/
* "Firearm noise and hearing", PMC (2017): https://pmc.ncbi.nlm.nih.gov/articles/PMC5634813
* Lucky Gunner Lounge, "Muzzle flash": https://www.luckygunner.com/lounge/muzzle-flash/
* Guns & Ammo, handheld flashlight techniques (the Harries hold), already cited in docs/CHARACTER_REALISM/TORCH_GRIP.md
* Model pages: https://opengameart.org/content/detective-special-revolver, https://polyhaven.com/a/service_pistol,
  https://opengameart.org/content/revolver-game-asset, https://opengameart.org/content/old-revolver,
  https://opengameart.org/content/webley-mark-ii-revolver
* Sound pages: https://freesound.org/s/541818, https://freesound.org/s/346905, https://freesound.org/s/645316, https://freesound.org/s/683186,
  https://freesound.org/s/388051, https://freesound.org/s/402789, https://freesound.org/s/803497, https://freesound.org/s/540065,
  https://freesound.org/s/540066, https://freesound.org/s/508745, https://freesound.org/s/795318, https://freesound.org/s/177863,
  https://freesound.org/s/693125, https://freesound.org/s/210102, https://freesound.org/s/318964
