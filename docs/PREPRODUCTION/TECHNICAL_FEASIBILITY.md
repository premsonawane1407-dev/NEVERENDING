# TECHNICAL FEASIBILITY — THE NEVERENDING

> Version/package facts were read from the npm registry and official pages on **2026-12-18**. Performance figures marked *(estimate)* are reasoning, **not measurements** — no code has been written. The first real numbers come from the Phase 1 look-and-performance spike.

## 1. Verified stack facts

| Package | Latest (2026-12-18) | Published | Licence | Notes for this project |
|---|---|---|---|---|
| `three` | **0.187.0** (r187) | 2026-10-30 | MIT | Use `WebGLRenderer` (see §2) |
| `@types/three` | 0.187.0 | 2026-10-30 | MIT | Match `three` exactly |
| `vite` | **8.4.4** | 2026-12-15 | MIT | Requires Node ≥ 20.19 or ≥ 22.12 — dev machine has **v26.5.1** ✔ |
| `typescript` | **7.1.2** | 2026-12-17 | Apache-2.0 | Very new major (native toolchain). **Check `@types/three` + Vite/Vitest work with it on scaffold; fall back to the latest 5.x/6.x if anything breaks** |
| `postprocessing` (pmndrs) | 6.39.6 | 2026-11-01 | Zlib | **Peer `three` ≥ 0.168 < 0.188** → pin `three` at 0.187.x. Has `LensDistortionEffect`, `ChromaticAberrationEffect`, `VignetteEffect`, `NoiseEffect`, `BloomEffect`, `DepthOfFieldEffect`, `ToneMappingEffect`, `SMAAEffect`, `SSAOEffect`; **no motion-blur effect**; WebGL-only |
| `@dimforge/rapier3d-compat` | 0.21.0 | 2026-09-25 | Apache-2.0 | ~15 MB unpacked (embedded WASM). Has a kinematic **character controller** (slopes, stairs, move-and-slide) |
| `howler` | 2.2.4 | **2023-09-19** | MIT | No release in 3+ years |
| `lil-gui` | 0.21.0 | 2025-10-12 | MIT | Dev-only tuning panel |
| `stats-gl` | 4.2.3 | 2026-07-10 | MIT | FPS/CPU/GPU panels (GPU timing needs `EXT_disjoint_timer_query`) |
| `vitest` | 5.1.2 | 2026-11-25 | MIT | Unit tests |
| `playwright` | 1.66.1 | 2026-12-17 | Apache-2.0 | Browser tests (npm dev-dependency; no MCP needed) |
| `zod` | 4.6.7 | 2026-10-12 | MIT | Not needed initially |
| `idb-keyval` | 6.3.0 | 2026-07-08 | Apache-2.0 | Optional; a 60-line native wrapper does the job |
| `@gltf-transform/cli` | 4.5.1 | — | MIT | Asset pipeline (simplify, resize, KTX2, meshopt) — dev-only |
| `three-mesh-bvh` | 0.10.1 | 2026-12-09 | MIT | Only if raycasting against detailed meshes becomes necessary |

Three.js ships the loaders needed for compressed assets (`KTX2Loader`, `GLTFLoader`, `DRACOLoader`, meshopt decoder, Basis transcoder) and the built-in passes `OutputPass`, `UnrealBloomPass`, `SMAAPass`, `GTAOPass`, `BokehPass`, `FilmPass`, `ShaderPass`, `SSRPass`, etc. It has **no built-in lens-distortion, chromatic-aberration or vignette pass** — a custom pass is needed either way.

## 2. Renderer decision: WebGL2 `WebGLRenderer` for v1

| Option | For | Against |
|---|---|---|
| **WebGLRenderer + GLSL (recommended)** | Mature; you asked for GLSL; works with pmndrs/postprocessing; stable debugging; widest GPU/browser coverage | Three.js project focus is moving to WebGPU; GLSL custom shaders won't port automatically |
| WebGPURenderer + TSL | Where the project is heading; compute shaders; official docs recommend newer versions | Sources conflict on production-readiness; community reports of higher CPU cost / slow first frame in many-mesh scenes (one forum report — anecdotal); pmndrs post-processing doesn't apply; shader rewrite in TSL |

