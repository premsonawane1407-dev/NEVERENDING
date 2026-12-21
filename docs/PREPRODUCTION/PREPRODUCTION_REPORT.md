# PRE-PRODUCTION REPORT — THE NEVERENDING

> **UPDATE 2026-12-18 (later the same day):** plan **approved** and Q1–Q16 answered → see [`DECISIONS.md`](DECISIONS.md) (authoritative). Phase 0 close-out documents: [Toolchain report](TOOLCHAIN_REPORT.md) · [Asset shortlist](ASSET_SHORTLIST.md) · [Art direction (proposal)](ART_DIRECTION.md) · [Hollow concept (proposal)](HOLLOW_CONCEPT.md) · [Phase 1 plan](PHASE1_PLAN.md). Phase 1 is **prepared, not started**. The text below is the original Phase 0 report, kept as written.

_Date: 2026-12-18 · Stage: Phase 0 (discovery & pre-production) · Status (original): **awaiting your approval — no implementation has started**_

Detail lives in the companion documents: [Inventory](PROJECT_FILE_INVENTORY.md) · [Reference images](REFERENCE_IMAGE_ANALYSIS.md) · [Requirements](REQUIREMENTS_ANALYSIS.md) · [Assets](ASSET_AUDIT.md) · [Feasibility](TECHNICAL_FEASIBILITY.md) · [Plan](DEVELOPMENT_PLAN.md) · [Open questions](OPEN_QUESTIONS.md).

**Labels used throughout:** **[REQ]** existing requirement from your documents · **[REC]** my recommendation · **[OPT]** optional/future · **[UNR]** unresolved decision.

---

## 1. Executive summary

THE NEVERENDING is a browser-based first-person psychological-horror survival game. The player walks an apparently endless abandoned street while a creature observes, stalks, hunts and finally catches them **[REQ]**. Its two signature features are (a) a **physical-camera presentation** inspired by BODYCAM — wide lens, exposure behaviour, fringing, inertia — recreated with lightweight WebGL rather than UE5 techniques, and (b) a **custom-monster system** where an uploaded photo becomes the creature that chases you, driven by the *same* AI as the default 3-D creature, THE HOLLOW **[REQ]**.

The project folder contains **only documents and reference images** (5 text files, 29 JPGs). No code, assets, audio or tooling exist, so the project starts from zero.

**Overall assessment:** the vision is **achievable** as "the perception of realism", provided that (1) one street is made excellent before anything else (your own priority), (2) the look is validated in a short **Camera Lab** prototype before gameplay is built, and (3) three real gaps are closed: *realistic suburban houses/vehicles have no clean CC0 source*, *baked lighting needs a tool you don't have*, and *no reference hardware or Hollow concept art exists yet*.

## 2. Inventory of inspected materials

| Item | Count | Inspected | Notes |
|---|---|---|---|
| Text documents | 5 (≈60 KB, 2,202 lines) | Read in full | Original spec, visual-realism expansion, Hollow spec, advisory transcript, resources/priorities |
| Reference images | 29 (≈6.1 MiB) | Each viewed + exposure statistics measured | Bodycam ×7, camera-effect ×7, atmosphere ×4, street/environment ×11 |
| Code / models / textures / audio / fonts | **0** | — | Nothing reusable |
| Claude skills / `CLAUDE.md` / git | none / none / not a repo | — | Installed `threejs-*` skills are generic helpers |

No file could not be inspected. Originals were not modified (SHA-256 appendix in the inventory).

## 3. Interpretation of the reference images

