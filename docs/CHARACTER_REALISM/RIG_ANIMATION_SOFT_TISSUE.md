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

Not done: turning gait (curved paths, pivots), start/stop transitions beyond the speed lag and weight fade, stairs/slopes, crouch-walk, injured limp, per-style foot-fall audio events.

## 4. Pose-space correctives (`src/characters/realism/Correctives.ts`, `SoftTissue.ts`)
At load, for 37 sample poses (arms: down 80/65, forward 90, up 100, back 50, elbow 100/110, across-chest 115 with elbow 120; legs: hip 70/80, knee 100, back 25, abduct 35; spine: forward 35, back 25, twist +-35,
side +-25; neck: yaw +-45, down 30, up 25, tilt +-20), the LOD0 mesh is skinned on the CPU twice, with linear-blend and with dual-quaternion skinning. The difference, `gain (0.65) * A^-1 (P_dq - P_lbs)`
(A = the skinning matrix), is stored as one **morph target per sample**. At runtime radial-basis interpolation in joint-rotation space (rest pose included, so weights are exactly 0 at rest and 1 at each
sample) drives the morph influences per joint group. Effect: volume kept at bent joints (elbow, shoulder, hip, knee) without a physics solve; anatomy, identity and textures are untouched (positions only).

* Cost: bake ~0.9 s once at load (hunter, 37 targets, LOD0 only), then ~37 morph influences per frame; LOD1/LOD2 have none. The chainsaw model skips arm samples (the arms never move).
* Tunable live: `Correctives strength` slider in the test scene (`driver.strength`), or `gain` option.

## 5. Secondary soft-tissue motion (`SoftBody.ts`)
`rig.mjs` writes a per-vertex `_JIGGLE` attribute (region id + strength) for six regions: bust L/R, upper arm L/R, thigh L/R (region centres are stored in the `Hips` bone extras). At runtime each region is a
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
* Miora licence terms are unconfirmed: the GLBs stay git-ignored and `npm run build` copies `public/` into the git-ignored `dist/`; do not deploy the build until that is settled.
