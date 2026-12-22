# DECISIONS — confirmed direction for THE NEVERENDING

> **Status:** CONFIRMED by the project owner on 2026-12-18 ("I APPROVE THE PREPRODUCTION PLAN").
> This file is the authoritative decision log. Where it differs from an earlier document in `docs/PREPRODUCTION/`, **this file wins**.
> Original reference files (`*.txt`, `image refs/`) are unchanged; hashes are in `PROJECT_FILE_INVENTORY.md`.
> Items marked **⚑ interpretation** are places where I filled a gap in your decision — please correct me if I got it wrong.

## 1. Approval and working conditions
| # | Condition | How it is enforced |
|---|---|---|
| 1 | Do not skip reference-image analysis | `REFERENCE_IMAGE_ANALYSIS.md` is the input to `ART_DIRECTION.md`; Camera Lab acceptance compares against it |
| 2 | Do not discard/overwrite existing references | Originals are read-only inputs; nothing under `image refs/` or the root `*.txt` files is ever written |
| 3 | No hundreds of assets | Phase 1 budget: **11 core + 3 optional** small assets (≈ 40 MB direct + 4 manual Sketchfab models; `ASSET_SHORTLIST.md` tier P1); each recorded in `assets/manifest.json` |
| 4 | No entire game before visual direction | Phase 1 (Camera Lab) ends in a visual go/no-go that **you** make |
| 5 | Never claim a feature works until implemented and tested | Every report separates *implemented*, *tested (how)*, *not yet tested* |
| 6 | Modular architecture | Environment, camera, creature AI, creature appearance, audio, UI are separate modules behind interfaces (TECHNICAL_FEASIBILITY §4) |
| 7 | Show proposals before changes to visual identity or mechanics | `ART_DIRECTION.md`, `HOLLOW_CONCEPT.md` and the Camera Lab comparisons are **proposals awaiting your sign-off** |
| 8 | Small, exceptionally convincing vertical slice before expanding | Defined in §6 below; maps onto milestone M3 |