I read secondary sources (search summaries) for the "project focus is WebGPU / WebGLRenderer gets no larger new features" statement; the official manual URL I tried returned a redirect, so **I have not read the official sentence directly — treat that as to-confirm**. Decision: build v1 on WebGLRenderer, keep camera/post code in small isolated shader modules, and add a **WebGPU evaluation item to Phase 8** (not a blocker).

## 3. NEVERENDING PHYSICAL CAMERA — what to build, what to avoid

### 3.1 Effect-by-effect verdict

| Effect | Really useful? | Cost | Merge into | When active | Verdict |
|---|---|---|---|---|---|
| **Wide-angle perspective (FOV)** | **Yes — foundation** of the look | free | camera | always | **Keep.** Start at ≈75–80° vertical (≈100–110° horizontal at 16:9), user-adjustable. Wider reads as "cheap action cam" |
| **Barrel distortion** | Yes (curved door frames, edge stretch) | Cheap (UV warp) but needs **10–15 % render overscan** or edges show black/stretch → ≈ +20–30 % pixels *(estimate)* | Lens pass | always, subtle; ↑ sprint | **Keep**; make overscan size a quality-preset parameter |
| **Chromatic aberration** (lateral) | Yes, if tiny — reads as real optics | Very cheap (3 taps) | Lens pass | always at ≈0.3–0.8 px at corners; ↑ sprint/encounter/death | **Keep, restrained**; scale by radius² |
| **Vignette** | Yes | Free | Lens pass | always, soft | **Keep** |
| **Film grain / sensor noise** | Yes if fine and luminance-weighted (more in shadows) | Free | Lens pass | always, ↑ in dark/encounter | **Keep** (one hash/noise call) |
| **Exposure adaptation + highlight clipping** | **Yes — highest realism-per-cost** (blown windows, adaptation after light) | Cheap: tiny luminance chain, no CPU read-back | Tone-map stage | always; event-driven spikes | **Keep (priority).** See §3.2 |
| **Bloom** | Moderate (bright sources/flashlight/streetlights) | Moderate (mip chain) | Separate pass (pmndrs `BloomEffect` or `UnrealBloomPass`) | Medium+ | **Keep, controlled**; threshold high; half-res |
| **Motion blur (real, per-object)** | Low | **Expensive** (velocity buffer) | — | — | **Avoid.** Replace with cheap camera-velocity radial/directional smear inside the lens pass, only while sprinting/turning fast |
| **Lens dust** | Subtle but convincing | Cheap (one small texture, blended near bright areas) | Lens pass | Medium+, appears when bright sources in view | **Keep, nearly invisible** |
| **Compression artefacts** | Only as event effect | Cheap (block quantise uniform-gated) | Lens pass | **Supernatural events/death only** | **Keep, gated** — never always-on (it becomes a VHS filter) |
| **Depth of field / focus changes** | Occasional drama | Moderate–expensive; needs depth + variable blur | Optional pass | Scripted moments only | **Optional (High preset), Phase 8.** Cheap fake: pre-blurred mip mix by depth |
| **Edge softness** | Minor | Cheap | Lens pass (tiny radial blur) | always | **Keep** (a few taps near edges) |
| **Hard circular lens mask / letterbox** | Style choice seen in refs | Free | Lens pass | preset | **Optional** (Q4) |
| **Lens flare/ghosts** | Seen in Bodycam 3 | Moderate | Separate | bright small sources | **Avoid by default**, maybe a very light version on the flashlight/streetlights |
| **Rain/droplets on lens** | Nice in rain scenes | Cheap overlay | Lens pass | Rain only | **Optional** |
| **Timestamp / REC HUD** | Flavour | Free (DOM) | UI | preset | **Optional** |
| **Scanlines / VHS / heavy grain** | No — explicitly to avoid | — | — | — | **Avoid** |

**Pass structure (target = 2 post passes):**
1. *Scene → HDR render target* (half-float, with overscan).
2. *Bloom* (optional, half-res mip blur).
3. **Lens/Camera uber-pass → screen:** UV barrel warp → 3-tap CA → exposure + tone-map (or `OutputPass`) → vignette → grain/noise → dust overlay → motion smear → gated compression/glitch → dither.
Anti-aliasing: MSAA on the scene target where supported, otherwise SMAA (Tier B). The pmndrs `EffectPass` can merge the lens effects automatically; a hand-written uber-pass gives tighter control and no dependency. **Decision deferred to a short Phase 1 spike** (build the uber-pass first; adopt pmndrs only if its bloom/SMAA justify the dependency).

