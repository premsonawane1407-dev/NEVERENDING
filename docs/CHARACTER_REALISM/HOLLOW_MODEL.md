# The Hollow: model, movement, hunt and sound

> The brief is `docs/PREPRODUCTION/HOLLOW_CONCEPT.md` (and DECISIONS.md section 4). This page says what was built from it, why each choice was made and where it lives.
> The owner's ask (2026-12-26): *"Get a perfect model for hollownan and find a way to integrate it in the game. No more other antagonist in the selection."*

## 1. Where he is in the game
* **The Antagonists studio** (main menu): only the Huntress and the Hollow. The two "Unknown, coming soon" places are gone (`src/gallery/roster.ts`).
  His poses there: *Watching you*, *Stalking*, *Hunting*, *When you look* (the pause) and *Reaching*.
* **Who hunts you** is chosen there: the new **Choose** button (it reads **Hunts you** on the one chosen) sets `Settings.play.antagonist`.
  A New Game then runs with that hunter; Continue keeps the hunter the run was saved with (`SavedRun.antagonist`).
* **His night**: the same town, the same lit house to reach, the same hiding places, doors, throws and revolver, his own street sightings
  (far off in the fog, at a window, round a corner; never the weeping woman). **Her story does not run in his night**: no quiet, no first meeting,
  no final pursuit, no journal (`StoryController.off`); it is hers, and it waits for her runs. This answers the open question of his role in the Dec 24 to-do
  ("a second antagonist, or a replacement"): a second antagonist, chosen per game.
* **A face picture of the player's own**: in the studio he can be given a cardboard box over his head with their picture taped on it (kept only in their browser): see `HOLLOW_FACE.md`.
* For trying it: `?antagonist=hollow` (with `?hunt=now` he comes within seconds). Check: `node tools/hunt/hollow-check.mjs`.

## 2. The model (`public/assets/characters/hollow.glb`, built by `node tools/characters/hollow.mjs`)
**Source: the MakeHuman base mesh, its shape targets and its default skin weights, all CC0** ("Targets, proxies and the base mesh are considered graphical
assets, covered by CC0": [MakeHuman licence FAQ](https://static.makehumancommunity.org/oldsite/faq/what_changed_regarding_the_license_in_2020.html)).
It is fetched by the build from the MakeHuman repository into `.cache/makehuman/` (sha256 of each file in `captures/char/hollow.sources.json`).

Why not a downloaded creature: Sketchfab cannot be reached from the build machine and its downloads need an account; the tall thin creatures that are
free to redistribute are mostly copies of existing characters (Slender Man, Siren Head, the Rake), which the brief forbids. A human base reshaped by
code is original, CC0, and keeps real human anatomy under the skin, which is where his wrongness has to come from (section 5, Mori).

What the code does (`tools/characters/hollow-mesh.mjs`):
1. thins the base with MakeHuman's own target (young male, least muscle, least fat);
2. moves every bone onto the concept's skeleton (2.65 m, T-pose, shoulders 0.34 m, left arm 1.75 m and right 1.62 m, palm 0.12 m and fingers
   about 0.2 m, neck 0.20 m, thigh 0.68 / shin 0.69 m) and thins each limb across its axis; the trunk is one smooth field (hips to neck), so
   nothing folds where the ribs meet the belly; the belly falls in under the ribs;
3. draws the whole head onto a tall faceless skull shape (no eyes, nose, mouth or ears), relaxed over it so the eye sockets and lips that fold
   onto it untangle; one faint recess on the lower face, off the middle;
4. sets the skull 3 cm off where the neck enters and turns it 8 degrees (trait 4); presses the chest cavity in below the collar bones (trait 1:
   0.26 x 0.14 m, 7.5 cm deep, ribs arching round it in the bake); smooths away nipples and sex;
5. one Catmull-Clark subdivision; LOD0 44 k, LOD1 7 k, LOD2 1.7 k triangles (meshoptimizer), skinned to the game's bone names (world-aligned joints, as the Huntress's).

**The skin** (`tools/characters/hollow-skin.mjs`) is baked from code at 2048 px: base colour, tangent-space normal and roughness. Every texel is a point
on the body, so nothing breaks at the uv seams. Ash-grey, dry and matte (roughness ~0.76), lighter on bone and darker in the hollows, mottled, with dust
in the creases and grime toward the hands and feet; the bones under the skin are drawn into the normal map: ten ribs sloping down to the front (as
real ribs do) and standing out most beside the cavity, the collar bones, the spine's knuckles, the hip crests, knees, elbows, knuckles, the skull.
The cavity's inside is matte near-black, no glow. References for skin on bone: cachexia / anorexia anatomy photographs in medical teaching (the costal
margin over a hollow belly, the iliac crests, the clavicles), and Javier Botet's creature suits (below).