* **Bodycam refs (7)** → *camera* look only (forest and ruined interiors, weapon in hand): fisheye, hard circular lens mask in some, fringing on bright edges, blown windows, smeared edges, extremely dark exposure (51–76 % of pixels < 8 % luma in five of seven).
* **Street refs (W1–W5 + env 1–6)** → *environment* look: desaturated, fog as atmospheric perspective, wooden poles with sagging wires, cracked and heaved concrete with weeds, leaf litter, debris clustered at edges, a lone silhouette at the vanishing point (W3, W5).
* **Camera-effect refs** → what each effect looks like when done well (CA is purple/green on high-contrast edges only; exposure = a blown doorway against a dark room).
* **Key conflicts [UNR]:** four different regions (US clapboard, Eastern-European village, Belgian brick, Latin concrete); sun vs overcast vs night; hard fisheye mask vs "subtle"; dark Bodycam exposure vs "don't be pitch black"; weapons in refs vs no weapon in game; **no Hollow reference at all**.
* **Measured target [REC]:** street grade mean luma ≈ 0.25–0.40, saturation ≈ 0.15–0.30.

## 4. Consolidated game requirements

~135 numbered requirements are in [`REQUIREMENTS_ANALYSIS.md`](REQUIREMENTS_ANALYSIS.md), each tagged by source, status and scope, plus **25 documented conflicts/ambiguities** and an **idea ledger** proving nothing was dropped. Headline requirements **[REQ]**:
* First-person survival: WASD/mouse/Shift sprint/Esc pause, stamina, collision, endless mode, stats and records.
* The Empty Street: streamed modular segments, wet asphalt, streetlights, abandoned vehicles, overgrowth, poles + wires, flicker, distant silhouettes — a *coherent real-looking place*.
* Creature: independent AI (DORMANT → OBSERVING → STALKING → HUNTING → CHASING → ATTACK), Encounter Director, Unnatural Pause; Hollow 2.5–2.8 m with LOD0/1/2; custom image in full-body / face / silhouette modes, IndexedDB persistence, local-only.
* Physical camera + layered player motion (breathing, bob, inertia, springs) without motion sickness.
* Spatial audio with distance, occlusion, reverb zones; paced horror events; cinematic death; premium UI.
* Presets (Low/Medium/High), adaptive resolution, benchmark, perf panel; 60 FPS @1080p on designated hardware — *which is not yet designated* **[UNR]**.

## 5. Technical architecture proposal **[REC]**

* **TypeScript + Three.js r187 (pinned 0.187.x) + Vite 8, WebGL2 renderer, GLSL**; vanilla-TS DOM UI; native Web Audio; custom 2-D collision (Rapier deferred); IndexedDB/localStorage.
* **Fixed-timestep simulation**, interpolated render; **creature = Brain → Body → Appearance** so the AI never knows if it is a GLB or a photo.
* **Environment plug-in interface** + `EnvironmentRegistry`; street first, valley/Backrooms later without engine changes.
* **Authored segment kit + deterministic seeded variation + pooled, time-sliced streaming + floating origin** (reconciles "endless" with "one perfect street").
* Full folder layout and subsystem designs: [`TECHNICAL_FEASIBILITY.md` §4](TECHNICAL_FEASIBILITY.md).

## 6. Asset availability and missing assets

* **Strong (CC0):** PBR surfaces, decals, HDRIs (ambientCG + Poly Haven) — ≥12 road/sidewalk/wall/ground/roof candidates and 6+ HDRIs identified.
* **Usable but heavy (CC0, Poly Haven):** props such as `street_lamp_01` (30 k polys), `fire_hydrant` (86 k), `covered_car` (12.6 k) — need decimation; trees/grass from Poly Haven are **unusable as-is** (up to 17 M polys).
* **Gaps:** realistic **suburban houses**, **wrecked sedans**, **utility poles**, **game-ready vegetation**, crack/puddle decals, audio library, KTX2 toolchain, Hollow concept art. **A CC0-only Sketchfab search returned zero house/car/pole/sign results** — nearly everything realistic is **CC-BY**.
* **Hollow base:** Quaternius Universal Base Characters + Animation Library (CC0) — spike needed (finger bones).
* Nothing downloaded; manifest schema and pipeline defined in [`ASSET_AUDIT.md`](ASSET_AUDIT.md).

