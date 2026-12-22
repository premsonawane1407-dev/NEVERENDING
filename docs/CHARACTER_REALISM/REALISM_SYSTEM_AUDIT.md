# Character realism: audit of the existing project (2026-12-22)

Required by the owner's technical brief (`assets from user/horror character/the Huntress/3.txt`, section 2) before any larger implementation.

## What already exists and will be reused
| Area | State | Reuse |
|---|---|---|
| Renderer | Three.js r187, WebGL2, `LabRenderer` (scene target with MSAA, own lens pass: Documentary / Bodycam, ACES filmic tone mapping, exposure adaptation, dynamic resolution), view-model overlay pass | The character is an ordinary scene object: it gets the same camera effects, fog and exposure. Nothing in the lens pass is character-specific and nothing should be. |
| Lighting | overcast dusk environment, directional "sun" (shadowed), lamp / porch lights as registered atmosphere lights, flashlight SpotLight with shadow map (distance 70 m, angle 0.36 rad) and a volumetric beam | Character meshes cast / receive shadows, so the torch reveals her naturally. |
| Fog | `patchMaterial(mat, { fog: 'normal' })` (shared fog uniforms) | Applied to the character material (`CharacterModel`). |
| Asset loading | `AssetLoader` (GLTF + KTX2 + meshopt), `disposeGroup`, shared-resource flags | New `AssetLoader.character()`; characters are disposed through `CharacterModel.dispose()`. |
| LOD / streaming precedent | `TreeLod` (distance tiers), city units, frame-sliced builds, shader warm-up (`city/WarmUp.ts`) | Character LOD follows the same idea; characters must be added to the warm-up so their shader does not compile mid-game. |
| Skeletal posing precedent | `player/HandRig.ts` poses a skinned mesh procedurally (bone groups, vertex groups, contact fit) | Pattern for procedural secondary motion; not a general animation system. |
| Tools | `tools/city/citybench.mjs` (frame times on a walk), `drawprof`, `stillset` + `stilldiff` (pixel proof), `vram`, `tools/perf/playshot.mjs` (stills) | Character performance and look are measured with the same tools. |
| Tests | vitest (162), end-to-end suites | Character pipeline gets unit tests when the logic stabilises (retopo, masks, stage). |

## What does not exist yet
- Any **rig** for a human character and any **animation system** (no `AnimationMixer` anywhere in `src/`): clips, blending, procedural breathing, head look, foot locking.
- A **character material system** (skin scattering approximation, sweat, wet / dry blood, fabric sheen, hair highlights, eye shading), and region masks.
- Facial expression and eye / blink controllers (the generated faces have no morph targets and no eye meshes).
- Secondary motion (hair, skirt) and the encounter / haunting AI for her.

## Adaptation of the brief
- The brief's folder layout is followed in spirit: `src/characters/` (`CharacterModel`, `CharacterStage` done), later `realism/`, `animation/`, `huntress/`; the AI stays separate from the visual layer.
- The brief assumes separate eye / hair / dress meshes may exist; these files have **one mesh, one material**, so realism features are driven by baked masks and UV regions instead (`MODEL_VALIDATION.md`).
- Free tools named in the brief (Tripo, AccuRIG, Mixamo, Cascadeur) need the owner's accounts / downloads and licence checks (Cascadeur's free tier is non-commercial). The in-repo path
  (own auto-rig + procedural animation) is documented as an alternative in the owner message of 2026-12-22.

## Proposed order
1. (done) Validation + retopology + bake, three LODs per state, look-dev stage in the street.
2. Skeleton: Mixamo-compatible bone names and auto-weights on LOD0, LODs inherit.
3. Material realism pass on the baked maps (skin / sweat / blood / fabric / hair), tested under flashlight, streetlight, fog and the Bodycam preset.
4. Animation: idle + breathing + head / eye look first (Stage 1 "sighting" needs almost no locomotion), then crying, then pursuit.
5. LOD + performance measurement with the existing tools.
6. Encounter integration (Stage 1 sighting that vanishes when approached), after the Hollow's framework exists.