## 2. Blocking decisions
| Q | Decision | Consequence for the plan |
|---|---|---|
| **Q1 Location** | **A — US suburban clapboard neighbourhood.** Porches, garages, driveways, mailboxes, brick/stone foundations, wooden utility poles with overhead wires, asphalt, concrete pavements, roadside vegetation, abandoned cars, fences, signs. Fog/muted mood from W3/W5 **as inspiration only**; **no Eastern-European village architecture**. One geographically coherent place. | W1/W3/W5 are used for *atmosphere only* (fog density, desaturation); their buildings are not modelled. Asset filter: US-style architecture only. |
| **Q2 Time/lighting** | **Overcast late afternoon / early dusk + fog + lit streetlights.** Permanent look for the first environment. Cloudy muted sky, low-contrast daylight, slightly cold/desaturated palette, fog hiding distant buildings, streetlights **already lit** (subtle warm vs cold), wet/damp roads where appropriate. Night preset **later**; no time-of-day system now. | One baked-in lighting scenario (no day/night cycle). Wet-road look = roughness/specular shader, not a weather system. |
| **Q3 Hardware** | **Tiers accepted.** Tier A RTX 4050-class dGPU = primary 1080p / 60 FPS target. Tier B Radeon 780M-class iGPU = secondary: 60 FPS target with reduced settings + resolution scaling, **45 FPS acceptable initial floor**; 60 FPS on iGPU is *not* a hard requirement. Weaker = best-effort 30 FPS. **No achievement claims without profiling.** Record GPU ms, CPU ms, draw calls, memory, frame-time stability. | Settings exposed to the player (see §3 below). |
| **Q4 Camera** | **Documentary default + Bodycam preset + 0–100 % intensity slider.** Documentary: subtle barrel distortion, natural vignette, mild lens imperfections, realistic exposure adaptation, restrained noise/grain, natural movement and inertia, physical walk/sprint feel. Bodycam: stronger wide-angle, more noticeable lens, **optional** circular mask, **optional** letterbox, stronger motion. Timestamp/REC overlay **optional, off by default, original design (no real manufacturer UI)**. Camera Lab must let you **compare intensities visually** before the look is final. **No excessive fisheye / chromatic aberration / blur / shake. The world must look realistic without post-processing.** | **⚑ interpretation:** "world looks realistic without post" is made an acceptance gate: the *FX-off* render must already be convincing; the lens pass only adds to it. |
| **Q5 Equipment/controls** | WASD move · Mouse look · **Shift sprint** · **F flashlight** · **Esc pause**. Visible **hand holding a flashlight**. **No battery, no weapons, no combat.** Start with camera + visible hands; torso/shoulders later *only if* they materially help. Camera height ≈ **1.45 m**, configurable internally. **No jump, crouch, hide, doors, item collection in v1.** Score: survival time, distance travelled, encounters evaded — secondary to atmosphere. | Stamina for sprint is **not** confirmed. **⚑ interpretation:** sprint is unrestricted (no stamina) in v1 unless you say otherwise; the Phase 2 plan's stamina item is dropped. |
| **Q6 THE HOLLOW** | **Original concept; do not copy Slender Man or any existing character.** Details in §4 below and `HOLLOW_CONCEPT.md`. A concept sheet may be prepared for approval before the final 3-D model is created/acquired. AI, collision, pathfinding, behaviour **independent of appearance**; uploaded creature uses the same AI. | Appearance contract (`CreatureAppearance`) is designed in Phase 4 *before* the Hollow mesh; the AI is tested with a stub body first. |
| **Q7 Assets/licences** | Commercial release **possible**. CC0 preferred; **CC-BY acceptable** with in-game credits section; **avoid CC-BY-NC**; avoid unclear/incompatible; check each asset's own licence. You will **download login-gated assets manually** from exact links + instructions I provide. Preferred sources: Poly Haven, ambientCG, Quaternius, Kenney, selected Sketchfab, Freesound / OpenGameArt. **No paid AI-sound API in v1**; use licensed libraries + original Web Audio sound design. Every asset has a documented source + licence. | **⚑ interpretation:** allowed licences = **CC0 and CC-BY (3.0/4.0)** only. **Excluded as "incompatible/unclear":** CC-BY-SA (share-alike could bind the whole game), CC-BY-ND (forbids the decimation/conversion we must do), CC-BY-NC, Sketchfab "Standard"/"Editorial", and any asset whose licence cannot be read on its own page. ElevenLabs skill is **not** used. |
| **Q8 Tools** | Node asset pipeline `@gltf-transform/cli`: **YES**. KTX-Software `toktx`: **YES**. Blender: **not required; never make the project depend on you operating it**; if headless Blender ever becomes genuinely necessary, explain *why* before installing. Playwright browsers: **YES**. Prefer automation. No tools "just in case". | Installed/verified in Phase 0 close-out — see `TOOLCHAIN_REPORT.md`. |

## 3. Graphics settings the player must be able to change (from Q3)
Render resolution (scale) · Shadow quality · Texture quality · Post-processing intensity · Fog quality · Creature LOD distance · Overall graphics preset.
Plus (Q4) camera-effect intensity 0–100 %, preset Documentary/Bodycam, optional circular mask, optional letterbox, optional timestamp/REC overlay (default off).
Plus (Q11) reduced-flashing setting. These are stored in one typed `Settings` schema from Phase 1 so later phases only *read* them.