### 3.2 Exposure without stalls
Render the scene to a half-float target → downsample a centre-weighted 32×32 copy → reduce to 1×1 average log-luminance on the GPU → a tiny ping-pong pass applies temporal adaptation (`a += (target − a)·(1 − exp(−dt/τ))`, with τ shorter for bright→dark than dark→bright or vice-versa, tuned by eye) → the lens pass reads the 1×1 value. **No `readPixels`, no CPU stall.** Authored exposure bias per zone/event (e.g. looking at the streetlight cluster, "light switches off") sits on top. Because the world is authored, a simple fallback is possible: drive exposure from game state only.

### 3.3 Camera motion (feels physical, stays responsive)
* **Aim = raw input** (use `requestPointerLock({ unadjustedMovement: true })` where supported; no smoothing on aim).
* **Visual camera = aim + additive spring-damped offsets** solved at a fixed timestep (e.g. 120 Hz) and interpolated: breathing (vertical/forward micro-motion + tiny roll, slower and larger when winded), walk bob (≈1–2 cm vertical, ≈0.5–1 cm lateral at walk), sprint bob (bigger, with pitch and forward lean), **turning lag** (roll/pitch offsets lag behind yaw velocity; aim itself never lags), stop-settling, direction-change weight shift, collision bump, curb/step landing.
* Comfort limits: roll ≤ ±2–3°, no camera pitch from footsteps beyond ≈0.3°, per-source intensity sliders + a master "camera motion" slider + reduce-motion preset.
* **Camera height**: real body-cams sit on the chest (see `cam sim 1`), the Bodycam game refs show eye-level hands. Decide with Q5/Phase 2 (default proposal: ≈1.45 m "chest-high head-bob camera", tunable).
* **Body/arms**: render hands/arms in a separate pass with their own FOV/near-plane (view-model) to avoid distortion and wall clipping; keep to hands + flashlight for FPV.

### 3.4 Gameplay-driven modulation (examples)

| Trigger | Parameter changes |
|---|---|
| Sprint | bob ↑, breathing ↑, FOV +3–5°, CA +0.2, motion smear on |
| Looking at a bright source | exposure drops; bloom threshold lowers; dust visible |
| Hollow within ≈25 m | grain ↑, small exposure dip, low-frequency flicker bias |
| Supernatural event | 0.3–1.0 s compression-glitch + CA spike + brief focus pull (optional) |
| Caught | strong CA + glitch + roll + exposure flash, then cut |

## 4. Architecture proposal

### 4.1 Principles
1. **Simulation and rendering are separate.** Fixed-timestep sim (60 Hz; camera springs 120 Hz) → interpolated render.
2. **Appearance is a view, not a brain.** `CreatureBrain` (FSM + director) → `CreatureBody` (kinematic position + collision) → `CreatureAppearance` (Hollow 3-D / image billboard / future sprite-sheet / future 3-D).
3. **Environments are plug-ins** that implement one interface; the engine never mentions "street".
4. **Everything streamed is pooled and disposed deliberately**; dispose counters are part of the debug panel.
5. **No dependency without a measured reason.**

