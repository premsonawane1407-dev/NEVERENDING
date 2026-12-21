# PHASE 1 PLAN — "Camera Lab" (rendering + visual prototype)

> Status (2026-12-19): **BUILT — awaiting your visual review and go/no-go.** Implementation started on your go-ahead; results, measurements and the acceptance checklist are in [`PHASE1_REPORT.md`](PHASE1_REPORT.md) and [`PHASE1_PERF.md`](PHASE1_PERF.md). The plan below is kept as originally written.
> Inputs: `DECISIONS.md`, `ART_DIRECTION.md` (proposal), `ASSET_SHORTLIST.md` (tier P1), `TECHNICAL_FEASIBILITY.md`, `TOOLCHAIN_REPORT.md`.
> Size: L (relative). No calendar promises. **Every number below marked (target) is a goal to be measured, not a result.**

## 1. Purpose
Prove two things **before any gameplay exists**: (1) the **look** — a street that could be filmed with a real camera, convincing *without* post-processing and better *with* a physical-camera pass; (2) the **performance envelope** on your two real GPUs. Phase 1 ends in a visual **go/no-go that you make**.
**Non-goals:** player controller feel, creature AI, audio, UI screens, streaming/chunks, upload feature, enterable interiors, any gameplay.

## 2. What is already in place (verified, `TOOLCHAIN_REPORT.md`)
Vite 8.4.4 + TypeScript 7.1.2 + three 0.187.0 scaffold · vitest · Playwright driving system Edge/Chrome (iGPU and dGPU selectable) · `@gltf-transform` 4.5.1 + `toktx` 4.4.2 pipeline self-test passing · seeded RNG module with tests. **Not yet:** any render code, assets, perf harness.

## 3. Work breakdown (in order; each item lists its evidence)
| # | Work item | Output / evidence |
|---|---|---|
| 1.1 | **Asset intake pipeline** — `tools/assets/{fetch,process}.mjs`: download CC0 direct sources (after your OK), hash originals into `assets-src/`, process (KTX2 ETC1S/UASTC, ORM pack, simplify, meshopt), write `assets/manifest.json`, generate credits data. Build fails on an asset without a manifest record | Manifest + shipped sizes printed; self-test stays green |
| 1.2 | **Renderer shell** — `core/Renderer` (WebGL2, HalfFloat HDR target, overscan 10–15 %), `GameLoop` skeleton (fixed step + interpolated render), `Debug` panel (FPS, CPU ms, **GPU ms via `EXT_disjoint_timer_query_webgl2`**, `renderer.info`, heap, frame-time histogram) | Panel visible; numbers match Playwright capture |
| 1.3 | **Typed `Settings` schema** (DECISIONS §3): graphics preset (Low/Med/High/Custom), render scale, shadow quality, texture quality, post-processing intensity, fog quality, creature-LOD distance; camera preset (Documentary/Bodycam), intensity 0–100, circular mask, letterbox, timestamp/REC (default **off**), reduced-flashing; versioned JSON in `localStorage`, hand-validated | Unit tests: defaults, validation, migration, clamping |
| 1.4 | **Test street ("Lab street")** — ≈ 100 m strip: road/sidewalk/lawn layers, 2 houses (+ grey-box fallback), wooden pole + procedural wires + procedural **cobra-head lamps**, covered car + wagon, mailbox, shrub, one HDRI for IBL, one directional shadow, exp² + height fog (3 presets), sky gradient | Reproducible scene from a fixed seed |
| 1.5 | **Materials & light** — layered asphalt shader (macro variation, puddle/wet mask, analytic streetlight specular), wall grime/desaturation shader, streetlight **light-pool cards**, flashlight spot + shaft with ≤ 500 motes, window cards with interior silhouettes | Side-by-side stills; draw-call and cost deltas logged |
| 1.6 | **`LensPass` uber-shader** (one pass): barrel distortion with overscan, edge-weighted lateral CA, vignette, grain, dust, event-gated compression glitch (off in Lab by default), **GPU 1×1 log-luminance auto-exposure** (ping-pong, no `readPixels`). Optional half-res bloom as the only other pass | Each effect individually toggleable; per-effect cost measured |
| 1.7 | **Camera Lab UI** — preset switch, 0–100 % slider, mask/letterbox/timestamp toggles, fog preset, effect checklist, free-fly + simple walk camera, **stand-in creature** (capsule/silhouette) at 20/40/80/120 m | Interactive page on `npm run dev` |
| 1.8 | **Perf harness** — `tools/perf/capture.mjs` (Playwright + Edge/Chrome, both GPU modes, fixed camera path, warm-up, 1080p): avg / p50 / p95 / p99 / 1 %-low frame time, GPU ms, CPU ms, draw calls, triangles, textures/VRAM estimate, heap growth; writes JSON + Markdown | `perf-results/*.json`, summarised in the report |
| 1.9 | **Visual capture** — deterministic stills from fixed camera/seed: the **six mandated comparisons** (raw · final · FX off · FX on · Low · High) + **intensity ladder 0/25/50/75/100 % for both presets** + 3 fog presets; `tools/perf/luma.mjs` measures mean luma, saturation, p95, crushed-blacks % | `captures/` + a stats table against ART_DIRECTION §3 targets |
| 1.10 | **Spikes with decisions** — custom lens pass vs `postprocessing`; `InstancedMesh` vs `BatchedMesh`; exposure method; overscan size; dynamic-resolution prototype; KTX2 normal-map (UASTC) quality | One paragraph each: measured numbers + decision |
| 1.11 | **Tests** — unit: Settings, exposure math, distortion UV mapping (round-trip), Rng; e2e: page boots, console clean, toggles change pixels, no WebGL errors; budget assertions in the perf harness | `npm test` + `npm run smoke` green |
| 1.12 | **Phase report** — what is implemented / tested how / not tested / assets with licences / measured numbers / limitations; **go/no-go recommendation** | `docs/PHASE1_REPORT.md` |