## 4. THE HOLLOW — confirmed design brief
* **Body:** extremely tall, thin humanoid ≈ **2.5–2.8 m**; ash-grey desaturated skin, skin-over-bone; narrow shoulders; extremely elongated arms and fingers; no clothing.
* **Head:** elongated, skull-like, permanent slight tilt, subtly **misaligned with the neck**. Face mostly featureless; a very subtle dark recessed cavity is allowed; **no recognisable mouth, no glowing eyes, no conventional monster teeth.**
* **Distinguishing traits (all five are mandatory):** (1) visibly recessed/hollow chest-torso cavity; (2) slight limb/proportion asymmetry; (3) unnatural joint angles at elbows/knees; (4) head subtly misaligned with neck; (5) movement that feels physically wrong rather than conventionally monstrous.
* **Behaviour:** *Observing* — completely still, occasional head tilt. *Stalking* — slow, unusual articulation. *Hunting* — leans forward, accelerates, asymmetrical movement. *Attack* — sudden capture sequence.
* **The Unnatural Pause:** when observed it may stop; small head movements; resumes when the player looks away. **Must have cooldowns and randomised conditions; must stay unpredictable.**

## 5. World design (Q9)
> **2026-12-21 (owner):** the four world-design rules A-D in `PHASE3_STREET_NETWORK_PLAN.md` §5 (hybrid procedural + hero models, walk-in shells instead of full interiors, sparse dark non-residential spots, no dead strips) are **locked**; stage 1 of the street network follows the terrain-elevation slice. Terrain: gentle by default, hilly only in a minority of districts (`TERRAIN_ELEVATION_DESIGN.md`).
> **Amended by the owner 2026-12-19:** the layout is a **full 2-D street network** (walk any direction forever), not the linear corridor below. Design and risks: `PHASE3_STREET_NETWORK_PLAN.md`. The other bullets (deterministic seeds, consistent revisits, no pop, bounded memory, no interiors in v1) still apply.
* **Linear corridor** that appears endless; player may turn around and walk back; previously visited sections stay consistent; distant sections generated/streamed deterministically; side streets and occasional dead ends add variation; fog hides boundaries; **no visible pop, reset or obvious repetition.**
* **Modular segment kit + deterministic seeded variation.** The goal is the *illusion* of endlessness — **bounded geometry and memory** (pooled chunks, floating origin).
* **No enterable interiors in v1.** Buildings must still convince from outside: dirty windows, curtains, interior silhouettes, occasional lit windows. Interiors = later phase.

## 6. First playable milestone ("vertical slice")
Your list → my milestone mapping (this is **M3 "Hunted"** from `DEVELOPMENT_PLAN.md`, with audio pulled forward):
| You asked for | Phase that delivers it |
|---|---|
| One convincing abandoned American suburban street | 3 |
| Realistic first-person camera movement | 2 |
| Working flashlight | 2 |
| Atmospheric lighting and fog | 1 → 3 |
| **Environmental sound** | **minimal audio bed pulled forward from Phase 6 into M3** (wind, power-line hum, footsteps, distant ambience, creature distance cue) |
| A distant appearance of THE HOLLOW | 4 |
| Basic stalking and chasing | 4 |
| Working capture / game-over sequence | 4 (short; polish in 7) |
Not in the slice: custom image creature (M4/Phase 5), full event system, menus beyond pause/game-over, extra environments.

## 7. Defaults accepted (Q10–Q16) and technical assumptions
* Q10 private first, static-host-ready · Q11 death sequence ≤ ~5 s with reduced-flashing setting · Q12 no continuous music, sparse stingers · Q13 first observation ≈ 60–90 s, first chase ≈ 4–6 min (*targets, not guarantees*) · Q14 keyboard + mouse only · Q15 English only · Q16 condensed serif/sans, near-black UI, restrained, no gradients.
* Desktop only; Chrome/Edge primary, Firefox secondary, Safari best-effort; no mobile; no backend; uploads stay on device; WebGL2; **Three.js pinned to 0.187.x**; TypeScript; Vite; GLSL; native Web Audio; IndexedDB; custom lightweight collision (Rapier only if justified).