### 4.2 Folder structure (vanilla TypeScript, no UI framework)
```
src/
  main.ts
  core/        Game.ts · GameLoop.ts (fixed step) · Renderer.ts · Settings.ts · Events.ts (typed bus) · Rng.ts (seeded) · Pool.ts · Debug.ts
  scene/       SceneManager.ts · FloatingOrigin.ts · Culling.ts · Lod.ts
  camera/      PhysicalCamera.ts · CameraMotion.ts (spring layers) · Exposure.ts · LensPass.ts (+ shaders) · Presets.ts
  player/      PlayerController.ts · Flashlight.ts · FirstPersonBody.ts · Input.ts
  creature/    framework/  MonsterDefinition.ts · MonsterRegistry.ts · CreatureSystem.ts · CreatureHost.ts (read-only view for player/world) ·
                           CreatureBrain.ts · BehaviourProfile.ts · SpecialBehaviour.ts · EncounterDirector.ts · Perception.ts (view-cone + occlusion) ·
                           CreatureBody.ts · LocomotionProfile.ts · CreatureAppearance.ts · AnimationController.ts · Profiles (audio/encounter/difficulty).ts
               monsters/   hollow/ (definition.ts · specials/UnnaturalPause.ts · HollowAppearance.ts · animation map · audio.ts · encounter.ts)
                           (one folder per future monster — nothing else changes; v1 contains only hollow/)
               shared/     ImageAppearance.ts · ImpostorAtlas.ts (billboard renderer shared by LOD2 and uploaded images)
               upload/     ImageValidator.ts · ImageProcessor.ts · CreatureStore.ts [IndexedDB] · CropModel.ts
  world/       EnvironmentRegistry.ts · EnvironmentDefinition.ts · ChunkManager.ts · SegmentKit.ts · Placement.ts · Materials/ ·
               environments/ street/ · valley/ · backrooms/
  physics/     Collision2D.ts (circle/capsule vs AABB/OBB, spatial hash) · Queries.ts (LOS, ground)
  audio/       AudioEngine.ts (buses, limiter) · SpatialVoice.ts · Occlusion.ts · Reverb.ts (generated IRs) · Ambience.ts · CreatureAudio.ts · Synth/
  fx/          Fog.ts · Particles.ts (dust, rain) · LightPools.ts · Decals.ts · Flicker.ts
  events/      HorrorEventSystem.ts · events/*.ts · Pacing.ts
  systems/     Difficulty.ts · SaveManager.ts (localStorage) · Records.ts · QualityManager.ts (presets + dynamic res + benchmark)
  ui/          screens/ (MainMenu · Hud · Pause · GameOver · Settings · CreatureCustomizer · Credits) · components/ · styles/
  assets/      Manifest.ts · Loader.ts (GLTF+KTX2+meshopt) · Cache.ts · (binary files live in /public/assets)
tools/         assets/ (pipeline scripts) · bake/ · perf/ (Playwright capture scripts)
docs/
tests/         unit/ · e2e/ · fixtures/
```

### 4.3 Key subsystems

**Game loop** — `requestAnimationFrame` → accumulate dt → N fixed steps (input, player, camera springs, creature brain/body, events, audio listener) → render with interpolation. Clamp dt (tab-switch) and pause on visibility change.

**Player & collision** — kinematic capsule on the XZ plane (circle for walls/poles, OBB for houses/cars), static colliders stored per chunk in a spatial hash; slide-and-resolve. **Rapier is not recommended for v1**: no dynamic bodies, no stairs/interiors, and it costs ≈15 MB unpacked / a WASM boot. Adopt only if enterable interiors with stairs or dynamic props are approved (decision gate in Phase 8/9).

**Chunk system (resolves "endless" vs "perfect one street")**
* An **authored segment kit**: 8–12 hand-composed street segments (≈40–60 m each, art-directed: house arrangement, driveway cars, pole/wire spans, tree clusters, set-piece slots) plus a few connectors (intersection, curve, dead-end). Variation inside a segment comes from **seeded placement of secondary dressing** (leaves, litter, weeds, bin positions, window states, flicker lights).
* `segmentId = index along street spine`; `rng = hash(worldSeed, index, layer)`; same seed ⇒ same world; "stable chunk IDs".
* Ring buffer: ahead 3–4, behind 1–2 (tune with fog distance); recycled by returning pooled `InstancedMesh`/`Object3D` to freelists, never `new` per chunk; building a segment is **time-sliced** (≤ 2 ms/frame) and its GPU resources pre-uploaded (`renderer.initTexture`, `compileAsync`) before it becomes visible.
* **Floating origin**: re-centre the scene every ≈1–2 km travelled; keep absolute distance in a `number` (double) so the HUD never loses precision.
* **Topology (Q9)**: bi-directional **street spine**; side streets end in fog-blocked dead-ends (fence/van/barricade + fog) so the world is a corridor, not an open map. This keeps density, fog and AI tractable.

**Creature architecture — multi-monster ready (DECISIONS §9; v1 ships exactly one monster, THE HOLLOW)**