## 4. Module map (additions only)
`src/core/{Renderer,GameLoop,Settings,Debug}.ts` · `src/camera/{LensPass,Exposure,Presets}.ts` (+ GLSL) · `src/fx/{Fog,LightPools}.ts` · `src/world/Lab.ts` (+ `materials/`) · `src/assets/{Loader,Manifest}.ts` · `tools/assets/*` · `tools/perf/*` · `tests/{unit,e2e}/*`. Nothing here imports gameplay modules, so Phase 2+ can't be blocked by Phase 1 shortcuts.

## 5. Measurement protocol (so numbers can be trusted)
* **Hardware states:** Tier A = Edge/Chrome with `--force_high_performance_gpu` (RTX 4050 Laptop); Tier B = default launch (Radeon 780M). Record the reported `UNMASKED_RENDERER` in every result file.
* **Conditions:** laptop on AC power, Windows power mode "Best performance", no other heavy apps, same browser build, 1920×1080 canvas, `devicePixelRatio` 1. Note ambient: headless vs headed difference is checked once and recorded.
* **Runs:** 10 s warm-up (shader compile + texture upload) → 60 s capture along a fixed camera path; ≥ 3 repeats; report median of repeats + spread.
* **Metrics:** average, p50, p95, p99, 1 %-low frame time; frames > 16.6 ms and > 33 ms; GPU ms (timer queries where available); CPU JS ms; draw calls; triangles; geometries/textures; JS heap start→end (leak check).
* **Rule:** any sentence in a report that says a target "is met" must cite a result file. **No result file ⇒ no claim.** 60 FPS on iGPU is a *target* (45 FPS floor accepted, DECISIONS Q3).

## 6. Visual protocol
Same seed, same camera path, same time-of-"day" (there is only one). Files named `NN_<mode>_<preset>_<intensity>.png`. The **FX-off render must stand alone**; judged on the stills *and* live. Stats from §1.9 are shown beside every still so "darker/blurrier" isn't a matter of taste alone.

## 7. Acceptance checklist (from DEVELOPMENT_PLAN Phase 1 + DECISIONS)
- [ ] Six comparison renders + intensity ladder produced and **reviewed by you**
- [ ] Final render improves perceived realism vs raw **without being darker or blurrier** (stats + your eyes)
- [ ] **FX-off render already looks convincing** (Q4 gate)
- [ ] Measured frame stats on **Tier A and Tier B** recorded; no un-measured claims
- [ ] Each lens effect individually toggleable; per-effect cost recorded
- [ ] `Settings` schema + player-facing graphics options present and tested
- [ ] Art-budget **go/no-go** decided by you
- [ ] Console clean; unit + smoke tests green; every asset in `manifest.json`

## 8. Risks specific to Phase 1
| Risk | Plan |
|---|---|
| Look reads as "tech demo" | Grime/variation shaders, hand-placed clutter, three house colourways; ART_DIRECTION §9 checks |
| Overscan eats fill-rate on iGPU | Measure 0/10/15 % overscan on Tier B; dynamic-resolution prototype |
| KTX2 normal maps blocky | UASTC for normals; compare against PNG still; fall back to larger texture or BC5 path |
| Missing assets (trees, dry grass, crack decals) | Procedural masks first; Fab "Forest Floor" (if you claim it) for leaf-litter; gaps listed in `ASSET_SHORTLIST` §7 |
| Fab/CC-BY asset style mismatch | Shared grade + grime shader; reject anything that still looks off at review |
| Float RT / timer-query unavailable on other GPUs | Feature-detect; fall back to 8-bit target / CPU timing; Lab reports what it used |

## 9. What I need from you before implementation starts
1. **Approve or amend** `ART_DIRECTION.md` (palette, fog presets, lamp warmth, "impossible place" list now/later/never).
2. ✅ **Done 2026-12-18:** the 7 direct CC0 downloads (39.9 MB) are in `assets-src/` with checksums and `assets/manifest.json` (script: `npm run assets:fetch`; inspect: `node tools/assets/inspect.mjs`). Optional extras (+6.4 MB) not downloaded.
3. **Do the 4 Sketchfab downloads** (§2b: two houses, wagon, mailbox) — or tell me to proceed with grey-box houses first.
4. **Fab:** the EULA is accepted and both fitting items (Wooden Garage, Forest Floor) are **claimed in your library, not downloaded** — *neither is required for Phase 1*; say if you want them downloaded and processed now or at Phase 3.
5. **Say "start Phase 1."**