## 3. How he moves (`src/characters/animation/HollowPose.ts`, `HOLLOW` style in `HumanAnimator.ts`, `stride` and `tempo` in `Gait.ts`)
| Brief | Built | Reference |
|---|---|---|
| Observing: completely still, a head tilt now and then | no breath, no sway; a sudden tilt every 6-15 s (4-8 degrees, settled in 0.6-1.2 s); now and then the fingers of one hand curl slowly | Javier Botet's Mama and the Crooked Man: stillness broken by one small wrong movement ([Slashfilm on Botet](https://www.slashfilm.com/1362324/disease-javier-botet-lives-with-became-acting-superpower/), [Dread Central, Mama movement test](https://www.dreadcentral.com/wanna-see-something-really-scary/236236/wanna-see-something-really-scary-mama-movement-test/)) |
| Stalking: slow, testing steps, irregular cadence, left stride longer, no counter-rotation, head locked on you | 1.1 m/s; each step up to a third quicker or slower than the last (`tempo` 0.33, the animator now applies it); the limp model with the right leg "bad", so the left steps are longer; pelvis and shoulder turn almost nil; the head keeps its target while the body moves under it | It Follows (2014): a walker who never runs is frightening by being relentless ([BFI review](https://www.bfi.org.uk/sight-and-sound/reviews/film-week-it-follows)); butoh's slow, held, "wrong" body ([Butoh](https://en.wikipedia.org/wiki/Butoh)) |
| A body this size | his stride scales with his legs (1.37 m against an adult's ~0.85 m): `stride` 1.6, so his walk is long, slow steps, not a human's quick ones (Froude scaling: the same gait at the same speed per leg length) | |
| Joints bent the wrong way | elbows locked 10-20 degrees past straight, knees ~10 degrees back while he stands (they straighten as he walks, where a knee that bent backwards would trip him) | Bonnie Morgan's Samara (The Ring Two, Rings): a contortionist's real joints, no CGI ([Slashfilm](https://slashfilm.com/706358/the-most-haunting-scene-in-the-ring-two-didnt-need-any-cgi), [Bloody Disgusting interview](https://bloody-disgusting.com/interviews/3404760/meet-contortionist-bringing-samara-back-life-rings/)) |
| Head misaligned with the neck | the skull built 3 cm off and 8 degrees turned, and held rolled 15 degrees to his right and pitched 8 degrees down | |
| Hunting: leaning in, speed in bursts | the run leans 30 degrees, the long arms trail; his speed pulses at 2.5 Hz between 0.72 and 1.22 of 3.5 m/s | |
| Attack: the long arm first, the last ~3 m in ~0.25 s | the left arm comes up and forward first; the lunge closes at 11 m/s; one grab is the end (a capture, not cuts) | |

**Why movement matters more than the mesh:** Mori's uncanny valley paper: movement "changes the shape of the uncanny valley graph by amplifying the
peaks and valleys" ([IEEE Spectrum translation](https://spectrum.ieee.org/the-uncanny-valley)). A near-human body that moves slightly wrong is
worse than a monster: that is why his body is human anatomy and his wrongness is in the proportions, joints and timing.

## 4. How he hunts (`src/hunt/hollow.ts`, `Hunt.ts`)
The same senses, memory, search and hiding checks as hers (Perception.ts), and the director's hint rather than the player's exact place (Alien:
Isolation, [The Perfect Organism: The AI of Alien: Isolation](https://www.gamedeveloper.com/design/the-perfect-organism-the-ai-of-alien-isolation)). What is his:
* **No saw**: nothing to start, nothing that revs; the saw's events are never raised (checked in tests).
* **The Unnatural Pause**: only while he stalks, never in a chase. Looked at, he may stop dead and stay so while you look; look away and he goes on.
  A 20-40 s cooldown and a 35 % chance to let an eligible moment pass keep it unpredictable; it lasts 2-6 s at most, and **stared at to the end within
  12 m he breaks it and comes**, so staring is never a safe place (the brief's stare-lock rule). References: SCP-173 and SCP - Containment Breach
  (moves only when unseen: [SCP - Containment Breach](https://en.wikipedia.org/wiki/SCP_%E2%80%93_Containment_Breach)); the Weeping Angels; Amnesia's
  "do not look at it" ([Game Developer, Amnesia's sanity meter](https://www.gamedeveloper.com/design/game-design-deep-dive-i-amnesia-i-s-sanity-meter-)).
  The difference is deliberate (the brief: no statue gimmick as the core): he is not frozen by your look, he *chooses* to stop under it, sometimes.
* **Difficulty**: his speeds keep each difficulty's share of Normal; his grab is always one.

## 5. How he sounds (`src/audio/hollow/HollowSound.ts`)
No voice, no breath (the brief). He is announced by:
* **The street going quiet round him**: its ambience falls to under a fifth as he comes within 5 m (from 30 m). Real woods do this: within ten seconds
  of a goshawk's call, birdsong drops across the landscape and stays low ([Earth.com on the Cornell study in Ecology](https://www.earth.com/animals/forest-birds-stop-singing-instantly-when-danger-is-nearby/)).
  When he holds still under your eyes, the score holds still too.
* **Dry joint cracks**, built in code (so no licence at all): a click of a few milliseconds through a resonant band, with a short knock of bone. A joint's
  crack is the sudden forming of a gas cavity as its surfaces pull apart ([Kawchuk et al., PLOS ONE 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4398549)).
  More of them as he moves faster; one when he stops dead; none while he holds; a burst as he lunges and takes you.
* **His bare feet**: the same recordings as hers (CC0 / CC BY, credited), slowed for a heavier body, faint, and **wrongly timed**: each lands a
  little after the foot does, by a different amount, and now and then the weight comes down twice.

## 6. Checks
* `tests/unit/Hollow.test.ts`: no saw events; the pause (stops dead under the eyes, goes on when looked away from); no stare-lock; the cooldown and skip; the speed pulses; one grab; difficulty scaling.
* `tools/hunt/hollow-check.mjs` (browser): his run, his model on the stage, the pause, the grab; stills of him at 24, 12, 8 and 4 m, paused, reaching, taking you.

## 6b. Polish (2026-12-27, owner: night lighting, the head's dent, less made by code up close)
What was wrong, seen in the street at night and dusk (`?char=hollow`, 1.6 / 3 / 6 m, torch on) and in the rig viewer, and what changed:
* **He broke into shards when loaded as a plain character** (`?char=hollow`, the street look-dev tools): the soft-tissue correctives, fitted to human
  bodies, were still built for him there. `CharacterModel` now leaves them off for his material (`hollow`), however he is loaded.
* **The dent on his face** was the concept's "one very subtle dark recess" pressed into the mesh as a narrow pit. It is now a tone only (the bake's face
  mask darkens a wide, shallow patch where a mouth would be), as the concept asks ("dark recess", no mouth). A crease across the face at eye height came
  from hard switches in the skull's shape (`skullRadius`: crown/jaw height, front/back depth); they are eased, and the subdivided head is put back onto the
  skull so the old eye sockets' denser quads no longer show as a band.
* **His hips read as a skirt.** Emaciated bodies narrow under the ribs: the costal margin stands over a fallen-in (scaphoid) belly and the pelvis is bone
  under skin, with a gap between the thighs (anatomy references: the costal margin and linea alba in Gray's Anatomy (1918, public domain) plates of the
  abdominal wall; Javier Botet's builds for *Mama* and *REC*, whose effect is limbs that read one by one). The trunk field's waist and pelvis are
  narrower (`TRUNK` Hips 0.5 to 0.42, Spine 0.43 to 0.33), the groin's leftover volume is pressed back to the lower belly line and smoothed, the feet are
  shorter (the toe tip 0.225 m ahead of the ankle, from 0.27), and his stance is wider with the arms hung a little off the body (`HOLLOW` stance 0.035,
  armDrop 81), so legs and arms read apart at every distance.
* **The skin was flat up close.** Real-time character artists build skin from a curvature (cavity) map as much as from detail: folds dark and dusty,
  edges over bone catching light (the standard "curvature" and "cavity" bakes of Substance Painter / Marmoset Toolbag). The build now measures the
  mesh's curvature at two scales and the bake darkens the big folds (armpits, the fork of the legs, under the ribs) and the small ones, lightens what
  stands out, and makes the folds duller. It adds the neck's two cords (sternocleidomastoid), the costal margin's edge and a groove down the belly, the
  inguinal V from the hip bones, larger hip bones, and a few faint cold veins on the limbs. The cavity's rim is softer.

## 7. Limits and what would make him better
* The body is reshaped by code, not sculpted: up close the skin detail is a baked normal map and curvature shading, not sculpted pores and folds. If the owner generates a
  Hollow in Miora (as the Huntress), its mesh can replace this one: same skeleton names, same pose layer, same hunt and sound (the brief's "appearance
  only" rule, DECISIONS section 9 rule 5).
* His knees bend back only while he stands; a walk on reversed knees would need new gait code (and looks like a goat's, which the brief does not ask for).
* No clips of his own: he is animated procedurally, as the Huntress is.
