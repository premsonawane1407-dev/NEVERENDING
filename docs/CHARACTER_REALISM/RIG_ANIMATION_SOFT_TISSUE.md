# The Huntress: rig, animation, gait and soft-tissue deformation (2026-12-22)

Owner brief (`assets from user/horror character/the Huntress/`, plus the chat of 2026-12-22): a human-like, realistic body that is **not** "a rigid mannequin with rotating joints";
the waist and spine must have real 3D depth (an S-curve, not a flat plane); the shoulders must not be too wide; flesh must compress, stretch and bend when hands are joined or folded,
when elbows bend, when the torso folds; the **hunter and chainsaw states are the most used**, the calm one least; **walking must be a whole-body movement** (short step, arms swing, posture, lean).
This file records what was built, how to use it, what was measured, and what does **not** work yet.

## 1. Audit: what the first rig could not do (before this work)
The first pass (the previous session) rigged only the calm T-pose model and animated it with idle layers. Limitations found when the brief was read against it:

| Limitation | Why it matters | Resolution |
|---|---|---|
| Only the calm T-pose model was rigged; hunter (drooping arms, torn dress) and chainsaw (standing, hunched, both hands on a saw merged into the body mesh) had no skeleton | those two are the most used states | rig tool made pose-relative (`fit` files, per-joint overrides, prop bone, finger/pony options); all three built |
| Plain linear-blend skinning (LBS) only | elbows, knees, shoulders and hips pinch ("candy wrapper") or stretch a flat sheet (the kneecap flap at 100 deg), flesh never bulges | hinge weights + dual-quaternion pose-space correctives (section 4) |
| Weights at knee / elbow split where the two capsule radii met, not around the joint | the kneecap rode the thigh; a sheet stretched between it and the shin when she crouched | `hinges` pass in `rig.mjs`: symmetric smoothstep blend about the plane that bisects the two bones; wider diffusion at knee and elbow |
| No secondary motion of flesh | bust, upper arms and thighs were rigid with their bones | damped springs on three regions, applied in the vertex shader (section 5) |
| No locomotion at all, no arm IK | walking needs counter-rotation, arm swing, foot roll; hands-joined / folded / on-face need IK | `Gait.ts`, `solveTwoBone` (arms and legs), `Scenarios.ts` |
| Harness stills showed the T-pose | the loop is paused for stills, so nothing ticked the animator | `CharacterModel.advanceTo` steps the animator deterministically |
| No test scene for deformation | nothing to judge flesh behaviour | `tools/characters/deform.html` (interactive) and `rigview.mjs --scenario` (stills) |

## 2. Rig (`tools/characters/`)
Mixamo bone names (so retargeting remains possible), every bind joint orientation = world axes (rotations compose predictably), 80 bones for calm and hunter (fingers, toes, hair chains
`HairPony`, `HairLockL/R`, forearm twist), 36 bones for the chainsaw state (no fingers: the hands are fused to the saw; an extra `Chainsaw` prop bone under `Spine2`).

* `build.mjs calm|hunter|chainsaw [--skip-bake] [--fit file]` -> bake (`retopo.mjs`) -> rig (`rig.mjs`) -> `public/assets/characters/huntress_<state>.glb` (**git-ignored** until the Miora licence question is answered).
* `joints.mjs` builds the joint positions from the calm fit (`CALM_FIT`) and per-state `rigs/<state>.fit.json` (overrides measured from each mesh with gridded orthographic renders).
* Skin weights (`rig.mjs`): nearest bone by distance / radius under side rules; face and skull pinned to `Head` (a jaw-line plane for the tilted chainsaw head); skirt follows the pelvis and half-follows the thighs;
  hair rides spring chains; forearm twist split; **hinges** at knee and elbow; surface diffusion (longer near big joints, scaled to the local edge length); top four influences, normalised.
  The chainsaw's saw is a wall: vertices far from every body segment or in front of the saw plane go 100 % to the `Chainsaw` bone and diffusion never leaks across.
* Spine and waist: the joint chain Hips -> Spine -> Spine1 -> Spine2 follows the mesh's own S-curve in side view (lumbar curve, thoracic curve), not a straight plane; verified with overlays.
* Shoulders: the clavicle/shoulder joints are narrowed by **2.2 cm per side** by default (`--shoulder`, metres; `shoulderNarrow` in a fit file) so the shoulders do not read as too wide. **The amount is not yet confirmed by the owner.**
* Usage of the debugging viewer: `node tools/characters/rigview.mjs out.png huntress_hunter --view side --bones --grid` (also `--weights Bone`, `--pose`, `--anim`, `--walk 0.9 --times ...`, `--scenario a,b,c@t --soft 0|1|corr|jig`).