## 7. Recommended libraries and integrations **[REC]**

| Use | Recommendation | Rejected / deferred |
|---|---|---|
| 3D | `three@0.187.x`, `@types/three` | WebGPU/TSL (evaluate in Phase 8) |
| Build | `vite`, `typescript` (verify TS 7 compatibility on scaffold) | — |
| Post-processing | Custom lens uber-pass; **`postprocessing` only if the spike justifies it** (peer `three <0.188`) | Many separate passes |
| Audio | Native Web Audio API | Howler (unmaintained since 2023) |
| Physics | Custom 2-D collision | Rapier (≈15 MB, not needed for v1) |
| Storage | IndexedDB (tiny wrapper) + localStorage | zod, idb-keyval (unnecessary) |
| Dev | `vitest`, `playwright`, `@gltf-transform/cli`, optional `lil-gui`/`stats-gl`, `toktx` | Context7/Playwright/Blender **MCPs** (not present, not needed) |

## 8. Visual realism implementation strategy **[REC]**

1. **World and material realism first** (your own rule: don't hide a cheap world behind a filter): layered ground material, consistent architecture, intentional placement, instanced overgrowth, distant silhouettes.
2. **Light and atmosphere discipline:** overcast IBL + one soft shadow, emissive streetlights with light-pool cards, analytic wet-road streaks, exp² + height fog with aerial-perspective desaturation, flashlight spot + additive cone, ~200–500 dust motes. No ray-marched volumetrics, no SSR.
3. **Physical camera = two post passes:** optional half-res bloom + one **lens/exposure uber-pass** (barrel with 10–15 % overscan, 3-tap CA, GPU 1×1 auto-exposure with clipping, vignette, grain, dust, speed smear, *event-gated* compression glitch). Motion blur per object, scanlines, VHS: **avoided**. DOF/focus pulls: optional, late.
4. **Camera motion:** raw-input aim + spring-damped additive layers (breathing, bob, turn lag, settle, bump) with per-source sliders and reduce-motion preset.
5. **Validate in the Camera Lab** with the six mandated comparisons before building gameplay.

## 9. Creature system implementation strategy **[REC]**

* **Contract:** `CreatureAppearance { setLod, update, setObserved, dispose }`; two implementations from Phase 4 — `ImageAppearance` (billboard) and `HollowAppearance`.
* **Hollow:** CC0 humanoid base + non-uniform bone scaling (arms ×1.4–1.6, thin torso, elongated head) + library clips + procedural head tilt/asymmetry; **LOD0 ≤ ≈15 k tris / LOD1 ≈ 4–6 k / LOD2 = runtime-generated impostor quad**; dithered cross-fade hidden in fog. Differentiate the silhouette from the well-known creepypasta figure (Q6).
* **Custom image:** validation (magic bytes, size, decode, pixel cap) → crop → re-encode (strips EXIF) → IndexedDB; three modes; Y-axis billboard with ground blob-shadow, fog gradient, footfall sway; the **same renderer also serves LOD2**.
* **AI:** FSM + Encounter Director + Perception (view cone + 2-D LOS) + Unnatural Pause with cooldowns; no navmesh (corridor field + local steering + stuck-relocation out of view); headless-simulable.

## 10. Performance strategy **[REC]**

* **Tiers:** A = RTX 3050/4050-class (60 FPS target) · B = Radeon 780M-class (45 floor / 60 target at reduced scale) · C = weak iGPU (best effort). *Your laptop has both A and B hardware.* **[UNR: Q3]**
* **Budgets (proposed):** ≤16.6 ms/frame, ≤250 draw calls, ≤1.5 M triangles, ≤600 MB texture VRAM (A); ≤150 / ≤600 k / ≤300 MB (B); flat heap over 60 min; no hitch > 50 ms while streaming.
* **Techniques:** pooled InstancedMesh (or BatchedMesh — measured), chunk-level culling, KTX2 + ORM packing, decimation pipeline, one shadow light, no real-time streetlights, time-sliced chunk builds with shader/texture pre-warm, dynamic resolution, benchmark-based preset.
* **Biggest risks:** asset weight; iGPU fill-rate (overscan, alpha foliage, bloom); streaming hitches; resource leaks; looks-vs-assets gap; toolchain churn; measurement validity (headless = software GL). **No FPS claim is made until Phase 1 measures it.**

## 11. Development roadmap

| Phase | Outcome | Size |
|---|---|---|
| 0 | Discovery & plan *(this)* | S |
| 1 | **Camera Lab** — look + perf go/no-go, six comparisons | L |
| 2 | Player movement + physical camera + flashlight/hands | M |
| 3 | **The street** (golden 100 m → segment kit, streaming, set-pieces) | XL |
| 4 | **The Hollow + AI + Encounter Director + Unnatural Pause** (+ image appearance contract) | XL |
| 5 | **Custom creature upload** (validation, crop, 3 modes, persistence) → **FPV** | L |
| 6 | Audio + horror events | L |
| 7 | Cinematic death + full UI | M–L |
| 8 | Optimisation, soak, cross-browser, production build | L |
| 9 | Valley, Backrooms, selector | XL each |

Per-phase objectives, systems, assets, dependencies, modules, challenges, performance, prerequisites, acceptance criteria and test procedures: [`DEVELOPMENT_PLAN.md`](DEVELOPMENT_PLAN.md). Each phase ends with a report and **waits for your approval**.

## 12. Technical risks and mitigation

| Risk | Mitigation |
|---|---|
| Realistic houses/vehicles only available CC-BY / user-downloaded | Q7; shortlist review; credits screen; kit-bash fallback |
| Baked lighting unavailable without a DCC tool | IBL + AO + light pools + optional headless bake (Q8) |
| Hollow looks derivative / stretched-rig artefacts | Q6 differentiators; Phase 4 spike |
| Camera reads as a cheap filter | Subtle defaults, event-gated glitch, Camera Lab A/B |
| iGPU performance | Render-scale, presets, overscan parameter, Tier B tests |
| Streaming hitches/leaks | Time-sliced builds, pooling, ResourceTracker, soak tests |
| Toolchain (TS 7 / Vite 8 / pmndrs peer ≤ r187) | Pin versions; compatibility check on scaffold |
| Scope creep (3 environments) | Street-only until Phase 8 passes |

## 13. Open questions requiring approval

**Blocking Phase 1:** Q1 region/architecture · Q2 time of day · Q3 reference hardware · Q4 camera intensity & lens style · Q7 asset sourcing/licences/CC-BY · Q8 tool installs (`toktx`, optional headless Blender).
**Before later phases:** Q5 held item/verbs/camera height (P2) · Q9 world topology/interiors (P3) · Q6 Hollow identity & references (P4).
**Defaults available** for Q10–Q16 and a list of assumptions — see [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md). You can reply "accept all recommendations".

---

### Existing requirements vs recommendations vs options vs unresolved — at a glance

| Existing [REQ] | Recommended [REC] | Optional [OPT] | Unresolved [UNR] |
|---|---|---|---|
| Street first; asset-first; independent creature AI; custom image as gameplay; physical camera; 60 FPS target; local privacy; no backend | WebGL2; custom lens pass; native Web Audio; custom collision; authored segment kit; KTX2 pipeline; Tier A/B/C; Camera Lab first | Bodycam HUD; DOF/focus pulls; rain; night preset; full torso; WebGPU; on-device background removal; Valley/Backrooms | Region (Q1); light (Q2); hardware (Q3); camera style (Q4); held item/verbs (Q5); Hollow identity (Q6); licences/sourcing (Q7); tooling (Q8); topology/interiors (Q9) |