## 9. Future monster expansion — architecture requirement (added 2026-12-18, after approval)
**Scope rule:** THE HOLLOW is the **only** monster implemented in v1. More monsters come in future updates; one possible future creature is a **long-haired, pale, female-presenting ghost in a dirty, tattered dress, based on a separate visual reference** (not yet in the project folder; not inspected). **Do not implement it, concept it, or spend development time on any future monster until the first monster and first environment are polished.**
**Architecture requirement (confirmed):**
1. Monster AI is separate from its 3-D model and visual representation.
2. Each monster supports its own movement, animation, stalking, hunting, attack and special behaviours.
3. Different creature models and animation controllers are allowed.
4. Collision and navigation are independent of appearance.
5. The custom uploaded-image creature feature is preserved.
6. A new monster can be introduced **without rewriting the player controller, the world system or the core creature framework**.
7. Each monster eventually has its own audio, encounter design and difficulty characteristics.
**How the plan satisfies it** (details in `TECHNICAL_FEASIBILITY.md` §4.4 "Creature architecture — multi-monster ready"): a `MonsterDefinition` per monster (behaviour profile + special-behaviour plug-ins, locomotion/collider profile, appearance + animation factory, audio profile, encounter profile, difficulty profile, capture-sequence id); a generic `CreatureSystem`; a read-only `CreatureHost` view for player/world; the uploaded image is an **appearance override** of a definition. Extensibility is *proven* by a **test-only fixture monster** run through the unchanged framework — not by building a second creature. ⚑ interpretation: v1 runs one monster at a time; the API accepts N instances so simultaneous monsters need no framework rewrite later.

## 10. Epic / Unreal / Fab assets — owner's added request ("also claim unreal, epic assets", 2026-12-18) — **PENDING YOUR CONFIRMATION**
**Interpretation ⚑:** you want Epic's **Fab** marketplace content (including free/claimable Unreal-ecosystem and Quixel Megascans items) considered as an asset source for the street.
**Verified (binding Fab EULA text read 2026-12-18):** the *Fab Standard License* allows commercial use, use **outside Unreal Engine**, and distributing games that include the content; it forbids standalone redistribution and **requires that end users be contractually restricted from extracting the content** (details: `ASSET_SHORTLIST.md` §6).
**What I propose (needs your explicit yes, because it adds a licence class beyond the Q7 whitelist of CC0 + CC-BY):**
1. Accept **Fab Standard License** items **only** when the item's own page shows that licence and provides a **non-Unreal format** (glTF/FBX/OBJ/USD + PBR textures). Unreal-native-only items are out (we will not install Unreal Editor to export).
2. Ship only processed, packed bundles; add an **end-user Terms line forbidding extraction**; never publish `assets-src/fab/`; record every item in `assets/manifest.json`.
3. **You** claim/download (Epic sign-in + EULA acceptance are your actions; I never enter credentials or accept terms). I triage what you claimed against budgets and style (Q1) before anything enters the project.
4. Legacy Unreal-Marketplace purchases and Epic sample/engine content are **excluded unless** their page shows the Fab Standard License (older terms may be UE-only — unverified).
5. For a **commercial** release, have licence compliance reviewed (I am not a lawyer).
Until you confirm, Fab items are **not used**; CC0/CC-BY remain the only active classes.
**Update (same day):** you supplied 26 Fab links, asked me to claim the fitting ones, and signed in to Fab in the Browser pane — I treat that as **confirming the Fab Standard License class under conditions 1–5 above** (non-Unreal formats only; style must fit Q1). Triage: **2 fit, 24 don't** (`ASSET_SHORTLIST.md` §6.6). **Claims done:** auto mode refused my click on the Fab EULA agreement (a legal agreement on your account), so **you accepted it yourself** and claimed the Wooden Garage; I then claimed **Forest Floor** (one click, no dialog). **Both are in your library; nothing is downloaded.** The other 24 listings were not claimed (they don't fit).