## 3. Procedural animation (`src/characters/animation/`)
No clips: every pose is computed each frame. `HumanAnimator` layers: base stance -> weight shift and pelvis -> breathing -> sobbing / trembling -> micro movement -> head look -> legs (planted-foot IK, or the gait) -> hair springs.
Styles: `CALM`, `DISTRESSED`, `HUNTER`, `CHAINSAW` (`grip: true` keeps the hands on the saw: arms ride the torso).

### Walking and running (`Gait.ts`) - added after the owner's note that a walk must be a full-body movement with a short step
`animator.speed = <m/s>` (set by whatever moves the character) lays the gait over the idle layers; `poseGait` can also be called on its own (the test scenarios do).

* **Step length** is tied to speed (`0.12 + 0.34 v`, capped at 0.8 m): about 0.43 m at 0.9 m/s. Her legs are ~0.8 m, so the step is deliberately short.
* **No foot skating**: a planted foot moves back exactly as fast as the body moves forward (unit-tested), heel strikes are one step apart.
* **Pelvis**: height is *solved* from the leg length (never overstretches; the bob of ~4 cm comes out of the geometry), sways ~2 cm over the stance leg, yaws and rolls against the shoulders.
* **Trunk**: shoulders counter-rotate against the pelvis (1.5x the pelvis yaw), spine counter-rolls, forward lean (3 deg walking, 9 deg running; hunter 6, chainsaw 4), small pitch rock at each footfall.
* **Arms**: swing opposite to the legs (amplitude grows with speed), the elbow bends more as the arm comes forward, a little shoulder-girdle motion. Not applied to the chainsaw state.
* **Head**: neck and head cancel ~85 % of the trunk's turn, roll and lean, so the gaze stays level and forward.
* **Feet**: heel strike with toes up, flat, then heel rise with toe bend (toes flex as the heel leaves the ground), swing clearance 5.5 cm walking / 17 cm running.
* `styleFor(speed)` blends WALK to RUN between 1.7 and 3.0 m/s; per-character overrides in `Style.gait`.
* Test scenarios: `walk`, `run`, `run-stop` (root actually travels; the gait fades with a short lag so a sudden stop settles over a stride instead of freezing mid-air).

### Legs face front, and the subtle crossover walk (2026-12-22, after two owner notes: "don't twist her leg, keep it front" and a request for a subtle feminine crossover)
**A bug that made the legs look twisted.** `solveLeg` set the foot's yaw in *world* space, so the feet always pointed along world +z whatever way she was facing. With her turned 1.2 rad the toes measured 62 degrees off her body (the earlier stills only looked right because she was placed facing +z; in the sighting demo she walks the street at every heading). The knees were also pushed 8-10 degrees outward by a built-in pole bias, and on the chainsaw model the left knee was bent 16 degrees *inward* from its bind pose. Fixed at the source (`LegIK.ts`):
* the foot is turned relative to *her heading*; each model's own bind foot angle (0, 4.7 and 8.1 degrees measured on calm, hunter, chainsaw) is measured once and corrected, so the toes end up exactly where asked;
* toe-out default is 0; the knee pole points straight ahead (the bind-derived knee direction is gone);
* thigh and shin are rolled about their own axes to face the knee direction (`faceRoll`: the pelvis yaw is absorbed at the hip joint and no longer carried down the leg as a twist).
Measured on the real models (`tools/characters/legprobe.mjs`, standing and through a stride, at headings 0, 1.2 and 3.0 rad): toes 0.0 degrees off her heading, knees within 0.5 / 3 / 5 degrees of straight ahead (calm / hunter / chainsaw; the last two have a wider bind stance).