*One generic framework, one folder per monster.* Everything a monster *is* lives in a single data-plus-factories object, `MonsterDefinition`. The framework only ever talks to that interface, so adding a monster later means adding a folder and one registry line — never editing the player controller, the world system or the framework.

```
MonsterDefinition  (src/creature/monsters/<id>/definition.ts — registered in MonsterRegistry)
 ├─ id, displayName
 ├─ behaviour    BehaviourProfile   states + transition tuning + declared behaviour tags
 │               specials[]         SpecialBehaviour plug-ins (Hollow: UnnaturalPause) — the ONE extension point for unique tricks
 ├─ locomotion   LocomotionProfile  speed/accel/turn per behaviour tag, collider shape, ground offset  (NO appearance data)
 ├─ appearance   AppearanceFactory  → CreatureAppearance (+ its own AnimationController)
 ├─ audio        CreatureAudioProfile   layers keyed by distance band / behaviour tag
 ├─ encounter    EncounterProfile       spawn rules, first-sighting window, cooldowns, escalation
 ├─ difficulty   DifficultyProfile      multipliers on top of the global difficulty setting
 └─ capture      CaptureSequenceId      which game-over sequence plays on ATTACK (the player controller never knows the monster)

CreatureSystem  (framework; hosts N instances, v1 runs one)
  CreatureBrain  (generic FSM runner: DORMANT→OBSERVING→STALKING→HUNTING→CHASING→ATTACK, driven by the BehaviourProfile;
                  EncounterDirector reads EncounterProfile; Perception = view cone + 2-D LOS vs colliders)
     ↓ intent {desiredVelocity, facing, gazeTarget, behaviourTag, specialRequests}
  CreatureBody   (world position in doubles; kinematic move-and-slide vs chunk colliders using LocomotionProfile.collider;
                  stuck detector → relocate off-screen under visibility rules)       ← collision + navigation: appearance-blind
     ↓ state {pos, vel, facing, behaviourTag, distanceToPlayer, observed}
  CreatureAppearance (setLod(d), update(state,dt), setObserved(b), dispose()) + AnimationController (behaviourTag → clips/pose)
     ├─ HollowAppearance  (GLB skinned mesh LOD0/LOD1 + procedural layer; LOD2 impostor)       [v1]
     └─ ImageAppearance   (billboard; full-body / face / silhouette)                           [v1, Phase 5]
```

*Rules that keep it extensible (each is testable):*
1. **AI never imports an appearance; appearance never moves the creature.** No root motion, no mesh-derived collision. Animation is cosmetic and *reads* body state.
2. **Collision and navigation read only `LocomotionProfile`.** An uploaded image, a skinned GLB or a future model with long hair cannot change where the creature can stand.
3. **Player controller and world know creatures only through the narrow `CreatureHost` read-only view** (positions, `observed`, `distance`, events such as `PlayerCaptured{monsterId, captureSequenceId}`). They never import anything under `creature/monsters/*`. *Enforced by a unit test that scans imports.*
4. **Unique behaviour = a `SpecialBehaviour` plug-in**, not an `if (monsterId === …)` in the framework. The Unnatural Pause is the first one.
5. **Custom uploaded-image creature = an appearance override** (`definition.withAppearance(imageAppearanceFactory)`); it keeps the Hollow's brain, locomotion, audio, encounter and difficulty profiles, so the player's image *is hunted by exactly the same AI*. (It may later also choose a different base monster — no code change needed.)
6. **Per-monster audio, encounter design and difficulty are profiles consumed by generic systems** (`CreatureAudio`, `EncounterDirector`, `Difficulty`), never hard-coded in them.

*Extensibility proof without building a second monster:* a **test-only fixture monster** (capsule body, different speeds, a trivial special behaviour, different capture-sequence id) is registered inside unit tests and run through the unchanged framework + player + world stubs. If that passes, the seams are real. The fixture is **not shipped** and is not a creature design.

*Guardrails against over-engineering (v1 priority = THE HOLLOW only):* the abstraction budget is limited to the seams above; no editor, no scripting language, no hot-reload registry, no multi-monster simultaneity arbitration beyond "the framework API accepts N instances". The one-line v1 roster is `['hollow']`. Future monsters (e.g. the **long-haired pale ghost** the owner mentioned, based on a separate visual reference that is *not yet in the project folder*) are **out of scope until the first monster and the first environment are polished**; each will need its own concept sheet and originality check, same gate as the Hollow.

