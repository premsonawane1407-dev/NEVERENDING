# Owner research digest — "Endless Street" and "BODYCAM like realism"

*Written 2026-12-19. Source: `AI discussions and Research by User/` (6 text files + 29 reference images). This document is a **reading of that research against what is already decided and built**. Nothing here has been implemented; every change to world structure or the look needs your approval first (working condition 1).*

## 0. How much I have read, and how far to trust it

| Folder | Read in full | Images actually viewed |
|---|---|---|
| `Endless Street/` | `1.txt`, `2.txt`, `3.txt` | 4 of 12 (`3`, `8`, `11`, `12`) |
| `BODYCAM like realism/` | `1.txt`, `2.txt`, `3.txt` | 14 of 18 (all three camera frames, `fish eye + color processing`, `film and camera post processing`, `how it reacts to light from outside`, `light entering from sections`, `environment realism` 2–4, `moss`, `house fascade`, `windows`, `fenses`) |

**Not yet opened (12):** Endless Street `1 2 4 5 6 7 9 10`; BODYCAM `doors`, `environment realism` (1), `furniture`, `dark places or interiors with no light`. They are the same categories as the ones I did see (European street photos; door/furniture/dark-interior references), so they would not change the conclusions in §6 — but I have not looked.

The text files are **chat transcripts with another AI assistant**. Useful as design thinking; not verified facts. In particular I have **not** checked: the claim about what the BODYCAM developers said in an interview, the "7.47 GB Sonniss bundle", the 10–16 working-day estimate, or the named plugins' licences/versions. Anything we adopt gets verified at the time (licence read, version pinned, measured on this machine).

## 1. Conflicts with logged decisions — need your call

| # | Research says | Logged decision (`DECISIONS.md`) | Why it matters |
|---|---|---|---|
| C1 | **European** neighbourhood (brick terraces, red roofs; all four Endless-Street photos are UK/Belgian) | **US suburban clapboard** street (Q1/Q9). `REFERENCE_IMAGE_ANALYSIS.md` already recorded that mixing regions is a problem and you chose US | Houses, props, road furniture, signage, lamp posts and the asset shortlist are all US-specific. Switching region now means re-shortlisting assets |
| C2 | Endless **2-D street network**: walk N/S/E/W forever, 80×80 m chunks, 3×3 or 5×5 loaded | **Linear corridor** that appears endless, turn-around allowed, side streets and dead ends (§5) | A 2-D network is a much larger job: junction logic in every chunk, navigation for the creature on a graph instead of a corridor, many more chunks in view (draw calls, see §2.4) |
| C3 | Dark **interiors**, furniture, doors (several reference images) | **No enterable interiors in v1** (§5) | Interiors are a separate, large lighting/asset problem. Unchanged unless you say otherwise |
| C4 | Use the `postprocessing` (pmndrs) library | One custom lens pass already exists and is measured | Adding it would create the "two competing pipelines" the research itself warns about. **Recommendation: don't add it**; build any new effect as a pass inside our own pipeline |
| C5 | "Vanilla JavaScript" in the master prompt | TypeScript + Vite + Three.js pinned 0.187.0 | The master prompt must not be pasted as-is; I would use it as a checklist only |

## 2. Endless street — what to take from the research

### 2.1 Good ideas that fit what we already decided (propose to adopt)
1. **Street-network-first generation**, then house placement, then dressing, then horror variation (3.txt). Matches our "modular segment kit + deterministic seeded variation".
2. **Deterministic by coordinate**: chunk contents come from `hash(worldSeed, chunkIndex)` so neighbours always agree and revisits are identical. We already have a seeded RNG (`src/core/Rng.ts`).
3. **Architectural families** chosen per neighbourhood, never mixed arbitrarily (2.txt). For the US street: e.g. *clapboard colonial*, *ranch*, *brick/stone-base*, *neglected variants of each*, picked per region of the corridor.
4. **Hybrid layout with mixed connectivity** → in a corridor world this becomes **side-street stubs**: short alleys, cul-de-sacs and dead ends branching off, each ending in fog, a fence or a barricade. The world stays topologically a corridor (cheap, creature-friendly) but *feels* like a neighbourhood.
5. **"A technically, B psychologically"** (1.txt): the generator is endless, but familiar places keep returning. This is the strongest idea in the folder and is cheap.

