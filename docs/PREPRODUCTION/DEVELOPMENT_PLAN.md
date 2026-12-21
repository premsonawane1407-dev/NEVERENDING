# DEVELOPMENT PLAN — THE NEVERENDING

> **STATUS 2026-12-18: PLAN APPROVED; blocking questions answered — see `DECISIONS.md` (authoritative where it differs from this file).** Phase 0 is being closed out; Phase 1 is being *prepared* (`PHASE1_PLAN.md`, `TOOLCHAIN_REPORT.md`) and its build starts only on the owner's go-ahead.
> Original text follows. Effort sizes are relative, not calendar promises.
> Effort sizes are relative (S / M / L / XL), not calendar promises. Acceptance numbers are *targets to be validated*, not claims.

## 1. Principles for the whole project
1. **Look first, then systems.** A visual go/no-go after Phase 1 (the "Camera Lab") decides whether the art direction and budget are viable before gameplay is built on top.
2. **One street, done properly** (your own priority). A single 100 m "golden street" is perfected first, then generalised into the segment kit.
3. **Creature appearance is a plug-in.** The AI is written against an interface and tested with a stub; Hollow and image-creature are two implementations.
4. **Measure before claiming.** Each phase ends with a measured perf snapshot on Tier A and Tier B (dev laptop dGPU + iGPU).
5. **Every phase ends with a report** (implemented, files, assets downloaded, tests passed, limitations, remaining) and **waits for your sign-off** before the next phase.
6. **Dependencies and assets are added only when a phase needs them**, each with a recorded reason and licence.

## 2. Milestones

| Milestone | After phase | What you can do | Status label |
|---|---|---|---|
| **M0 Plan approved** | 0 | Review documents, answer questions | — |
| **M1 "Look Test"** | 1 | Fly/walk a small test street in the Camera Lab; compare 6 render modes; read perf numbers | Non-playable lab — **BUILT 2026-12-19, awaiting owner go/no-go** (`PHASE1_REPORT.md`) |
| **M2 "Walk the Street"** | 3 | Walk the golden street with the physical camera, no creature | Explorable |
| **M3 "Hunted"** | 4 | Creature + AI + catch + game-over + retry (default Hollow) **+ minimal environmental audio bed (pulled forward from P6 per DECISIONS §6)** | **First playable loop = the owner's "first playable milestone / vertical slice"** |
| **M4 "Your Friend Hunts You"** | 5 | Upload an image and be chased by it | **First Playable Version (FPV)** |
| **M5 "Release Candidate"** | 8 | Audio, events, full UI, cinematic death, presets, tested production build | RC |
| **M6 "Expansion"** | 9 | Valley, Backrooms, selector | Post-release |

## 3. First playable vs postponed

| Essential for FPV (M4) | Postponed (RC or later) |
|---|---|
| One polished street (segment kit, streamed) | Valley, Backrooms, environment selector (P9) |
| Player controller + physical-camera core (lens pass, exposure, spring camera) | Compression-artefact polish, focus pulls / DOF (P7–P8) |
| Hollow 3-D with LOD0/1/2 + custom-image creature, same AI | Enterable interiors; Rapier |
| Six-state AI + Encounter Director + basic Unnatural Pause | Full first-person torso (hands + flashlight only) |
| Core audio: ambience, footsteps, heartbeat, creature distance mix | Occlusion polish, rain, music/stingers |
| 5–6 horror events (flicker, lights-off, distant silhouette, door, behind-you sound, fog thickening) | Night lighting preset |
| Menu, HUD, settings, pause, game-over, customiser, records, restart w/o reload | WebGPU evaluation; extra accessibility options beyond basics |
| Low/Medium/High presets + dynamic resolution + perf panel | Credits polish (basic credits page is in FPV because CC-BY requires it) |

## 4. Phase-by-phase plan

> **Format for every phase:** Objectives · Systems · Required assets · Dependencies (libraries/tools) · Files/modules · Technical challenges · Performance considerations · Depends on · Acceptance criteria · Testing.

---

### PHASE 0 — Discovery and pre-production *(this document set)*  ·  Size S