The brain never imports an appearance. Unit tests run the brain with a stub appearance.

**Navigation** — no navmesh (streamed world). Use the street spine as a "corridor field" + local steering that avoids per-chunk obstacle circles/boxes; stuck detection (speed < ε for t) → relocation only when out of view and behind occluders/fog.

**The Unnatural Pause** — `observed = dot(camForward, toCreature) > cos(0.8·halfFOV) && los2D(player, creature)`; hysteresis (on after 0.15 s, off after a randomised 0.4–1.2 s unobserved); on pause: ease animation time-scale to 0, procedural head tilt toward the player; limits: only in OBSERVING/STALKING, cooldown 20–40 s, never in CHASING. Differentiator vs the "weeping-statue" trope: the Hollow *keeps approaching while unobserved in STALKING*, and pauses are a rare tell, not the core rule.

**Audio** — native Web Audio: buses (master → music/sfx/ambience → limiter), `PannerNode` (HRTF for the creature/events, equal-power for far ambience), distance model per voice, **occlusion = low-pass + gain from LOS/obstacle count** (cheap raycasts at ≤10 Hz), reverb zones via `ConvolverNode` with **procedurally generated IRs** (street = short/bright, garage/interior = darker/longer), randomised intervals + cooldown scheduler, a "distance-driven creature mix" (footstep layer → breathing → heartbeat/distortion), and `AudioContext` resumed on the first menu click (autoplay policy). Howler adds nothing here and has been unmaintained since 2023.

**Post/FX stack** — see §3.

**Persistence** — `localStorage` for settings/records (versioned JSON, hand validated). **IndexedDB** for creature images: store the **processed Blob** (cropped, downscaled ≤1024², re-encoded to WebP/PNG) + metadata `{mode, offset, scale, createdAt}`; request `navigator.storage.persist()`; handle quota errors. Re-encoding through a canvas also **strips EXIF/GPS** (a privacy bonus).

**Upload pipeline & safety** — accept PNG/JPEG/WebP only (check magic bytes, not just MIME/extension), ≤5 MB, decode with `createImageBitmap(blob, { imageOrientation: "from-image" })`, cap decoded pixels (≈16 MP) to avoid decompression bombs, reject SVG/animated GIF, take the first frame of animated WebP, preview via the same renderer path as the game (miniature scene). HEIC/HEIF (iPhone selfies) usually can't be decoded by desktop browsers — show a clear message. No background-removal ML in v1 (adds MBs of model weights); Silhouette mode and a **feathered elliptical mask** give non-transparent photos a usable look. Optional future: on-device background removal.

**Image-creature presentation** — Y-axis billboard (not full sprite) ≈2.5 m tall, ground-contact blob shadow, vertical gradient darkening in fog, slight vertex bend + sway synchronised with a fake footfall, proximity darkening, optional two-layer parallax (silhouette backing + image front) for the "face" mode. The **same billboard renderer serves the Hollow's LOD2 impostor**, so LOD2 and custom images share code and tests.

**Debug/perf panel** — FPS, CPU ms (JS), GPU ms where `EXT_disjoint_timer_query_webgl2` exists, `renderer.info` (calls, triangles, geometries, textures), active chunks/objects, pool sizes, JS heap (Chrome `performance.memory`), disposal counters, frame-time histogram. Dev-only gating.

### 4.5 UI architecture
Vanilla TypeScript + CSS (no React): screens are small classes that mount/unmount DOM over the canvas; a single state machine (`Boot → Menu → Customizer → Playing ⇄ Paused → GameOver`) in `Game.ts`. R3F is unnecessary for a single-canvas game and would add overhead.

## 5. Procedural/streaming details that matter for performance