## 11. Plan changes caused by these decisions
1. Phase 0 is **closed** once `TOOLCHAIN_REPORT.md`, `ASSET_SHORTLIST.md`, `ART_DIRECTION.md`, `HOLLOW_CONCEPT.md` and `PHASE1_PLAN.md` are reviewed (carry-over tasks listed in the Phase 0 plan).
2. Phase 1 gains a **typed Settings schema** (§3) and a **camera-intensity comparison sheet** (Q4).
3. Phase 1 acceptance gains **"FX-off render must already look realistic"** (Q4).
4. Phase 2: **stamina removed** (⚑ interpretation of Q5); sprint is a plain speed multiplier.
5. Phase 3: **US-suburban-only** asset filter; **no interiors**; windows get interior silhouettes + a few lit windows.
6. Minimal audio bed moves from Phase 6 into M3.
7. Phase 4 starts with an **appearance-independent AI test harness** (stub body) before any Hollow mesh exists.
8. A **Hollow concept sheet** is approved by you *before* a model is created or acquired (Phase 4 gate).
9. Phase 4's creature framework is built around `MonsterDefinition` / `CreatureHost` (§9), with an import-boundary test and a test-only fixture monster as acceptance evidence. No second monster is designed or built.

## 12. First-person hand and flashlight (added 2026-12-19, Phase 2)
Owner supplied two Sketchfab models and three look references (a two-handed corridor shot, a one-handed staircase shot, a one-handed hospital-corridor shot).
1. **Flashlight** — "Flashlight" by Tristian Giles, **CC BY 4.0** (credit text recorded verbatim in the manifest; shown in the in-game Credits). Replaces the CC0 Poly Haven torch in the view-model (the CC0 file is kept in `assets-src/`, no longer shipped by the view-model).
2. **Hand — SUPERSEDED 2026-12-22, see §14 item 7: the licence-blocked model described here was replaced by a CC-BY hand and removed completely.** (Original text:) "Rigged hand - Game model" by Lorenzo Drago, **Sketchfab "Free Standard" licence — not Creative Commons.** Sketchfab's licence text (https://sketchfab.com/licenses) forbids making the asset available "in a way that allows third parties to use, download, extract or access" it as a stand-alone file (cl. 2.2 b, h) and requires terms on the host site that prohibit republication (cl. 2.7). A browser game serves its GLB to every player, so **public release of this model needs an owner decision**: (a) accept the residual risk (convert/obfuscate + site terms), (b) replace the hand with a CC0/CC-BY one, or (c) ask the author for permission. Until then the manifest marks it `distribution: blocked-pending-owner-decision`; `npm run assets:credits:release` fails while that is true. Local Lab/dev use is not affected.
3. **One hand by default.** Two of the three references show one right hand entering from the lower right; the optional supporting second hand (mirrored model) is behind `?twohands` for you to compare. This is a visual-identity choice: **your call**.
4. The grip is **solved, not hand-posed**: the hand is anchored at the knuckle row, slid until the palm touches the barrel, and each finger joint curls until its skin touches (thumb picks its own bend axis). It adapts if the torch model changes.

## 13. Atmospheric lighting, Tyndall scattering and volumetric light (added 2026-12-21)
Owner brief: physically believable atmospheric lighting that **elevates, never disturbs, the BODYCAM-inspired realism**. Full design, measurements and limits: `ATMOSPHERIC_LIGHTING_DESIGN.md`.
1. **Superseded:** "no ray-marched volumetrics" (TECHNICAL_FEASIBILITY). Replaced by a localised, budgeted ray-march (half-res or less, per-ray light hulls, scene-depth clipped, flashlight shadow-mapped). The rendering architecture is unchanged (same scene target, same single lens pass).
2. **The default look is unchanged in character:** overcast dusk keeps its fog; it gets *no* sun shafts (there is no direct sun). The torch beam, lamp glow, porch lights and dust now exist in the air; the old additive torch cone (which blew a white glare into the horizon) is only the quality-**Off** fallback.
3. **Restraint is enforced by a guard**, not taste alone: `node tools/perf/atmo-guard.mjs` compares Off vs High in Documentary and Bodycam 100 % + lens mask on eight poses (picture statistics + budgets). It must pass before any retune of the atmosphere ships.
4. Quality tiers Off/Low/Medium/High follow the Low/Medium/High graphics presets; `?vol=` and the Lab dropdown override. Cost measured on the RTX 4050: +1.0 / +1.7 / +2.7 ms (iGPU not yet measured).
5. Environment presets `dusk` (default), `day`, `night` exist for demonstration/testing (`?env=`); the project's look stays overcast dusk per Q-decisions.