| | |
|---|---|
| **Objectives** | Understand the whole vision; inventory and analyse materials; identify feasibility, risks and decisions; produce the plan. |
| **Systems** | None. |
| **Required assets** | None downloaded. |
| **Dependencies** | None installed. |
| **Files/modules** | `docs/PREPRODUCTION/*` (8 files). |
| **Technical challenges** | Conflicting references (region/light); missing house/vehicle assets; undefined reference hardware. |
| **Performance considerations** | Define tiers and budgets up front. |
| **Depends on** | — |
| **Acceptance** | You have read the plan; the questions blocking Phase 1 (**Q1, Q2, Q3, Q4, Q7, Q8**) are answered; plan approved (possibly with changes). Q5 is needed before Phase 2, Q9 before Phase 3, Q6 before Phase 4. |
| **Testing** | n/a. *Carry-over tasks once approved:* install/verify Node toolchain; decide on `toktx`; build the Sketchfab shortlist for review; write `ART_DIRECTION.md`. |
| **Close-out status (2026-12-18)** | Plan approved, Q1–Q16 answered (`DECISIONS.md`). Carry-over tasks produced: `TOOLCHAIN_REPORT.md`, `ASSET_SHORTLIST.md`, `ART_DIRECTION.md` (proposal), `HOLLOW_CONCEPT.md` (proposal), `PHASE1_PLAN.md`. Phase 0 is formally closed when you have reviewed the three proposals. |

---

### PHASE 1 — Rendering and visual prototype ("Camera Lab")  ·  Size L

| | |
|---|---|
| **Objectives** | Prove the look *and* the performance envelope before building gameplay. Produce the six mandated comparisons (raw / final / FX off / FX on / Low / High). Decide: custom lens pass vs pmndrs; InstancedMesh vs BatchedMesh; exposure method; overscan size; whether the art budget is viable. |
| **Systems** | Vite + TS scaffold; `Renderer` (WebGL2, half-float target, overscan); `LensPass` uber-shader (barrel, CA, vignette, grain, dust, gated glitch, motion smear); `Exposure` (GPU 1×1 adaptation); fog + sky; 1 directional shadow; flashlight spot + cone; layered ground material (asphalt + crack/puddle masks + analytic streetlight specular); minimal asset loader (GLTF + KTX2 + meshopt); debug/perf panel; free-fly + simple walk camera; a **stand-in creature** (capsule/placeholder GLB) at several distances. |
| **Required assets** | ≈3 road/sidewalk materials; 1 HDRI (1k); 1 streetlight; 1 car (`covered_car`); 2–3 house candidates (greybox first, then the real shortlist); 1 fence; 1 pole; a handful of vegetation cards. **Small set only.** |
| **Dependencies** | `three@0.187.x`, `@types/three`, `vite`, `typescript`; dev: `vitest`, `playwright`, `@gltf-transform/cli`; optional dev: `lil-gui`, `stats-gl`; `postprocessing` **only if** the spike justifies it. |
| **Files/modules** | `src/core/*`, `src/camera/{PhysicalCamera,LensPass,Exposure,Presets}.ts`, `src/fx/{Fog,LightPools}.ts`, `src/assets/*`, `src/world/Lab.ts`, `tools/assets/*`, `tools/perf/*`. |
| **Technical challenges** | Making asphalt/fog/light look like W2/W4 rather than "a demo"; overscan vs fill-rate; exposure feel; KTX2 toolchain; getting a usable **house** into the scene. |
| **Performance considerations** | First measured frame-time/draw-call/VRAM numbers on Tier A *and* B; lens pass cost with overscan; dynamic-resolution prototype. |
| **Depends on** | Phase 0 approval; Q1, Q2, Q3, Q4, Q7, Q8 answered. |
| **Acceptance** | (1) Six comparison renders produced and reviewed by you, **including an intensity ladder (0/25/50/75/100 %) for Documentary and Bodycam presets** (Q4). (2) The final render **improves perceived realism vs raw without being darker or blurrier** (your own criterion; judged on side-by-side stills and live). **(2b) The FX-off render must itself already look convincing — the world may not depend on post-processing (DECISIONS Q4).** (2c) Typed `Settings` schema exists with the player-facing graphics options listed in DECISIONS §3. (3) Measured frame-time stats on Tier A and B recorded; no un-measured claims. (4) Go/no-go decision on art budget. (5) Lens effects each toggleable; each cheap enough per §6 budgets. |
| **Testing** | Visual A/B captures with fixed seed and camera path; Playwright headed-Chrome perf capture (avg/p95/p99 frame time, `renderer.info`); toggle every effect and record cost; Tier A vs Tier B comparison; console-error check. |