| Topic | Decision |
|---|---|
| Static props | Per-type **InstancedMesh** pooled per chunk; evaluate **BatchedMesh** (r187 has fixes) for heterogeneous props in the Phase 1 spike — measure draw calls vs CPU cost |
| Culling | Frustum + distance (use fog far as the cull distance); chunk-level cull first |
| Shadows | **1** directional light (overcast ⇒ soft/low-contrast) with a tight 2k (A) / 1k (B) map around the player; everything else uses blob/baked AO; flashlight shadow optional on High only |
| Lights | ≤ 1–2 real-time dynamic lights plus the flashlight; streetlights are **emissive + additive light-pool cards + analytic road specular**, not real lights |
| Wet road | Roughness/puddle mask + environment map + **analytic specular streaks from the nearest 4 streetlights**; no SSR |
| Fog | Exp² + height falloff in material shaders, sky-matched; aerial-perspective desaturation per material; ~~no ray-marched volumetrics~~ **superseded 2026-12-21: localised, budgeted ray-marching (half-res, per-ray light hulls, depth-clipped; see ATMOSPHERIC_LIGHTING_DESIGN.md); the additive cone + motes remain as the quality-Off fallback** |
| Particles | One `Points`/instanced quad system, ≤ 500 dust motes, ≤ ≈2k rain streaks (optional); particles are pooled |
| Textures | KTX2 (UASTC normals / ETC1S colour), 1k default, 2k only hero; ORM-packed; shared |
| Disposal | Central `ResourceTracker`; leak test = soak 30–60 min while counting `renderer.info.memory` and JS heap |
| Compile hitches | Pre-warm materials/variants at load; `renderer.compileAsync`; avoid new shader variants at runtime |

## 6. Performance feasibility

### 6.1 Reference hardware (proposal — needs your designation, Q3)

| Tier | Representative hardware | Target | Notes |
|---|---|---|---|
| **A — Reference** | RTX 3050 / RTX 4050 Laptop-class dGPU, 6–8 core CPU, 16 GB RAM, Chrome/Edge stable, 1080p | **60 FPS target** on High-Medium | Your dev laptop has an RTX 4050 Laptop |
| **B — Integrated** | Radeon 780M-class iGPU | 1080p at render-scale ≈0.7–0.8, **target 60 / floor 45** on Low-Medium, *best effort* | Your dev laptop also has a Radeon 780M — test by forcing the browser onto it in Windows Graphics settings |
| **C — Weak** | Intel UHD/Iris Xe-class | 720p-ish, 30 FPS Low, *best effort* | **Cannot be tested on this machine** |

Laptop caveats: thermal throttling and power mode change results — test plugged-in, record GPU selection, and note that Windows may run Chrome on the iGPU unless set otherwise (`powerPreference: "high-performance"` is a request, not a guarantee).

### 6.2 Proposed budgets (to be validated)

| Metric | Tier A | Tier B |
|---|---|---|
| Frame time | ≤ 16.6 ms (JS ≤ 6 ms, GPU ≤ 11 ms) | ≤ 22 ms (floor 45 FPS) |
| Draw calls | ≤ 250 | ≤ 150 |
| Triangles in view | ≤ 1.5 M | ≤ 600 k |
| Texture VRAM | ≤ 600 MB | ≤ 300 MB |
| JS heap (steady) | ≤ 300 MB, **flat over 60 min** | same |
| Per-frame allocations in hot paths | 0 | 0 |
| Dynamic resolution | 0.6–1.0, step 0.05, hysteresis | same |
| Main-thread hitches > 50 ms | none during streaming | none |

### 6.3 Ranked risks