**The crossover** (`Gait.ts`, `GaitStyle.track / cross / hipIn / sway`; subtle on purpose, no runway):
* *narrower track*: a standing stance wider than `track` is narrowed to it while walking (calm: feet land 7.0 cm either side of the midline instead of 9.8; the bind pose of the other two is wider, 16 and 24 cm, and is narrowed to 12.5 / 10 to 20);
* *inward path*: the swinging foot moves `cross` further toward the midline at mid-swing (a smooth sin-squared bump, 0 at lift-off and landing, so a planted foot never moves sideways): calm 2.2 cm, stalking (hunter) 0.8, chainsaw 0.4, run 0;
* *hip rotation*: the hip turns the swinging thigh, knee and foot in by `hipIn` degrees at mid-swing (calm 3.5, hunter 1.3, chainsaw 0.7, run 0). They all share the angle, so the knee stays over the foot (measured: knee within 0.8 degrees of the foot on calm, 2.6 hunter, 4.4 chainsaw), and a planted foot is exactly straight;
* *pelvis*: yaw 4 to 5 degrees, roll 2.4 to 2.6, lateral weight shift 2.2 to 2.4 cm for the calm walk (hunter 1.8 cm, chainsaw 1.6, yaw/roll as before).
Checked (`tools/characters/gaitprobe.mjs`, 1.2 m/s, 200 frames): mid-stance foot speed error 0 m/s and sideways drift 0 m/s (no sliding), the two shins never closer than 12 cm axis to axis on the calm model (about 3 cm of clearance, no clipping), no toe-out at any phase, toe-in only in the swing. Views: `tools/characters/gaitviews.mjs` renders a stride from the front, side, rear and at 9 m in the real street. Unit tests: 4 new (heading independence, bind-foot correction, planted foot exactly front and knee agrees with the foot, swinging foot passes inside the planted one).
The other items of that brief (run, stalking limp, uneven timing, dress and hair motion) are in the next section.

Not done: turning gait (curved paths, pivots), start/stop transitions beyond the speed lag and weight fade, stairs/slopes, crouch-walk, per-style foot-fall audio events.