---

### PHASE 2 — Player movement and physical camera  ·  Size M

| | |
|---|---|
| **Objectives** | A body that feels physical but never fights the mouse. |
| **Systems** | Pointer lock (raw input), `PlayerController` (kinematic capsule, acceleration/deceleration, sprint as a speed multiplier — no stamina, DECISIONS Q5 ⚑), `CameraMotion` layered spring-dampers (breathing, walk/sprint bob, turn lag, settling, weight shift, collision bump, curb/step landing), flashlight (toggle, cone, sway), hands+flashlight view-model (own FOV/near plane), collision against test colliders, footstep event hooks, camera-comfort settings (per-source intensity, master slider, reduce-motion preset), gameplay-driven lens modulation (sprint, bright look, etc.). |
| **Required assets** | Hands/arms (Quaternius base or procedural), flashlight model (`pastic_torch_6v`). |
| **Dependencies** | None new. |
| **Files/modules** | `src/player/*`, `src/camera/CameraMotion.ts`, `src/physics/Collision2D.ts`, `src/ui/screens/Settings*`. |
| **Technical challenges** | Spring tuning without motion sickness; separating aim from visual offsets; hands not clipping walls; consistent fixed-step integration; decision on camera height (Q5). |
| **Performance considerations** | Zero per-frame allocations; fixed-step cost < 0.3 ms. |
| **Depends on** | Phase 1 (renderer/camera shell); Q5 answered. |
| **Acceptance** | Mouse look has no perceptible added latency (aim path unsmoothed); every motion source can be turned to 0 and the game is playable; roll never exceeds the configured limit; no sticking on corners; sprint is a plain speed multiplier (**no stamina in v1**, DECISIONS Q5 ⚑); you judge it "a person, not a drone" with the default settings. |
| **Testing** | Unit tests for spring solver stability (stamina tests dropped, see DECISIONS Q5 ⚑); scripted input playback; collision corner/slide tests; measured input-to-photon proxy (aim path bypasses springs — assert in test); 10 min comfort session; reduce-motion preset check. |

---

### PHASE 3 — First abandoned street environment  ·  Size XL (the heart of the project)

| | |
|---|---|
| **Objectives** | One street that "looks like somewhere I could visit" (D §12). First hand-perfect a **100 m golden street**, then generalise into the segment kit with deterministic streaming. |
| **Systems** | `ART_DIRECTION.md` (architecture, road widths, lot sizes, palette, damage rules, lighting) written *first*; road/sidewalk/curb geometry; layered ground material (base + crack + patch + puddle + edge vegetation + debris clusters); house placement with consistent setbacks; vehicles (placement rules: driveway, curb, abandoned mid-road); utility poles + **procedural catenary wires**; streetlights (emissive + light pools + flicker); fences, mailboxes, signs, bins, bike (set-pieces per segment); vegetation (instanced cards, trees, overgrowth encroaching from edges); distant silhouette layers; sky/fog/IBL; collision data per segment; `ChunkManager` (ring buffer, pooling, time-sliced build, floating origin, seeded variation); culling/LOD; disposal tracking; **8–12 authored segments + connectors**; 4–6 storytelling set-pieces. |
| **Required assets** | The curated library per `ASSET_AUDIT.md` §8 (3–5 houses, 3 vehicles, 5–8 props, 3–4 trees, 2–3 fences, 2 streetlights, 6–10 materials, decals). Processed through the pipeline; manifest complete. |
| **Dependencies** | None new (assets + pipeline). |
| **Files/modules** | `src/world/{EnvironmentRegistry,EnvironmentDefinition,ChunkManager,SegmentKit,Placement}.ts`, `src/world/environments/street/*`, `src/fx/{Decals,Particles}.ts`, `docs/ART_DIRECTION.md`, `docs/ASSET_MANIFEST.md`, `docs/PROCEDURAL_GENERATION.md`. |
| **Technical challenges** | Coherence (scale, style, one region); no visible repetition from a small kit; streaming without hitches; deterministic generation; houses that survive close inspection; poly/texture budgets; overgrowth that looks grown, not scattered. |
| **Performance considerations** | Draw calls ≤ 250 (A) / 150 (B) in the busiest view; triangle and VRAM budgets; chunk build ≤ 2 ms/frame; flat heap during a 30-min walk. |
| **Depends on** | Phases 1–2; Q1, Q2, Q7, Q9 answered; asset shortlist approved. |
| **Acceptance** | (1) You can stand still, inspect a house/road/streetlight and judge it believable. (2) 30-minute walk: no pop-in noticeable inside the fog band, no frame-time spikes > 50 ms, no heap growth trend. (3) Same seed ⇒ identical world; different seeds visibly differ in dressing. (4) Every placed object has a placement rule (no floating/intersecting objects found in a scripted audit). (5) Asset manifest has no missing licence. (6) Measured perf within budgets on A (B within floor). |
| **Testing** | Seed-determinism unit tests; chunk ID/ring-buffer tests; automated "floating/intersecting object" audit (ray-down + AABB overlap) over N seeds; soak run with resource counters; screenshot set from fixed viewpoints per segment; Tier A/B perf run. |