| # | Risk | Why | Mitigation | Verify by |
|---|---|---|---|---|
| R1 | **Asset weight** (Poly Haven polys/textures; houses of unknown quality) | One un-decimated prop can eat the triangle budget | Mandatory pipeline (decimate, KTX2); budgets enforced in the manifest | Phase 1 spike with real assets |
| R2 | **Fill-rate/overdraw on iGPU** (foliage cards, fog cards, particles, lens overscan, bloom) | Tier B is bandwidth-bound | Render-scale + dynamic resolution; half-res bloom; cap alpha overdraw; overscan quality param | Tier B tests |
| R3 | **Streaming hitches** (GPU uploads, shader compile, GC) | Visible stutter kills horror | Time-sliced build, pre-upload, pre-warm, pooling | Frame-time histogram while walking 10 min |
| R4 | **Lens pass + overscan cost** at 1080p on Tier B | Extra pixels × several taps | Estimate ≈1–2 ms on iGPU *(estimate)*; make overscan/CA taps preset-driven | Phase 1 measurements |
| R5 | **Shadows + skinned creature at close range** | Max-proximity case | Creature LOD1 at mid-range, no creature shadow on Low, blob shadow | Max-proximity test (H §G) |
| R6 | **Resource leaks** from chunk recycling | Endless world | ResourceTracker + soak test | 60-min soak |
| R7 | **Browser/GPU variance** (hardware accel off, hybrid GPU, Firefox/Safari quirks) | Real users | Feature detection, fallbacks, benchmark-based preset | Cross-browser pass |
| R8 | **Toolchain churn** (TypeScript 7, Vite 8, pmndrs peer ≤ r187) | New majors | Pin versions; scaffold-time compatibility check | Phase 1 day 1 |
| R9 | **Looks-vs-assets gap** (no CC0 houses) | Could undermine the "real place" goal | Q7 decision; shortlist review before Phase 3 | Visual shortlist |
| R10 | **Baked lighting impossible** without a bake tool | Flat-looking static geometry | IBL + AO + light pools + GTAO (High); optional headless bake (Q8) | Phase 1 look test |
| R11 | **Creature readability in fog** | Too dark → invisible; too bright → silly | LOD2 silhouette tuned against the W3 reference; fog-band tuning | Playtests |
| R12 | **Measurement validity** | Headless Chrome uses software GL; hidden panes throttle | Headed Chrome with GPU flags for perf runs; the in-app browser pane only for visual checks | Documented perf procedure |

### 6.4 Measurement plan
In-game panel (§4.3); scripted camera path + scripted creature approach (deterministic seed, `?seed=&path=`); **Playwright (headed Chrome, GPU enabled)** to capture frame-time percentiles (avg/95/99), `renderer.info`, heap; compare Tier A vs Tier B on the dev laptop; record in `docs/PERF_LOG.md` per phase. **No FPS claim will be made before a measurement exists.**

## 7. Feasibility verdicts for the big asks

| Requirement | Verdict | Condition |
|---|---|---|
| Photoreal-*feeling* abandoned street in a browser | **Feasible with constraints** | Strong PBR materials + good houses + exposure/fog/light discipline; not UE5 fidelity |
| Endless procedural world with the quality of a hand-built street | **Feasible** via the authored segment kit; **risky** if fully procedural | Approve CF-09 |
| Bodycam-like physical camera | **Feasible**, cheap, high impact | Subtle by default, presets |
| Real baked lighting | **Not feasible without a tool** | Approximation or headless bake (Q8) |
| Wet-asphalt reflections | **Feasible** via analytic streaks + roughness | No SSR |
| Hollow with LOD0/1/2 and no popping | **Feasible** | Dithered cross-fade hidden inside fog; LOD2 impostor atlas generated at runtime |
| Hollow from CC0 base without Blender | **Feasible, needs a spike** | Finger bones, proportion scaling quality |
| Custom image creature as a true gameplay system | **Feasible** | Appearance contract + same brain/body |
| Browser-side privacy for uploads | **Feasible** | No network calls; EXIF stripped; documented |
| 60 FPS @1080p on Tier A | **Plausible, unproven** | Measure in Phase 1; budgets above |
| 60 FPS on integrated graphics | **Uncertain** | Render-scale + presets; "best effort" |
| Full occlusion-aware audio | **Feasible** at "simple approximation" level | LOS → low-pass |
| Rapier physics | **Not needed for v1** | Adoption criteria in §4.3 |
| WebGPU/TSL | **Defer** | Phase 8 evaluation |

## 8. Browser support (proposed)
Chrome/Edge (primary, tested), Firefox (secondary, tested), Safari (best-effort). Desktop only; keyboard + mouse; pointer lock required. Mobile/touch is a non-goal.

## 9. Testing strategy (summary — full plan in `DEVELOPMENT_PLAN.md`)
Vitest for pure logic (seeded RNG determinism, chunk IDs, FSM transitions, spring solvers, difficulty curve, audio scheduler, upload validator); Playwright for smoke/E2E (menu → play → die → retry; upload flow; settings persistence) and screenshot comparison with a fixed seed; a **Camera Lab** scene for the six mandated comparisons (raw / final / FX off / FX on / Low / High); soak and perf scripts.