### Run, stalking limp, uneven pace, dress and hair (2026-12-23)
Owner: "the walk refinements next (run, stalking limp, dress and hair motion) and make them look real as hell. player should be terrified".
* **Run** (`RUN` in `Gait.ts`): forefoot landing, heel kicked high behind (clearance 27 cm), 11 deg lean, elbows near 90 deg, narrow track, a flight phase with a smooth bob; about 170 to 205 steps a minute; flees and hides at 3.8 m/s (was 3.0).
  Hunter and chainsaw have their own run (`Style.runGait`): their walking overrides no longer leak into it (a shuffling walk's 4.5 cm foot lift would have cancelled the heel kick).
* **Stalking limp** (`limp`, `limpSide`): the bad leg is on the ground for less of the cycle and the good one for longer, its step comes early, it drags and swings round, the hips and shoulders drop onto it, the head tilts, that arm hangs dead.
  Hunter 0.75 (left leg), chainsaw 0.6 (right leg, and hard to see in profile behind the saw), calm none. At a run it fades to 30 % of the walking amount. No foot sliding (tested).
* **Uneven pace**: hunter and chainsaw vary their approach speed by up to about 13 % on two slow, unrelated periods (`paceFactor`), so the footfall never becomes a metronome.
* **Dress** (`SoftBody.ts`, region 6): the hem flares and lifts with speed, ripples at a run, swirls when she turns and lags behind the hips. This is a spring and a vertex shader, **not cloth simulation**: it does not collide with the legs, fold or catch.
* **Hair** (`SecondaryMotion.ts`): the tips are softer than the roots, so they trail and whip; a faint stir while she stands, turbulence that builds with speed. Deterministic (same inputs, same frames).
* Capture real motion with `node tools/characters/motionshots.mjs --model hunter --speed 0.95 --views side,front` (`--limp 0` for an A/B).

### Hair that rests on her body (2026-12-25, `tools/characters/hairfree.mjs`, after the owner's note that the front hair is stuck to her body and the skin stretches when she turns her head)

**Cause.** The generated model is one closed surface: the locks that hang over her chest and collarbones are fused to the chest and the dress. `rig.mjs` gives the hair to the head and the hair chains, then diffuses every weight over the surface, so head and hair-chain weight leaked across the seam into the chest and dress (568 body vertices in the hunter, 999 in the crying state). Turning the head dragged that skin: the dress tore open in pale stretched triangles under the locks.

**What real hair does, and how game rigs copy it.** The root is fixed to the scalp; the length lies on the chest, held by friction, so a head turn swings the upper part and the strands bend and slide over the chest while the skin under them stays put. Character pipelines do the same with weights: hair roots pinned to the skin, hair that rests on the body follows the body, only free hair is dynamic (Reallusion Character Creator hair weight maps: roots pinned to the skin weights, chest-length hair noted as a part that "can easily behave erratically" if left fully dynamic, https://wiki.reallusion.com/Content_Dev:CC_3.4_Hair_Soft-Cloth_Settings), and the body skin carries no hair weight.

**The pass** (run by `build.mjs` after `rig.mjs`; per welded vertex, so seams stay closed and the LODs match):
1. body skin and cloth: no hair-chain weight anywhere; the head's weight tapers out from the throat to the collarbones (10 cm below the neck joint), so the chin keeps its own;
2. hair below the jaw that touches her trunk is pinned to the skin it touches (its weights and soft-tissue region); hair lying on an arm, a hand or the saw is not, so it is not dragged when they move (`tests/unit/SawPose.test.ts` lifts the saw over her head and still passes); hair from the jaw up stays as rigged (head and spring chains); a harmonic blend over the hair surface joins the two, so the strands bend.

**Measured** (CPU skinning, head yawed 33° on Head and 22° on Neck, every edge compared with the bind pose; the tool prints this table):

| state | chest/dress edges stretched >10 % | worst chest/dress edge | hair-to-body seam, 99th pct |
|---|---|---|---|
| hunter (also the chainsaw form in the studio) | 403 -> 0 | 445 % -> 0 % | 924 % -> 76 % |
| calm | 39 -> 0 | 265 % -> 0 % | 2993 % -> 51 % |
| crying | 1072 -> 0 | 693 % -> 0 % | 988 % -> 43 % |
| chainsaw (fused) | 330 -> 0 | 643 % -> 0 % | 756 % -> 16 % |

What remains is the strands bending between the jaw and the chest (hair edges, 99th percentile, 46 to 172 % depending on the state, about what the hair already did before) and the natural twist of the neck skin. The ponytail follows the same rule where it lies on her back: it still swings where it hangs free. The original files are in git history; `node tools/characters/hairfree.mjs <in> <out> --fit tools/characters/rigs/<state>.fit.json --dry` prints the numbers without writing.

### The crying state: hands pressed to the face (2026-12-22, fourth state, `huntress_crying`)
Source: the owner's `crying/crying character 2.glb` (a 397 MB, 4.5 M-vertex unwelded export). The same pipeline took it to 24 k / 6 k / 1.5 k triangles in 24 s (`build.mjs crying`; median distance to the sculpt 0.9 mm, p99 2.1 mm); the normal map is read with the same convention as the other three states (skin bumps and knuckle veins read correctly under the torch, no inversion). She is 1.68 m like the others.
* *Rig*: `rigs/crying.fit.json`, joints measured from gridded renders of the baked mesh (`tools/characters/fitjoints.mjs` writes them for the rig viewer overlay): bent elbows low in front of the ribs, wrists beside the nose, head bowed, 36 body + hair-chain bones, no finger bones (a pressed hand is one rigid block; `handTip` gives the hand bone its length). **The one new skin rule**: the face rule pins everything above the jaw line to the Head bone, which would have glued both hands to the head and stretched the forearms. `fit.handCapsules` (per side `{a, b, r, zScale}`, an ellipsoidal capsule over the wrist and palm) un-pins the skin inside it and binds it to the Hand bone (511 vertices); the capsule stops below the brow so the forehead stays with the head. The mesh is one connected shell (the hands touch the face), so connectivity cannot separate them (`tools/characters/components.mjs` shows one component); geometry does.
* *Animation* (`CRYING` style, `face: true`): the idle arm, hand and finger layers are off and the gaze is ignored (her hands cover her eyes). After everything that moves the head (spine, breathing, sob heaves, tremble, even a gait if she walks) `glueHands()` solves each arm with the two-bone IK to the point of the head where the wrist sits in the bind pose (measured once, in the head's frame) and turns the hand with the head, so the hands stay on her face however she bows, heaves or turns, and the forearms keep their proper shape. Each heave presses the hands in by about a millimetre; the elbows rise with the shoulders.
* *Measured* (`tools/characters/cryprobe.mjs`, 12 s of sobbing): wrist drift against the head at most 2.1 / 3.2 mm (left / right), upper arm 18.59 cm and forearm 22.34 cm at every frame (no stretching), elbows move 0.8 cm, head pitch swings 5 degrees. `charperf`: 0.83 ms per update standing (the same as the other states), 0.95 walking. Unit tests (3, in `CharacterAnimation.test.ts`) fail when the solver is switched off.
* Stills: `img/crying_hands_on_face.jpg` (front, mid-sob, side with soft tissue on), `tools/characters/cryviews.mjs` renders front/side/street/close views from the real renderer. In the lab press **4** for her (`?char=huntress_crying`).
Not done for this state: a face (eyes, mouth) that changes, a transition from standing to hands-on-face and back, a collapse/kneel (the rig has no pose for it), the sob sound, and the lighting problem below: at 1.6 m the torch still blows out pale skin on every state (see the lighting pass), at 7 m with the torch she reads correctly.

**Standing -> hands on the face (tried, and why the crying GLB cannot do it).** `HumanAnimator.blendTo(style, seconds)` eases the numeric style values, and `faceW` blends each arm between two IK solutions (hand at her side, hand on her face; `armIK` is true for a mesh whose bind pose has the wrists at the head), the right hand following the left by a moment. The blend itself is exact (test "blendTo": monotone, arm lengths constant, no frame moves the hand more than 3 cm). But the crying GLB is one fused surface: a band of triangles joins each hand to the face and neck, and the forearms are folded at the elbow. Lowering the hands draws that band out into long sheets (frames from `tools/characters/weepviews.mjs --seq up`), and a fragment-shader cull of stretched triangles (largest singular value of the bind-to-pose map above 3) removes the sheets but leaves mangled arms and a hole at the mouth, so it was not kept. Result: the crying state stays hands-on-face in every pose, walking and running included (`?sighting=crying`: she walks up weeping, stops and sobs facing the player for 5.2 s, then runs). A real stand-to-cover transition needs either a new crying GLB with the arms down or the same hands-to-face solve driven on the calm mesh (open hands, real topology): that is the follow-up. `WEEPER`, `blendTo` and the arms-down solve stay in the animator for that.

## 4. Pose-space correctives (`src/characters/realism/Correctives.ts`, `SoftTissue.ts`)
At load, for 37 sample poses (arms: down 80/65, forward 90, up 100, back 50, elbow 100/110, across-chest 115 with elbow 120; legs: hip 70/80, knee 100, back 25, abduct 35; spine: forward 35, back 25, twist +-35,
side +-25; neck: yaw +-45, down 30, up 25, tilt +-20), the LOD0 mesh is skinned on the CPU twice, with linear-blend and with dual-quaternion skinning. The difference, `gain (0.65) * A^-1 (P_dq - P_lbs)`
(A = the skinning matrix), is stored as one **morph target per sample**. At runtime radial-basis interpolation in joint-rotation space (rest pose included, so weights are exactly 0 at rest and 1 at each
sample) drives the morph influences per joint group. Effect: volume kept at bent joints (elbow, shoulder, hip, knee) without a physics solve; anatomy, identity and textures are untouched (positions only).

* Cost: bake ~0.9 s once at load (hunter, 37 targets, LOD0 only), then ~37 morph influences per frame; LOD1/LOD2 have none. The chainsaw model skips arm samples (the arms never move).
* Tunable live: `Correctives strength` slider in the test scene (`driver.strength`), or `gain` option.

## 5. Secondary soft-tissue motion (`SoftBody.ts`)
`rig.mjs` writes a per-vertex `_JIGGLE` attribute (region id + strength) for seven regions: bust L/R, upper arm L/R, thigh L/R and the skirt (region centres are stored in the `Hips` bone extras). At runtime each region is a
**damped spring** driven by the acceleration of its driver bone (plus a small gravity sag); the offset is added in the vertex shader before skinning (`uniform vec3 uJig[8]`, `attribute vec2 aJig`), so it costs
nothing on the CPU beyond eight spring updates. Parameters (`PARAMS`): bust 4.4 Hz, zeta 0.2, max 14 mm; arm 3.0 Hz, max 8 mm; thigh 2.6 Hz, gain 0.14, max 10 mm. `SoftBody.amount` scales everything:
**1 = normal human, ~1.6 = rare exaggerated "horror" moment** for Evelyn (the brief's optional exaggeration); 0 disables. Measured on the `run-stop` scenario: bust 11-12 mm during the run stride,
13.8 mm at the sudden stop, settled to ~1 mm within 0.5 s.

## 6. The deformation test scene
`npm run dev`, then open `/tools/characters/deform.html?model=huntress_hunter` (also `huntress_chainsaw`, `huntress_calm`).
Split screen with one shared camera: **left = plain skinning, right = soft tissue** (correctives + secondary motion). Orbit with the mouse; camera buttons jump to bust, hips, elbow, knee, face, hands.
Scenarios (keys 1-9 and the list): arms raised, arms forward, arms lowered, elbows fully bent, hands joined at the chest, fingers interlocked (approximate), arms folded, hands on face, torso forward, torso back,
torso sideways, squat, walk, run, run then sudden stop. Sliders: correctives strength, secondary motion (1 natural .. 2.5 exaggerated), speed; wireframe toggle.
Stills for review: `node tools/characters/rigview.mjs out.png huntress_hunter --view persp --yaw 30 --scenario arms-forward,elbows-bent,squat --soft 1 --cols 3 --w 2400 --h 800` (`--soft 0` = baseline).

Images (`docs/CHARACTER_REALISM/img/`): `scenarios_hunter_all.jpg` (every scenario, soft layer on), `ab_arms_plain_vs_soft.jpg` and `ab_legs_plain_vs_soft.jpg` (top row plain skinning, bottom row soft tissue), `walk_side.jpg`, `walk_front.jpg`, `run_side.jpg`, `walk_hunter_chainsaw_animator.jpg` (top hunter, bottom chainsaw, walking through the animator).

## 7. What was verified (and how)
* `npx tsc --noEmit` clean; `npm run build` ok; `tools/city/city-e2e.mjs` 6/6; `tools/perf/play-e2e.mjs` 37/37; `npx vitest run`: 18 files / 178 tests (the rig-data tests add 6 more where the GLBs exist) (16 new in `tests/unit/CharacterAnimation.test.ts`: noise bounds, IK reach and bone-length preservation, foot flatness, gait timing, no foot skating,
  pelvis bob range, leg never overstretched, arms opposite to legs, pelvis/shoulder counter-rotation, lean grows with speed, noArms keeps the arm chain rigid; 6 in `CharacterRigData.test.ts`: normalised skins, valid joint indices,
  jiggle attribute, symmetric knee hinge; the data tests skip where the git-ignored GLBs are absent).
* Visual, browser: contact sheets of all scenarios with and without the soft layer, close-ups of shoulder, elbow, knee, squat, forearm, hands; knee front flap found and fixed; walk and run side/front sequences; hunter and chainsaw
  walking through the animator; the street with both characters (console clean).
* A bug in my own test viewer (standing feet measured from the previous column's pose) made one run render look broken; fixed, and the unit tests now cover the gait numerically.

## 8. Known limits (honest list)
* **Contact between flesh is not simulated**: hands pressing into the bust, forearms pressed together or against the belly do not squash; the arms-folded and hands-on-face poses place the wrists with IK on measured surface depths but may graze or slightly intersect the dress.
* **Interlocked fingers** are approximated by curling both hands (no weaving); real interlocking needs finger IK to contact targets.
* **No cloth simulation**: the dress follows the body by skinning; folds and creases come only from the correctives, not from cloth physics.
* **Correctives are LOD0 only** and a one-off load-time CPU bake of ~0.9 s (hunter); it should be moved into a worker or pre-baked into the asset if it ever shows as a hitch.
* **Cost, measured** with `node tools/characters/charperf.mjs huntress_hunter` in the streamed street (headless Chromium, dedicated GPU; comparisons, not a promise for the player's RTX 4050 / Radeon 780M laptop): `CharacterModel.update` (animator, hair springs, gait, correctives, spring regions) = **1.5 ms CPU per frame for the hunter** standing or walking, of which the soft-tissue layer is ~0.1-0.15 ms; **0.6-0.7 ms for the chainsaw state**. Full frames were ~19 ms with the character visible or hidden at 4 m and at 40 m (the street dominates; the character's render cost is inside the noise of one run, ~0.2-1 ms). Load: 1.0-2.0 s to fetch, parse and bake (correctives bake 0.8-1.8 s). **Follow-up: the animator runs at full rate even at 40 m; throttle or skip it by distance / visibility and move the bake off the main thread before there are several characters.**
* **Lighting of the characters in the street looks pale/flat**; materials (skin, blood, fabric, hair) are the next realism pass, and facial states (no eye meshes or morph targets exist).
* The calm model still shows a dark wedge at the neckline when the head turns far (the calm state is the least used, so it was left).
* Miora: the owner confirmed on 2026-12-24 that its terms allow publishing, so the five GLBs the game loads are in the repository (the originals and previews are not).