---

### PHASE 4 — Default creature and AI  ·  Size XL

| | |
|---|---|
| **Objectives** | THE HOLLOW and a creature brain you can actually fear — behind an appearance-independent interface **and a multi-monster-ready framework** (`MonsterDefinition`, `CreatureSystem`, `CreatureHost`; DECISIONS §9). THE HOLLOW is the only monster built; the framework's extensibility is proven by a test-only fixture monster, not by designing a second creature. |
| **Systems** | **Multi-monster framework first** (`MonsterDefinition` with behaviour / locomotion+collider / appearance+animation / audio / encounter / difficulty / capture-sequence profiles, `MonsterRegistry`, `SpecialBehaviour` plug-in point, read-only `CreatureHost` for player & world; Hollow registered as the sole entry). **Appearance contract** + minimal `ImageAppearance` billboard (proves independence early); `CreatureBrain` FSM (DORMANT, OBSERVING, STALKING, HUNTING, CHASING, ATTACK) with all tunables (detection distance, speeds, attack distance, aggression, encounter frequency); **Encounter Director** (frequency, observation/stalk durations, chase initiation, disappearance, cooldowns); `Perception` (view cone + 2-D LOS); **Unnatural Pause**; `CreatureBody` (kinematic, stuck recovery, world-coordinate position independent of chunks); `DifficultyManager`; catch detection + minimal game-over/retry; Hollow model (CC0 base + proportion scaling), LOD0/LOD1, **LOD2 impostor atlas** (runtime-rendered), per-behaviour animation (library clips + procedural head tilt/asymmetry/limb offsets), distance-based LOD with dithered cross-fade; debug visualisation (state, view cone, LOS, steering). |
| **Required assets** | Quaternius Universal Base Characters + Universal Animation Library (verify finger bones); material (ash-grey, near-black). Concept references for the Hollow (Q6). |
| **Dependencies** | None new (GLTFLoader already present). |
| **Files/modules** | `src/creature/framework/*`, `src/creature/monsters/hollow/*`, `src/creature/shared/*`, `docs/CREATURE_AI_SPECIFICATION.md`. |
| **Technical challenges** | Hollow identity vs the famous creepypasta silhouette; stretched-rig artefacts (non-uniform bone scaling); "fearful, not silly" motion with few clips; never teleporting visibly; avoiding stuck states; tuning pacing so it is tense not annoying; max-proximity performance. |
| **Performance considerations** | LOD0 ≤ ≈15 k tris, LOD1 ≈ 4–6 k, LOD2 = 1 quad; ≤ 60 bones LOD0, ≤ 25 LOD1; skinning only inside LOD distance; max-proximity frame time measured (H §G). |
| **Depends on** | Phase 3 (colliders/chunks), Phase 2 (player); Q6 answered. |
| **Acceptance** | (1) The brain runs headless against a stub appearance and passes the FSM suite. (2) Over 100 simulated sessions per difficulty setting: **zero stuck events > 5 s, zero visible teleports** (visibility audit), encounter frequency within configured bounds. (3) Pause triggers only under the stated conditions and respects cooldowns. (4) No LOD pop noticeable on video review. (5) Catch → game-over → retry loop works without reload. (6) Measured max-proximity frame time within budget. **(7) Extensibility evidence (DECISIONS §9): a test-only fixture monster with different speeds, collider, special behaviour and capture-sequence id runs through the unchanged framework, player and world; an import-boundary test proves `player/` and `world/` never import `creature/monsters/*`; swapping the Hollow's appearance for a stub changes no AI/collision result (determinism test). The fixture is not shipped.** |
| **Testing** | Unit tests for every transition and guard; deterministic seeded simulation harness (100+ runs) logging stuck/visibility violations; visual debug review; LOD distance sweeps; max-proximity perf test; manual playtest log. |

