# REQUIREMENTS ANALYSIS — THE NEVERENDING

> Consolidates all five text documents and the reference images. Nothing from the source documents is dropped silently: every idea appears either as a numbered requirement or in the **Idea Ledger** (§6) with a phase or an explicit reason.
> The original documents are untouched; this file only adds analysis.

## 0. How to read this document

**Source tags**

| Tag | Document |
|---|---|
| **O** | `early idea beginnings.txt` — original master spec (§ numbers are the spec's own) |
| **V** | `VISUAL REALISM EXPANSION.txt` |
| **H** | `THE HOLLOW.txt` (sections A–H) |
| **D** | `more discussion with ai.txt` — advisory transcript |
| **R** | `2.txt` — resources + the three "insist" points |
| **B** | the pre-production brief for this stage |
| **IMG** | reference images |

**Status labels** (the brief asks to keep these distinct)

| Label | Meaning |
|---|---|
| **REQ** | Existing requirement stated in your documents |
| **REC** | My technical recommendation (not yet approved) |
| **OPT** | Optional / future feature |
| **UNR** | Unresolved — needs your decision |

**Scope labels**: **FPV** = needed for the First Playable Version · **RC** = needed before a release candidate · **POST** = after release / Phase 9.

**Precedence assumption** (confirm or correct): B (this brief) > R (your three insist points) > H and V (later expansions) > O (original). D is rationale, not binding, unless an idea was repeated in V/H.

## 1. Vision and non-negotiables

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| VC-01 | Browser-based first-person psychological-horror survival game; the player is in an apparently endless place and something follows them | O §0, B §2 | REQ | FPV |
| VC-02 | Being caught ends the game; the primary mode is endless survival | O §1 | REQ | FPV |
| VC-03 | Feel like a genuine, carefully developed horror game, not a browser experiment or a Backrooms clone | O, B | REQ | all |
| VC-04 | Recreate the *perception* of BODYCAM-style realism with optimised WebGL — **not** UE5 fidelity | V, D, B §2 | REQ | all |
| VC-05 | "Feel as if watching real footage from a physical camera walking through an actual abandoned location" | V | REQ | all |
| VC-06 | Psychological horror over constant jump-scares; restraint, pacing, cooldowns | H §H, O §8 | REQ | all |
| VC-07 | **The custom monster must be a real gameplay system** — the uploaded image appears in the world, moves, stalks and catches the player (not a menu gimmick) | R point 1, O §3 | REQ | FPV |
| VC-08 | Don't overuse effects; environment, lighting, fog and sound carry the fear | R point 2, O §6 | REQ | all |
| VC-09 | **Build the street first**; one excellent environment before any others; don't spend days downloading hundreds of assets | R point 3, O §2, D §12 | REQ | all |
| VC-10 | Original creature/environment; no copied horror characters, ripped assets or copied maps | O §14, H §A | REQ | all |
| VC-11 | Runs in desktop browsers with no backend; uploaded photos stay local | O §3 privacy, O §18 | REQ | all |
| VC-12 | Performance is non-negotiable; do not promise 60 FPS without testing | B §9, O §15, H §G | REQ | all |
| VC-13 | Asset-first workflow: user does not use Blender | V §2, B §7 | REQ | all |
| VC-14 | Think like a technical director; honest reporting; never claim an untested feature works | B §14, O §18/§19 | REQ | all |

## 2. Gameplay, controls and player

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| GP-01 | Spawn in an isolated environment, explore freely, sprint to escape, be hunted | O §1 | REQ | FPV |
| GP-02 | Controls: W/A/S/D move, mouse look, **Shift sprint**, **Esc pause**, pointer lock | O §5 | REQ | FPV |
| GP-03 | Sprint stamina; natural acceleration/deceleration; responsive movement | O §5 | REQ | FPV |
| GP-04 | Proper collision: cannot walk through buildings, cars, poles, fences | O §5 | REQ | FPV |
| GP-05 | Track: survival time, distance travelled, highest personal score, number of encounters, best survival record | O §1 | REQ | FPV |
| GP-06 | Score definition ("highest personal score" vs "best survival record") | O §1 | **UNR** (minor) | FPV — assume score = f(time, distance, encounters survived) |
| GP-07 | Event-based environmental disturbances during play | O §1, §8 | REQ | FPV (core subset) |
| GP-08 | Flashlight (needed by V §6 and the V §10 test scene) — **no input binding or battery rule is specified** | V §6, §10 | **UNR** | FPV |
| GP-09 | "Landing response", "collision reaction" imply jumping/falling; **no jump or crouch key is specified** | V §5 | **UNR** | POST |
| GP-10 | Game must be playable start to finish: menu → play → caught → game over → retry/menu without page reload | O §1, §18 | REQ | FPV |
| GP-11 | Difficulty increases gradually with survival time | O §4 | REQ | FPV |
| GP-12 | Gamepad / touch / mobile | — | OPT (not requested; treat as non-goal) | POST |

## 3. Environments and world

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| EN-01 | Environment A "THE EMPTY STREET": abandoned suburban street, dark overcast sky, heavy fog, wet asphalt, old streetlights, abandoned vehicles, trees/overgrowth, houses with dark windows, broken fences, electrical poles + overhead wires, occasional flickering lights, strange distant silhouettes | O §2 | REQ | FPV |
| EN-02 | Coherent physical location — **not** a collection of random assets; intentional object placement; consistent scale | V §1/§3/§11, D §8, B §5 | REQ | FPV |
| EN-03 | Art-direction document: architecture, road dimensions, building proportions, scale, materials, lighting, palette, vegetation, damage, atmosphere; based on real photographs; no mixing of unrelated styles | V §1 | REQ | Phase 3 (pre-requisite) |
| EN-04 | Modular street segments each containing: road, sidewalks, props, lighting elements, randomised decoration, collision data | O §2 | REQ | FPV |
| EN-05 | Streaming: generate ahead, remove far behind, randomise suitable elements, keep world continuity, keep creature AI/position independent of chunk recycling | O §2 | REQ | FPV |
| EN-06 | No visible repetition: vary placement, lighting, materials, props, events | O §2, V §3 | REQ | FPV |
| EN-07 | Layered material variation — roads: base, normal, roughness, crack overlays, dirt, puddles, imperfections; buildings: weathering, dirt, window condition, paint damage; vegetation: irregular, varied size/orientation, controlled density | V §3 | REQ | FPV |
| EN-08 | Use decals, shader variation and instancing instead of extra geometry | V §3 | REQ | FPV |
| EN-09 | Environmental storytelling (open car door, house with one light, child's bicycle, hanging wires, sign pointing to nowhere, a distant house that looks occupied but never changes, distant structures) | V §3, D §1 | REQ | FPV (core) / RC (rest) |
| EN-10 | Distant silhouettes (buildings, poles, wires, trees) for depth | D §7, O §2 | REQ | FPV |
| EN-11 | Environment B "ENDLESS VALLEY" and C "BACKROOMS" — modular, future | O §2, B §5 | REQ (future) | POST |
| EN-12 | Architecture must let new environments be added without rewriting the game | B §8, V final | REQ | FPV (architecture) |
| EN-13 | **UNR:** is the world a linear street corridor or an open 2-D neighbourhood? Are any interiors enterable? Lighting scenario C (interiors) is described but no gameplay requires entering buildings | D §4, O §2 | **UNR** | FPV decision |
| EN-14 | Dedicated visual test environment: realistic road, several buildings, streetlights, vegetation, parked vehicle, fog, flashlight, default creature; renders: raw, final, FX off, FX on, low, high; compare | V §10 | REQ | Phase 1 |

## 4. Creature system

### 4.1 Architecture and customisation

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| CR-01 | AI, collision, world position and appearance are independent; AI never depends on whether the look is PNG, 3D or anything else | O §3, H §B | REQ | FPV |
| CR-02 | Default creature **THE HOLLOW** ships with the game | O §3, H, B §4 | REQ | FPV |
| CR-03 | Player replaces it with their own image (selfie, friend, transparent PNG, meme, creepy image) | O §3 | REQ | FPV |
| CR-04 | Upload UI: button, drag-and-drop, preview, crop/position, zoom/scale, horizontal position, reset to default, confirm, miniature 3-D preview | O §3 | REQ | FPV |
| CR-05 | Formats PNG/JPG/WebP; recommended ≤5 MB; validate type **and** decoded dimensions; handle invalid files gracefully | O §3 | REQ | FPV |
| CR-06 | Presentation modes: **Full-body** billboard; **Face** (large floating head-like entity); **Silhouette** (darkened; don't assume transparency) | O §3, B §3 | REQ | FPV |
| CR-07 | Billboard implementation: correct aspect, transparency, texture load/dispose, distance scaling, fog integration, orientation, bobbing, subtle distortion, shader treatment | O §3 | REQ | FPV |
| CR-08 | A single image has no back/side — hide the limitation with fog, darkness, framing, motion (do not fake a profile) | O §3 | REQ | FPV |
| CR-09 | Local-only processing; IndexedDB if persisted; option to remove image and restore default | O §3 | REQ | FPV |
| CR-10 | Future: animated sprite-sheets or real 3-D creatures can replace appearances | O §3 | REQ (extensibility) | POST |
| CR-11 | Custom creature uses the *same* stalking, hunting, collision and attack systems as the default | B §3 | REQ | FPV |
| CR-12 | Local persistence of the chosen image + settings (position, scale, mode) | B §3 | REQ | FPV |

### 4.2 THE HOLLOW (default)

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| HL-01 | 2.5–2.8 m tall; extremely thin; narrow shoulders; elongated arms and fingers; slightly elongated featureless head; unnatural head tilt; disturbing proportions | H §A | REQ | FPV |
| HL-02 | Ash-grey or near-black, desaturated; dark enough to blend into fog | H §A, O §3 | REQ | FPV |
| HL-03 | Recognisable as a small dark silhouette through fog | H §A | REQ | FPV |
| HL-04 | Original design; no copied creature | H §A | REQ | FPV |
| HL-05 | **UNR:** "tall, thin, long-limbed, featureless" overlaps strongly with a very widely known creepypasta figure; needs deliberate differentiators | H §A | **UNR** | before modelling |
| HL-06 | Hybrid LOD: **LOD0** full model + skeletal/procedural animation (close); **LOD1** simplified geometry/material/animation (mid); **LOD2** 2-D silhouette or billboard impostor (far); transitions without popping | H §B | REQ | FPV |
| HL-07 | Animations: Idle (motionless + occasional head move), Observing (head tilt), Stalking (slow unnatural walk), Hunting (asymmetrical), Chasing (aggressive), Attack (short, impactful capture). **Not** just faster playback; use procedural variation | H §C | REQ | FPV |
| HL-08 | Proposal wanted: optimised GLB, skeletal + procedural animation, distance LOD | B §4 | REQ (deliverable in TECHNICAL_FEASIBILITY) | — |
| HL-09 | **THE UNNATURAL PAUSE:** creature may stop when observed, change head angle, resume when the player looks away; use sparingly | H §H, B §4 | REQ | FPV |

### 4.3 Creature AI

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| AI-01 | States: **DORMANT** (far, occasionally visible in fog), **OBSERVING**, **STALKING** (slow approach, keeps distance, may vanish), **HUNTING** (more aggressive, uses sound/visual cues), **CHASING** (runs, aggressive footsteps, danger effects), **ATTACK** (at collision radius → cinematic jump-scare → game over) | O §4, B §1 | REQ | FPV |
| AI-02 | Dynamic speed; not always directly behind; sometimes disappears into fog; occasionally in peripheral vision; **never visibly teleports in front of the player**; consistent world coordinates; never stuck on geometry | O §4 | REQ | FPV |
| AI-03 | Configurable: detection distance, stalking/hunting/chase speeds, attack distance, aggression, encounter frequency | O §4 | REQ | FPV |
| AI-04 | Not a constant-speed follow script | O §4 | REQ | FPV |
| AI-05 | Gradual difficulty scaling over survival time | O §4 | REQ | FPV |
| AI-06 | Separate **Creature Encounter Director** controlling appearance frequency, observation duration, stalking duration, chase initiation, disappearance, randomised encounters, cooldowns | H §H | REQ | FPV |
| AI-07 | "It should not teleport visibly in front of the player" vs event "creature briefly appears in front of the player at a safe distance" — these coexist only if appearance happens inside fog/occlusion or by *revealing* (e.g., lights switch on) rather than popping in | O §4 vs §8 | REC (resolve via occlusion rules) | FPV |

## 5. Camera, movement, lighting, atmosphere

### 5.1 NEVERENDING PHYSICAL CAMERA (V §4, D §2)

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| CM-01 | Dedicated, modular camera system; each module independently configurable; reusable across street, valley, Backrooms | V §4, V final | REQ | FPV architecture |
| CM-02 | Lens: subtle barrel distortion, wide-angle perspective, edge softness, subtle chromatic aberration, vignette, fine film grain, minimal lens imperfections | V §4, B §6 | REQ | FPV |
| CM-03 | Exposure: gradual adaptation, bright-light clipping, highlight bloom, dark→bright and bright→dark adaptation, environment-dependent | V §4, D §2B | REQ | FPV |
| CM-04 | Imperfections: subtle sensor noise, controlled compression artefacts, occasional lens dust, slight motion blur, rare focus changes, context-sensitive degradation | V §4 | REQ | RC (artefacts/focus can be late) |
| CM-05 | Effects respond to gameplay: sprint ↑ motion-related FX; sudden bright light affects exposure; supernatural encounters → temporary image corruption; getting caught → strongest distortion | V §4 | REQ | FPV (sprint/exposure), RC (rest) |
| CM-06 | **Not** constantly distorted; combine effects into as few passes as practical; custom lightweight GLSL | V §4/§9 | REQ | FPV |
| CM-07 | Evaluate each effect: useful? expensive? combinable? contextual? optional? avoid? (deliverable) | B §6 | REQ | in TECHNICAL_FEASIBILITY §3 |
| CM-08 | "Physical camera rather than a floating camera with a VHS filter" | B §6 | REQ | all |
| CM-09 | Camera effects toggle + settings (also for motion comfort) | O §10, V §5 | REQ | FPV |
| CM-10 | Cinematic grade, controlled bloom, vignette, subtle grain, *occasional* CA; avoid excess | O §6 | REQ | FPV |
| CM-11 | Focus changes / depth of field: only scripted/encounter use; optional because expensive | D §2F | REC | RC/POST |
| CM-12 | Optional "bodycam HUD" (timestamp/REC overlay) — seen in `cam sim 1`, not requested | IMG | OPT | POST |
| CM-13 | Hard circular lens mask / letterbox — seen in Bodycam 4/6/tilts, conflicts with "subtle" | IMG vs V | **UNR** | Phase 1 decision |

### 5.2 Player movement (V §5, D §3)

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| PM-01 | Layered system: breathing, walking bob, sprinting movement, turning inertia, natural head tilt, body sway, acceleration/deceleration response, collision reaction, landing response | V §5 | REQ | FPV |
| PM-02 | Spring-damper + interpolation; avoid robotic smoothness; camera has slight physical independence from the body | V §5 | REQ | FPV |
| PM-03 | **Mouse look stays responsive**; no excessive shake; avoid motion sickness; provide settings | V §5 | REQ | FPV |
| PM-04 | Lightweight first-person body (shoulders, torso, arms) synchronised with camera; no floating hands | V §5, D §3D | REQ ("if possible") | RC |
| PM-05 | Camera motion sources: breathing, walk bob, sprint bob, turn inertia, tilt, collision, landing, horror events | D §3C | REQ | FPV |
| PM-06 | Camera height: real body-cam sits on the chest (see `cam sim 1`); the Bodycam game refs show eye-level hands. Not decided | IMG | **UNR** | Phase 2 |

### 5.3 Lighting and atmosphere (V §6–§7, D §4, O §6)

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| LT-01 | PBR materials, correct colour management, natural overcast illumination, carefully placed dynamic lights, **baked lighting for static geometry where practical**, atmospheric fog, subtle wet reflections, flashlight, limited shadows | V §6 | REQ | FPV |
| LT-02 | Three lighting scenarios: **A** overcast day, **B** night street (warm lamps, wet reflections, fog around lamps), **C** abandoned interiors (limited light, flashlight, dust) | D §4 | REQ (adopted) / which is first → **UNR** | A or B in FPV |
| LT-03 | Don't illuminate uniformly; avoid excessive real-time lights; use emissive + baked light where suitable; streetlight "pools" | V §6 | REQ | FPV |
| LT-04 | Streetlight realism via approximated IES-style falloff using baked textures/shader pools (not full photometric) | D §4 | OPT/REC | RC |
| LT-05 | Flashlight: central hot beam, soft edges, uneven falloff, subtle fog interaction, small camera-relative movement; not a plain white circle | D §4 | REQ | FPV |
| LT-06 | Fog: optimised layered/volumetric-*style*; atmospheric perspective (distance loses contrast & saturation); **not** uniformly opaque, not excessive | O §6, V §11, D | REQ | FPV |
| LT-07 | Rain, dust, sparse particles, water droplets, light-scattering approximation; pooled/instanced; no thousands of objects | V §7 | REQ | RC (rain optional) |
| LT-08 | Dirty glass without expensive transparency | D §7 | REQ | FPV |
| LT-09 | Occasional flickering lights; streetlights switching off; flicker as creature approaches | O §2/§8 | REQ | FPV |
| LT-10 | "Do not enable ray tracing" | H §D | REQ — satisfied by design (WebGL) | — |
| LT-11 | Baked lighting needs a tool the user does not have | V/H vs B §7 | **UNR** | Phase 1 decision |

## 6. Audio, events, death, UI

### 6.1 Audio (O §7, V §8, D §6)

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| AU-01 | Spatial audio: positional, distance attenuation, stereo panning, filtering, reverb zones, ambience, creature-proximity audio | V §8, O §7 | REQ | FPV (core) |
| AU-02 | Simple obstruction/occlusion; indoor vs outdoor behaviour | V §8, D §6 | REQ | RC |
| AU-03 | Environment sounds: wind, distant birds, electrical buzz, trees, metallic sounds, distant noises | O §7 | REQ | FPV |
| AU-04 | Player sounds: footsteps, sprinting, breathing, heartbeat | O §7 | REQ | FPV |
| AU-05 | Creature sounds: footsteps, breathing, distant growls, distorted noises, running, attack | O §7 | REQ | FPV |
| AU-06 | Dynamic with creature distance: far = faint, approaching = clearer footsteps, near = heavy breathing, critical = intense heartbeat + distorted audio | O §7 | REQ | FPV |
| AU-07 | Don't loop everything; randomised intervals + cooldowns | O §7 | REQ | FPV |
| AU-08 | Mute button, master/music/SFX volumes | O §7, §10 | REQ | FPV |
| AU-09 | Trick: play a distant footstep when the creature isn't visible | D §6 | REQ (adopted idea) | FPV |
| AU-10 | Audio sourcing from Freesound / OpenGameArt; check each licence | O §14 | REQ | Phase 6 |
| AU-11 | Music: the original lists "music volume" but no music requirement; D says don't use one continuous horror track | O §10, D §6 | **UNR (minor)** | RC — assume sparse stingers only |

### 6.2 Events and death sequence

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| EV-01 | Event system with randomised, paced events: streetlights switch off, distant silhouette, car alarm, strange sound from behind, fog thickens, light flickers near creature, distant door opens, creature appears at a safe distance; avoid repeats | O §8 | REQ | FPV (core) |
| DS-01 | Death sequence: camera reaction → attack animation/effect → controlled shake → intense sound → brief screen distortion → game-over; short enough to encourage retry | O §9 | REQ | FPV (minimal) / RC (full) |
| DS-02 | Game-over screen: "YOU WERE CAUGHT", survival duration, distance, personal best, Retry, Main menu | O §9 | REQ | FPV |

### 6.3 UI

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| UI-01 | Main menu: title, atmospheric animated background, Start, Customize creature, environment selection (when available), Settings, Credits | O §10 | REQ | FPV |
| UI-02 | HUD: minimal timer, distance, stamina, optional danger indicator | O §10 | REQ | FPV |
| UI-03 | Settings: sensitivity, master/music/SFX volume, graphics quality, resolution/render scale, camera-effects toggle, accessibility | O §10 | REQ | FPV |
| UI-04 | Pause menu; game-over; restart | O §1 | REQ | FPV |
| UI-05 | Premium horror look; no bootstrap/SaaS aesthetics, no bright gradients | O §10 | REQ | FPV |
| UI-06 | Credits must carry attribution for any CC-BY assets | licence | REC | FPV |

## 7. Technology, performance, process

### 7.1 Stack and architecture

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| TX-01 | TypeScript, Three.js, Vite, HTML/CSS; GLSL; no unnecessary dependencies; verify compatibility and official docs first | O §11/§12, B §8 | REQ | all |
| TX-02 | Rapier **only if justified**, otherwise lightweight collision | O §11 | REQ (conditional) | — |
| TX-03 | Audio: Howler.js **or** Web Audio API | O §11 | REQ (choice) | — |
| TX-04 | Post-processing: Three addons **or** pmndrs/postprocessing | O §11 | REQ (choice) | — |
| TX-05 | Storage: IndexedDB for custom images; LocalStorage for settings and records | O §11 | REQ | FPV |
| TX-06 | Modular folder structure (suggested in O §11); responsibilities separated | O §11, B §8 | REQ | FPV |
| TX-07 | Procedural chunk generation with stable chunk IDs and deterministic RNG where appropriate | H §E | REQ | FPV |
| TX-08 | Developer performance panel: FPS, frame time, draw calls, triangles, active chunks, active objects, approx. memory | O §15 | REQ | FPV |
| TX-09 | Documentation set (10 docs in `docs/` per O §16) + asset manifest (name, URL, licence, format, resolution/polys, intended use; V adds file size) | O §16, V §2 | REQ | across phases |
| TX-10 | Claude skills/MCP: evaluate existing; create project skills only if useful; do not assume Context7/Playwright/Blender MCP exist | O §13 | REQ | Phase 0/1 |
| TX-11 | Phase reporting after every phase: implemented, files changed, assets downloaded, tests passed, limitations, remaining | O §19 | REQ | all |

### 7.2 Performance

| ID | Requirement | Src | Status | Scope |
|---|---|---|---|---|
| PF-01 | **Target 60 FPS at 1080p on designated reference desktop hardware** (hardware not yet designated); also test weaker hardware; "playable on integrated graphics where practical" | H §G, V §9, O §15 | REQ / **UNR** (hardware) | all |
| PF-02 | Techniques: chunk recycling, pooling, frustum + distance culling, InstancedMesh, shared geometry/material, texture compression, appropriate texture sizes, LOD, limited shadows, controlled post-processing, proper disposal, adaptive resolution, no per-frame allocation, delta-time | O §15, H §E, V §9 | REQ | all |
| PF-03 | Low / Medium / High presets with separate control of resolution scale, shadows, fog quality, post-processing, texture quality, creature LOD distance; **auto-recommend a preset from an initial benchmark; never force High on weak devices** | H §F | REQ | FPV |
| PF-04 | Measure CPU frame time, GPU frame time (where available), draw calls, triangles, texture memory, active objects, frame-time stability; test normal play **and** maximum creature proximity | H §G | REQ | FPV |
| PF-05 | No memory growth; no unlimited world growth | H §E, O §15 | REQ | all |
| PF-06 | Define realistic budgets and identify the biggest risks **before** implementing | B §9 | REQ | in TECHNICAL_FEASIBILITY |
| PF-07 | "A visually impressive scene that runs poorly is not acceptable" | H §G | REQ | all |

### 7.3 First-playable acceptance (O §18, preserved)
Start and play; environment generates continuously; creature follows and can catch; game-over works; default creature works; users can upload, preview and persist an image; custom image replaces the default correctly; restart without reloading; audio responds to proximity; no backend; builds successfully; no major console errors; memory managed; performance tested in a **real browser**.

## 8. Conflicts and ambiguities register

| ID | Conflict / ambiguity | Sources | Proposed resolution | Needs decision? |
|---|---|---|---|---|
| CF-01 | Original says "implement Phase 1, don't stop after the plan"; this stage says planning only and wait for approval | O §FINAL vs B §14 | B governs. No code is written until you approve | No |
| CF-02 | Phase plans differ: O has Phases 0–6, B has 0–9 | O §17 vs B §11 | Use B's ten phases; mapping in `DEVELOPMENT_PLAN.md` | No |
| CF-03 | Custom-image upload is part of O's first prototype but Phase 5 in B | O Phase 1 vs B | Follow B's order **but** define the creature *appearance contract* and a minimal image-billboard appearance when the AI is built (Phase 4), so appearance-independence is proven early | Approve as part of plan |
| CF-04 | "Heavy atmospheric fog" vs "avoid excessive fog" | O §2/§6 vs V §11, B §10 | Distance-graded atmospheric perspective with a cap: ground detail legible to ≈40 m, silhouettes to ≈100+ m, creature readable as a mark at ≈60 m (W3) | Confirm look in Phase 1 |
| CF-05 | "Don't make everything pitch black" vs very dark Bodycam references | O §6 vs IMG | Achieve the Bodycam look via exposure behaviour; street target mean luma 0.25–0.40 | Confirm in Phase 1 |
| CF-06 | Day vs overcast vs night | O §2, D §4, IMG | Primary = overcast dusk + lit streetlights; night preset later | **Yes (Q2)** |
| CF-07 | Region/architecture mix; your own notes forbid mixing | IMG vs D §8 | US suburban clapboard | **Yes (Q1)** |
| CF-08 | Kenney/low-poly assets listed as sources vs "avoid generic low-poly" | O §14 vs V §11 | Kenney/Quaternius only for **grey-boxing and placeholders**; final look comes from photo-scan/PBR assets | No |
| CF-09 | Endless procedural chunks vs "perfect one 100-metre street" | O §2/H §E vs D §12, R3 | **Authored segment kit** (hand-composed, art-directed segments) streamed in a deterministic order with seeded variation; perfect one 100 m "golden street" first | Approve as part of plan |
| CF-10 | Billboard creature vs "physically occupying the same space" | O §3 vs B §10 | Y-axis billboard with ground contact shadow, fog/darkness integration, proximity darkening, slight vertex bend, footfall-synchronised bob; honest about limits | No |
| CF-11 | 3-D Hollow with skeleton vs "no Blender" | B §4 vs B §7 | Derive from a CC0 rigged humanoid base + non-uniform bone scaling + procedural layer; verify in Phase 4 spike | **Yes (Q6/Q8)** |
| CF-12 | Hollow resembles a famous creepypasta figure | H §A | Add distinct identity features (see `OPEN_QUESTIONS.md` Q6) | **Yes (Q6)** |
| CF-13 | Baked lighting requested; no DCC tool | V §6, H §D | Approximate (IBL + AO maps + light-pool decals + optional GTAO) unless you permit a headless baking tool | **Yes (Q8)** |
| CF-14 | Hard circular mask/letterbox in refs vs "subtle" | IMG vs V §4 | Presets: *Documentary* (default, soft vignette), *Bodycam* (adds mask/letterbox) | **Yes (Q4)** |
| CF-15 | Visible torso/arms vs no weapon | V §5, IMG | Hands + flashlight first; torso later | **Yes (Q5)** |
| CF-16 | Controls omit flashlight/jump/crouch; V implies landing | O §5 vs V §5/§6 | Add flashlight toggle (F); no jump/crouch in FPV | **Yes (Q5)** |
| CF-17 | 60 FPS target but no designated hardware | H §G | Proposed three tiers (reference dGPU, iGPU, weak) in `TECHNICAL_FEASIBILITY.md` §6 | **Yes (Q3)** |
| CF-18 | Howler vs Web Audio; Rapier optional; two post-processing options | O §11 | Native Web Audio; custom collision; decide between custom pass and pmndrs in Phase 1 spike | No |
| CF-19 | Spec wants project skills; session already has `threejs-*` skills | O §13 | Reuse; add project-specific skills only where needed | No |
| CF-20 | Texture compression requested; no toolchain installed | O §15 | Needs Node-based pipeline + `toktx` binary | **Yes (Q8)** |
| CF-21 | Audio from Freesound/OGA is login-gated and per-file licensed | O §14 | Hybrid: procedural audio where possible + user-assisted downloads | **Yes (Q7)** |
| CF-22 | Mixamo listed for animation | O §14 | Avoid (raw-file redistribution restriction + unnecessary given CC0 Quaternius animation library) | No |
| CF-23 | pmndrs/postprocessing peer-range `three < 0.188` while Three.js is 0.187 | npm | Pin `three` ≤ 0.187.x until the library updates | No |
| CF-24 | Creature "appears in front of player at a safe distance" vs "never teleports visibly" | O §4 vs §8 | Reveal inside fog or behind occlusion or via light change | No |
| CF-25 | Score definition | O §1 | Assume time + distance + encounter weighting; show best survival time prominently | Minor |

## 9. Idea ledger — nothing silently dropped

| Idea (source) | Disposition | Phase |
|---|---|---|
| Camera named "NEVERENDING PHYSICAL CAMERA" (V, D) | Adopted as the module name | 1–2 |
| Barrel distortion subtle + toggle (D, V) | Adopted | 1 |
| Exposure adaptation via sampled/average luminance, *not* full-res analysis each frame (D) | Adopted (GPU 1×1 reduction) | 1 |
| Chromatic aberration scaled by sprint/encounter/death (D) | Adopted | 1/6 |
| Lens dust, sensor noise, grain (D, V) | Adopted as nearly-invisible layers | 1 |
| Compression artefacts only during supernatural events (D, V) | Adopted, gated | 7 |
| Depth of field only for scripted moments, optional (D) | Adopted as optional | 8 |
| Breathing, bob, sprint inertia, turning lag, settling, weight shift, collision impact (D, V) | Adopted | 2 |
| Spring-damper, "never random shake" (D) | Adopted | 2 |
| Player body/arms (D, V) | Hands first, torso optional | 2 / 7 |
| Three lighting scenarios A/B/C (D) | A or B first, others later | 3 / 9 |
| IES-style light distribution (D) | Approximated by light-pool textures/shader | 3/6 |
| Flashlight realism (D) | Adopted | 2–3 |
| Curated asset counts: 3–5 buildings, 3 vehicles, 5–8 props, 3–4 trees, 2–3 fences, 2 streetlights, 6–10 materials, 10–15 decals (D) | Adopted as *starting targets* | 3 |
| Reuse by changing position/rotation/scale/material/damage/lighting (D) | Adopted | 3 |
| Distant footstep with no visible creature (D) | Adopted | 6 |
| Occlusion + reverb zones + distance audio (D, V) | Adopted | 6 |
| Environmental details: dust, rain, dirty glass, atmospheric perspective, silhouettes (D) | Adopted | 3/6 |
| Build order: materials → movement → inertia → exposure → lens → fog/light → audio → advanced FX (D) | Adopted as Phase 1–2 internal order | 1–2 |
| Rendering pipeline stages 01–06 (D) | Adopted as the render-graph outline | 1 |
| "One figure standing where nobody should be" visual identity (D) | Adopted as encounter design principle | 4/6 |
| Car alarm, distant door, light switch-off, fog thickening (O §8) | Adopted | 6 |
| House with one light still on; sign to nowhere; occupied-looking distant house; open car door; child's bicycle (V, D) | Adopted as storytelling set-pieces | 3 |
| Valley (hills, strange trees, telephone poles, uneven terrain) (O) | Future | 9 |
| Backrooms (yellow wallpaper, fluorescents, carpet, strange connections) (O) | Future | 9 |
| Animated sprite-sheet / 3-D replacements of creature (O) | Interface kept open | 5/9 |
| Mixamo (O) | **Rejected** (licence + unnecessary) | — |
| Blender MCP (O) | **Rejected** unless Q8 approved | — |
| lil-gui, zod (O) | lil-gui: dev-only optional; zod: not needed initially | 1 |
| Howler (O) | Not recommended (unmaintained since 2023) | — |
| Rapier (O) | Deferred; criteria for adoption defined | — |
| Mobile / touch | Non-goal | — |

## 10. First Playable Version (FPV) — proposed scope

**In FPV:** the street (one polished environment, streamed segments), player controller + physical camera core, Hollow (3-D, with LOD) **and** custom-image creature using the same AI, full six-state AI + encounter director + Unnatural Pause (basic), core audio (ambience, footsteps, heartbeat, creature distance audio), 5–6 horror events, game-over + restart, menus/settings/creature customiser, presets + dynamic resolution, perf panel.

**Postponed:** valley, Backrooms, enterable interiors, rain, DOF/focus pulls, compression-artefact polish, full first-person torso, occlusion polish, music, advanced decals, night preset, WebGPU evaluation.