### 2.2 The two horror mechanics worth prototyping (mechanics → your approval first)
* **World memory**: a small, *bounded* per-chunk state (a window's light on→off, a door open, a car moved) remembered while you are away and applied when you return. Needs a size cap to respect "bounded geometry and memory".
* **Recurring places with subtle changes**: a landmark registry that re-spawns "house no. 24" at intervals with a variation parameter (door colour, light, car position). The research's examples (swing moving, figure that vanishes) belong to the later event system, not the street generator.

### 2.3 Streaming rules I would hold ourselves to
Pooled chunks (no per-chunk geometry or material creation at runtime), floating origin, fog far-distance ≥ chunk spawn distance so nothing pops, chunk build spread over frames, and a soak test (walk N chunks, check heap and draw calls flat). These are already in `DEVELOPMENT_PLAN.md` Phase 3; the research confirms them.

### 2.4 A cost the research does not mention (measured today)
One short Lab street already costs **243–336 draw calls and 1.6–1.7 M triangles** at 1080p High on the RTX 4050 (play-loop measurement, AC power). The research suggests keeping 9–25 chunks loaded. Without **instancing and per-chunk mesh merging**, that multiplies draw calls well past budget. So chunk art must be instanced/merged from the first chunk, and the Radeon 780M budget needs checking before the chunk size and view distance are fixed.

## 3. BODYCAM realism — research list against what exists

| Research technique | Status now | Note |
|---|---|---|
| Wide FOV, barrel distortion, edge chromatic aberration, vignette, mask/letterbox | **Built, measured (Phase 1)** | One lens pass; Documentary default + Bodycam preset + 0–100 % intensity |
| Film grain, dust, fine dither | **Built (Phase 1)** | |
| Exposure adaptation (dark↔bright) | **Built (Phase 1)** | GPU auto-exposure |
| Head bob, sway, roll, breathing, impacts, comfort scaling | **Built, scripted-tested (Phase 2)** | Real-mouse feel not testable by me |
| Hand + flashlight that move independently of the camera; beam follows the torch | **Built (Phase 2)** | Beam converges on the screen centre at 7 m |
| Dust in the beam, fog, streetlights, a few lit windows | **Built** | |
| **Bloom / halation** around blown highlights | **Not built** | The two window/sky frames I viewed show strong glow and bleed on clipped whites |
| **Peripheral softness** (defocus toward the corners) | **Not built** | Visible in every fisheye frame I viewed |
| **Motion blur** (camera-motion based) | **Not built** | Research says "where technically appropriate" |
| **Compression / macro-block artifacts** | **Not built** | One frame shows a smeared block patch; easy to overdo |
| **Ambient occlusion / contact shadows** | **Not built** | Research rates screen-space AO as costly; risky on the iGPU |
| **Decals** (stains, cracks, moss, graffiti) | **Not built** | Cheap and, per the research, the biggest realism win for abandoned places. Phase 3 |
| **PBR material variety, wet surfaces** | Partly (Phase 1 materials) | Phase 3 asset pass |
| **Spatial audio, occlusion, reverb** | **Not built** | Phase 6 (minimal bed pulled forward to M3) |

### What the viewed BODYCAM frames actually show (observation, not measurement)
Very strong barrel distortion with a **dark circular mask**; **RGB fringing that grows toward the edges and on high-contrast lines**; **soft, defocused periphery**; **clipped windows with glow**; **crushed blacks** and a **muted warm-neutral grade** (not uniformly grey); a **blocky smear** in one frame. To judge whether our Bodycam preset is close enough, compare it at 70–100 % intensity with these frames side by side — I have not done that comparison yet.

### My proposed next camera step (a proposal, not a change)
Add **three optional, independently switchable effects inside our existing pipeline**, off in the Documentary default so *"FX-off must already look realistic"* (Q4) still holds, and shown to you as a before/after sheet before anything becomes default:
1. **Bloom/halation** from the HDR target (half-resolution chain), 2. **peripheral softness** (a few taps in the lens pass), 3. **motion blur** from camera motion. Compression artifacts and AO stay deferred. Each effect is measured on both GPUs (AC power) before it is accepted; the research's own warning applies: stacked bloom + grain + fringing reads as a cheap filter.

## 4. Where this lands in the plan
* **Phase 2 (now):** nothing from this research is needed to finish it.
* **Phase 3 (street):** corridor + chunk pool + side-street stubs + families + decals; world memory and recurring places as a small first prototype if you approve them.
* **Before/inside Phase 3:** the camera-effects proposal in §3, since it changes visual identity.
* **Not adopted:** the `postprocessing` library, `three-volumetric-pass`, `howler`, `three-mesh-bvh` (native Web Audio and our own 2-D collision cover the need; revisit only with a measured reason).

## 5. Decisions needed
1. **Region:** keep the **US suburban clapboard** street (logged), or switch to European? (C1)
2. **Topology:** **linear corridor with side-street stubs** (logged, recommended) or a full 2-D endless network? (C2)
3. **Interiors:** still none in v1? (C3)
4. **World memory + recurring places:** prototype them in Phase 3? (§2.2)
5. **Camera effects:** may I prototype bloom/halation, peripheral softness and motion blur as switchable Lab options and show you a comparison sheet? (§3)

## 6. What the reference images demand (observed in 18 images) and an honest read of whether we will get there

**Two different things are in these images, and they have different odds.**

**A. The camera (lens) look — high odds.** The BODYCAM frames show: very strong barrel distortion inside a dark circular mask; RGB fringing that grows toward the edges; a soft, defocused periphery; windows and ceiling holes blown to white with glow; crushed shadows; a muted warm-neutral grade; sometimes a blocky smear. We already have the distortion, mask, fringing, grain, vignette, exposure adaptation and the physical camera motion. We lack bloom/halation, peripheral softness, motion blur, compression artefacts. All four are screen-space passes that fit inside our single lens pass at a small, measurable cost. I expect this part to get **close to the references** — not identical (they are Unreal Engine 5 with ray-traced-style lighting), but recognisably the same footage language.

**B. The environment material richness — the hard part.** Almost every environment frame (`environment realism 2–4`, `house fascade`, `windows`, `fenses`, `moss`, `camera 2`, `cameraa 3`) is dominated by things our Lab street does not have yet: peeling and cracked plaster with brick showing through, water stains and black mould, moss in the seams, rust, broken glass, rubble and debris piles, wet cobbles with reflections, wires and pipes on façades, clutter that tells a story, overgrown gardens. That richness comes from **(1) high-quality scanned/PBR materials, (2) decals, (3) many unique hand-made props and façades**, not from rendering tricks. Our current houses are plain boxes with a generic clapboard texture. So the biggest gap is **content**, not the camera.

### What is realistic in a browser
* **Achievable:** the lens look; convincing wet/dirty asphalt, sidewalk and grass from CC0 PBR sets; decals (stains, cracks, moss, graffiti-free grime) that break up repetition; layered fog and silhouettes; a believable lit-window and streetlight rhythm; 6–10 well-chosen house models with dirt/damage variation; scatter props (cars, bins, debris, overgrowth) instanced.
* **Hard / partial:** the *density and uniqueness* in `environment realism 4` (a hand-built UE5 street). A browser has a draw-call and memory budget, and the Radeon 780M is the floor. We will get a **convincing street at the distances you actually see in the fog**, with hero detail near the player, not a photoscanned city.
* **Not planned for v1:** the interiors in `camera`, `cameraa 3`, `environment realism 2`, `dark places` (decided: no enterable interiors). Windows get dim interior silhouettes instead.
* **Mismatch to resolve:** these are European and Eastern/Southern-European decay (plaster, brick, cobbles, balconies); our logged street is US clapboard suburbia. Decay *vocabulary* transfers (peeling paint, moss, rot, rust, broken windows, overgrowth); the *buildings* do not. That is decision 1 in §5.

### Plan (each step is shown to you before it becomes the default look)
1. **Look-dev slice before the endless street:** one hero stretch (~60 m): 2–3 chosen houses, wet road/sidewalk PBR, decal pass (stains, cracks, moss, peeling paint), clutter and overgrowth, lit windows. Compared side by side with your references on the same screen, with measured cost on both GPUs. This is the real test of "can we reach it", and it is cheap to stop here if not.
2. **Camera-effects prototype** (bloom/halation, peripheral softness, motion blur) as switchable Lab options with a before/after sheet.
3. **Then** the endless corridor (chunk pool, side-street stubs, families, instancing) using the slice's kit.
4. Creature, audio, polish as already planned.