---

### PHASE 5 — Custom creature upload system  ·  Size L

| | |
|---|---|
| **Objectives** | The signature feature, as a **real gameplay system**: an uploaded face/body is what chases you. |
| **Systems** | Validation (magic bytes, type, size ≤5 MB, decoded dimensions, pixel cap), processing (orientation, downscale ≤1024², re-encode, EXIF stripped), crop/position/scale/horizontal-offset editor, **three modes** (full-body, face, silhouette shader), feathered-mask option for opaque photos, miniature 3-D preview using the *game's* appearance code, IndexedDB persistence + reset to default + remove, texture lifecycle (load/dispose/mipmaps), fog/lighting integration, billboard orientation, distance scaling, bob/distortion, privacy notice ("never leaves this device"). |
| **Required assets** | None (test images generated/provided by you; do not use anyone's photos). |
| **Dependencies** | None new. |
| **Files/modules** | `src/creature/upload/*`, `src/creature/shared/ImageAppearance.ts`, `src/ui/screens/CreatureCustomizer.ts`. The upload is applied as an **appearance override** of a `MonsterDefinition` (`definition.withAppearance(...)`), so the image inherits that monster's brain, locomotion, audio, encounter and difficulty profiles (DECISIONS §9 rule 5). |
| **Technical challenges** | Making a flat image menacing; good crop UX; Silhouette mode on non-transparent photos; HEIC; transparency edge halos; memory of big images; quota/persistence errors. |
| **Performance considerations** | One texture ≤1024² (≈4–5 MB VRAM with mips); disposed on change; billboard overdraw. |
| **Depends on** | Phase 4. |
| **Acceptance** | (1) Upload → preview → confirm → the image appears in the world, stalks, hunts and **catches** using the identical brain/body as the Hollow. (2) Invalid/oversize/mislabelled/corrupt/animated/SVG files are rejected with clear messages. (3) Image persists across reload; reset restores the Hollow; removing deletes stored data. (4) No network request carries the image (verified in devtools). (5) Changing images repeatedly does not grow VRAM/heap. |
| **Testing** | Validator unit tests incl. fuzzed headers; Playwright upload flow; network-panel assertion (no outbound requests); persistence reload test; 50× swap leak test; visual check of the three modes on transparent PNG, selfie JPEG, meme WebP. |

---

### PHASE 6 — Audio and horror events  ·  Size L

| | |
|---|---|
| **Objectives** | Make the world sound alive and the creature audible before it is visible. |
| **Systems** | `AudioEngine` (buses, limiter, mute/volumes, resume on gesture); ambience layers (wind, hum, birds, metal, distant noises) with randomised scheduler + cooldowns; player foley (footsteps by surface, sprint, breathing, heartbeat); creature audio driven by distance bands (faint → footsteps → breathing → heartbeat/distortion); distant-footstep-without-visual trick; spatial voices (panner, distance model); **occlusion** (LOS → low-pass/gain); **reverb zones** (generated IRs); **horror event system** (light flicker/off, distant silhouette, car alarm, door, sound from behind, fog thickening, creature revealed at safe distance) with pacing rules (cooldowns, anti-repeat, intensity budget tied to Encounter Director). |
| **Required assets** | Audio set per `ASSET_AUDIT.md` §4.9 (synth + CC0/CC-BY samples), manifest entries. |
| **Dependencies** | None (native Web Audio). |
| **Files/modules** | `src/audio/*`, `src/events/*`, `docs/AUDIO_DESIGN.md`. |
| **Technical challenges** | Sourcing; mixing so quiet moments stay quiet; avoiding repetition; occlusion cost; keeping events from clustering; autoplay policy. |
| **Performance considerations** | Voice cap (e.g. ≤ 24 active); occlusion raycasts ≤10 Hz; no per-frame node creation. |
| **Depends on** | Phases 3–5. |
| **Acceptance** | Audio demonstrably changes with creature distance in all four bands; no event repeats within its cooldown; no two high-intensity events within the configured gap; indoor/outdoor and behind-wall muffling audible; mute and volume sliders work; no clipping (limiter). |
| **Testing** | Scripted distance sweep with audio-graph assertions (gain/filter values per band); scheduler unit tests (cooldown, anti-repeat, intensity budget); listening review; CPU usage of audio thread; autoplay test in fresh profile. |

---

### PHASE 7 — Cinematic sequences and game UI  ·  Size M–L

| | |
|---|---|
| **Objectives** | Premium horror presentation and the full flow. |
| **Systems** | Main menu with **live atmospheric background** (the street render), Start / Customise / Settings / Credits / (Environment — disabled until P9); HUD (timer, distance, optional danger indicator; no stamina in v1); settings (sensitivity, master/music/SFX, graphics preset + individual sliders, render scale, camera-effects intensity/toggles, accessibility); pause; **death sequence** (camera reaction, attack, controlled shake, intense sound, brief distortion, transition ≤ ~4–5 s) with compression-artefact/CA/glitch event effects; game-over ("YOU WERE CAUGHT", survival time, distance, best, Retry, Main menu); records + localStorage; credits page with CC-BY attributions; first-run benchmark → recommended preset; optional bodycam HUD overlay (if wanted). |
| **Required assets** | Fonts (OFL), small UI SFX. |
| **Dependencies** | None. |
| **Files/modules** | `src/ui/*`, `src/systems/{SaveManager,Records,QualityManager}.ts`, `src/camera/Presets.ts`. |
| **Technical challenges** | Death sequence short but memorable; photosensitivity safety for glitch/flicker; UI not looking like SaaS; pointer-lock/pause/focus edge cases. |
| **Performance considerations** | DOM overlay over a WebGL canvas: avoid layout thrash; no UI updates per frame beyond textContent of 3 fields. |
| **Depends on** | Phases 4–6. |
| **Acceptance** | Full loop menu → play → pause → die → retry/menu → play again with no reload and no leaked resources; settings persist; reduce-flash/reduce-motion toggles exist and work; death sequence reviewed by you; all CC-BY assets credited. |
| **Testing** | Playwright E2E for the full flow and settings persistence; focus-loss/pointer-lock-exit tests; 20-cycle restart leak test; keyboard-only menu navigation check; photosensitivity review (no > 3 flashes/second). |

---

### PHASE 8 — Optimisation and testing  ·  Size L

| | |
|---|---|
| **Objectives** | Turn "works" into "ships". |
| **Systems** | Profiling passes (CPU/GPU, draw calls, VRAM); adaptive resolution tuning; benchmark-driven preset recommendation; shader-compile prewarm; memory-leak soak (≥60 min); cross-browser pass (Chrome, Edge, Firefox, Safari best-effort); input edge cases; load-time budget; production build (Vite, hashed assets, Brotli, caching headers guidance); error handling (WebGL context loss, audio failure, storage quota); final art/lighting polish; optional **WebGPU evaluation** and optional DOF/focus pull; `PERFORMANCE_GUIDE.md`, `TESTING_PLAN.md`. |
| **Required assets** | None new. |
| **Dependencies** | None (maybe none removed). |
| **Files/modules** | `tools/perf/*`, `src/systems/QualityManager.ts`, `docs/PERFORMANCE_GUIDE.md`, `docs/TESTING_PLAN.md`. |
| **Technical challenges** | Iterating on real hardware limits; iGPU floor; avoiding last-minute feature creep. |
| **Performance considerations** | This phase *is* the performance phase: confirm budgets or revise them honestly. |
| **Depends on** | Phases 1–7. |
| **Acceptance** | Measured results published: Tier A meets its target (or the gap is stated); Tier B meets the floor on Low/Medium; 60-min soak shows flat heap and stable `renderer.info.memory`; no console errors in a 30-min session; production build runs from static hosting; **no known critical bugs**. |
| **Testing** | Playwright perf scripts (headed, GPU-enabled); soak harness; cross-browser matrix; fault injection (context loss, denied storage); final acceptance checklist from O §18. |

---

### PHASE 9 — Additional environments  ·  Size XL (each)

| | |
|---|---|
| **Objectives** | Prove the architecture: add **Valley** and **Backrooms** without rewriting the engine; environment selection. |
| **Systems** | `EnvironmentRegistry` entries; Valley (terrain/height chunks, hills, strange trees, poles, distant silhouettes, heavier fog); Backrooms (modular rooms, endless corridors, fluorescent light rhythm, yellowed wallpaper, carpet, strange connections; its own creature-appearance tuning and audio set); per-environment lighting scenario, exposure presets, audio set, event set; environment selector UI. |
| **Required assets** | Valley: terrain textures, trees, rocks; Backrooms: wallpaper/carpet/ceiling tiles (ambientCG Wallpaper/Carpet sets already identified), lights. |
| **Dependencies** | Possibly Rapier **only if** interiors with stairs/dynamic props are added (decision gate). |
| **Files/modules** | `src/world/environments/{valley,backrooms}/*`, `src/ui/screens/MainMenu` selector. |
| **Technical challenges** | Backrooms perf (many lights ⇒ emissive tricks + baked-looking light); procedural layout without dead-ends; valley draw distance. |
| **Performance considerations** | Same budgets per environment; reuse camera/lens/audio systems unchanged. |
| **Depends on** | Phase 8 (stable engine and budgets). |
| **Acceptance** | Each environment loads and plays with the **same** creature/AI/upload/camera systems; switching environments leaks no resources; each passes its own perf and soak checks. |
| **Testing** | Per-environment seed determinism, perf and soak; environment-switch leak test; E2E selection flow. |

## 5. Dependency graph (phases)

```
P0 ─► P1 ─► P2 ─► P3 ─► P4 ─► P5 ─┬─► P6 ─► P7 ─► P8 ─► P9
                         (AI needs P3 colliders)   └─ (P6 can start audio synth in parallel with P5)
```
Parallelisable without conflict: asset curation (P3) alongside P2; audio synthesis (P6) alongside P5; documentation throughout.

## 6. Cross-phase quality gates (apply to every phase)
* Builds with zero TypeScript errors; zero new console errors in a 10-min session.
* No per-frame allocations in hot paths (checked by an allocation probe or review).
* Every GPU resource created has a matching disposal path (resource tracker counters flat in soak).
* Every new asset has a manifest line (source URL, licence, author, size, resolution/polys, use).
* Perf snapshot on Tier A + B appended to `docs/PERF_LOG.md`.
* Phase report delivered; you approve before the next phase starts.

## 7. Documents produced along the way (from O §16)
`GAME_DESIGN_DOCUMENT` (P3/4) · `TECHNICAL_ARCHITECTURE` (P1, kept current) · `CREATURE_AI_SPECIFICATION` (P4) · `PROCEDURAL_GENERATION` (P3) · `ART_DIRECTION` (before P3) · `AUDIO_DESIGN` (P6) · `ASSET_MANIFEST` (from first download) · `PERFORMANCE_GUIDE` (P1→P8) · `TESTING_PLAN` (P1→P8) · `DEVELOPMENT_ROADMAP` (this plan, maintained).

## 8. Risks and the phase that retires each
| Risk | Retired in |
|---|---|
| Art budget not viable (assets/looks) | Phase 1 go/no-go |
| Toolchain (TS 7 / Vite 8 / KTX2) | Phase 1, day 1 |
| Camera feels like a VHS filter | Phase 1 comparison + Phase 2 |
| Houses/vehicles not convincing | Phase 3 shortlist review |
| Creature not scary / silly | Phase 4 playtests |
| Appearance independence not real | Phase 4 (two appearances early) |
| Streaming hitches / leaks | Phase 3 soak, Phase 8 |
| Audio sourcing/licensing | Phase 6 + manifest |
| Performance on iGPU | Phases 1, 3, 8 |