## 14. The streamed city, enterable buildings and downloaded-model buildings (added 2026-12-22)
Owner briefs: "build the city road network from scratch", "make use of all the downloaded assets", "no unnecessary empty spaces", "some of the models are enterable, implement them if possible", "adjust lighting, textures and vibe around these houses to keep the whole street look consistent". Full design, measurements and limits: `CITY_NETWORK_DESIGN.md`.
1. **The streamed, curved, selectively hilly city is now the default world.** `?world=lab` brings back the old straight Lab street (the measurement / e2e tools ask for it unless they pick a world).
2. **Superseded:** "no interiors in v1". The owner asked for enterable buildings, so the loader supports them (doorway cut into the walls, wall colliders from the geometry, ceiling / roof slabs, props inside). The only enterable model (an abandoned shop) had to be removed (item 4); none ships until a CC-BY / CC0 one is chosen. Battery, weapons, jump and crouch remain out of v1.
3. **Downloaded-model buildings are colour-graded in the shader** to the street palette (no texture is changed) so the whole street reads as one place; plain see-through glass becomes the same dark window as the procedural houses.
4. **Licences.** `rusty_house`, the other downloaded houses, the props, cars and vegetation are CC-BY 4.0 (credit text recorded verbatim in the manifest, shipped via the in-game credits). **2026-12-22, owner decision:** the three Sketchfab **Standard**-licence models (abandoned shop, diner, old factory: no redistribution, and a browser game serves every file to every player) were **removed completely**: code, converted files, manifest and credit records, `.gitignore` lines, tests; the owner's original downloads went to the Recycle Bin. They were never committed or pushed. The rigged hand has the same kind of licence (Free Standard) and stays an open decision (§12).
5. **Vegetation:** the owner added six more CC-BY models (Pine tree, Realistic Trees Collection, grass, Daisies, Realistic HD Rosemary willow, Vegetation Pack). They are used for pines, extra broadleaf trees, ground cover and ferns (CITY_NETWORK_DESIGN §4); credit lines are recorded verbatim in the manifest (five as the owner pasted them, the Trees Collection from its embedded Sketchfab metadata because no line was supplied). `tools/assets/ingest-glb.mjs` now keeps the alpha of cut-out textures (WebP) instead of flattening everything to JPEG, and has `--nodes` to take only some meshes of a showroom pack.
6. The torch beam origin bug (light 1 m above the torch) was fixed in `Flashlight.ts` (one line); `tools/city/city-e2e.mjs` guards it.
7. **Hand replaced (2026-12-22, owner supplied a CC-BY model):** "First Person hands rigged" by David Fischer (CC BY 4.0, credit recorded verbatim) is the first-person hand (`public/assets/models/hands_fp.glb`). The Free Standard hand of §12 ("Rigged hand - Game model", Lorenzo Drago) was **removed completely at the owner's request, like the three Sketchfab Standard buildings**: code (`DRAGO_SPEC`, sleeve, `?hand=old`), converted file, manifest and credit record, `.gitignore` line, the old-hand-only debug tools and the hand part of `process-viewmodel.mjs`; the owner's original download and my untouched copy went to the Recycle Bin. It was never committed or pushed, and no release blocker remains in the credits. `HandRig` is model-agnostic (`HandSpec`: bone names, frame measured from the rest pose, one arm kept), the grip is contact-fitted (fist: fingers wrap over the top of the barrel, 60+ skin vertices touching, none sinking in), the optional second hand is the mirrored first. The new hand is untextured, so it looks smoother than the old one; the skin tone is `skinColor` in `HandRig.ts`. Owner reference image for the pose: `image refs/abandoned corridor hand torch.png` (local only).
