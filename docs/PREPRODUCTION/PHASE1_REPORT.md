# PHASE 1 REPORT — the Camera Lab

> Date: 2026-12-19 · Status: **built and verified by automation; waiting for your eyes and your go/no-go.**
> Every claim below names its evidence. Things I did **not** test or measure are listed in §8 — please read that section.
> Companion files: [`PHASE1_PERF.md`](PHASE1_PERF.md) (generated performance tables) · `captures/` (33 stills + the control-panel screenshot + `STATS.md`, `stats.json`, `REFERENCE_STATS.md`, `SHARPNESS.md`) · `assets/CREDITS.md`.

## 1. In one paragraph
There is now a runnable **Camera Lab**: a ~250 m abandoned US suburban street under overcast dusk fog, with lit streetlights, wooden utility poles and sagging wires, wet cracked asphalt, houses, cars, trees and a flashlight, viewed through a physical-camera pipeline (HDR target, GPU auto-exposure, one lens pass) with a **Documentary** default and a **Bodycam** preset, a 0–100 % intensity slider, optional circular mask / letterbox / original-design REC overlay, and the graphics options you listed. Run it with `npm run dev`. It is a **look-and-performance lab, not a game**: no player feel, no creature AI, no audio, no UI beyond a dev panel. On both of your GPUs it renders far inside the frame budgets I proposed; the Radeon 780M at the High preset shows occasional long frames (§5).

## 2. What exists (all in this folder)
| Area | What | Where |
|---|---|---|
| Rendering pipeline | WebGL2 · half-float HDR scene target (optional 4× MSAA) · **overscan** sized from the distortion · **GPU auto-exposure** (centre-weighted log-luminance meter + asymmetric adaptation, no readback) · **one lens pass**: barrel distortion, edge-weighted chromatic aberration, vignette, grain/sensor noise, lens dust (screen-fixed), optional circular mask + letterbox, filmic tone map + grade | `src/core/Renderer.ts`, `src/camera/*` |
| Settings | typed, versioned, hand-validated schema (graphics preset/scale/shadows/textures/post-%/fog/creature-LOD/AA, camera preset/intensity/mask/letterbox/timestamp, **reduced flashing**), persisted to `localStorage` | `src/core/Settings.ts` |
| World | road/curbs/sidewalks/lawns/driveways; 18 stand-in houses (2 archetypes × 3 colourways, interior-silhouette window cards, a few lit); 61 trees; wooden pole line + procedural catenary wires; 7 cobra-head lamps (one dead, one flickering); mailboxes; 4 tarped cars; shrubs; sky dome sharing the fog colour | `src/world/*` |
| Surfaces | procedural shader features on top of the KTX2 textures: Voronoi cracking, repair patches, worn double-yellow line, wet patches/tyre tracks + analytic streetlight streaks (asphalt); slab joints, cracks, moss, damp (concrete); dead-grass tint (lawn); clapboard boards, grime, peeling (houses) | `src/world/materials.ts` |
| Atmosphere | exp² fog with height falloff and aerial-perspective desaturation (fog colour = sky horizon) · additive lamp pools + halos · two real point lights crossfaded between the nearest lamps · one shadowed directional "overcast key" · IBL from a **cooled, desaturated** HDRI · flashlight (spot + fog-density-scaled beam + ≤450 world-fixed dust motes) | `src/world/*`, `src/fx/Flashlight.ts` |
| Lab tooling | control panel (lil-gui), walk/fly camera, auto-walk path, 3-LOD stand-in creature, `window.__lab` API | `src/lab/*` |
| Pipelines | asset intake (download + hash + manifest), processing (KTX2, decimation, regrouping), credits generation; Playwright harness for stills, stats, e2e and performance on a chosen GPU | `tools/*` |
Size: ~1,950 lines of TypeScript in `src/`, ~1,100 more in `tools/` and `tests/`. Production build: 840 kB JS (230 kB gzip) + 0.56 MB basis transcoder; `dist/` is 24.3 MB of which **18.9 MB is processed assets**.

## 3. Evidence that it works
| Check | Result |
|---|---|
| Type check (TypeScript 7.1.2, strict) | **clean** |
| Unit tests (`npm test`) | **24 / 24** — settings validation/clamping/persistence, distortion maths (round-trip, overscan), exposure adaptation (monotone, asymmetric, frame-rate independent), lens presets (owner limits: Documentary ≤ 5 % distortion, ≤ 0.6 px CA), luma statistics, seeded RNG |
| End-to-end (`node tools/perf/e2e.mjs`, real Edge, RTX 4050) | **24 / 24** — deterministic stills (identical pixel hash); raw ≠ lab; intensity 0 ≠ 100; **each of the 6 lens effects changes pixels when toggled**; Bodycam ≠ Documentary; mask/letterbox work and are ignored in Documentary; fog presets differ; Low preset renders at reduced resolution; exposure settles gradually after a view cut; settings survive a reload; stand-in LOD switches by distance and by the LOD-distance setting; **reduced-flashing holds the flickering lamp steady**; no WebGL error; console clean |
| Boot smoke (`npm run smoke`) | Lab boots in **Edge and Chrome on both GPUs**, WebGL2 + float targets + GPU timer queries present, build 2–4 s, 0 console messages |
| Asset hygiene | 8 assets in `assets/manifest.json` with SHA-256 + licence; credits check passes (build would fail on a CC-BY asset without credit text) |
Defects the checks found **and I fixed** during the build: fog distance was computed per vertex (washed out the huge ground planes) · additive lamp pools painted the foreground road orange · flashlight shadow acne · the lens-dust effect was invisible (failed its own test) · the flashlight and beam were ~100× too faint · the lamp flicker ignored the reduced-flashing setting · my first power-state logging recorded nulls (see §5).

## 4. Visual results (judge these with your eyes — `captures/`)
**Review order:** `01_raw` → `02_final` → `03_fx_off` → `04_fx_on` → `05_low` → `06_high` (the six comparisons) · `ladder_doc_000…100` and `ladder_body_000…100` (intensity) · `fog_light/medium/heavy` · `bodycam_mask/letterbox/both` · `timestamp_overlay` · `creature_20/40/80/120m` · `only_no_<effect>` (each effect removed from the 100 % look) · `lab_ui_panel` (the control panel).
Measured on those stills (same formula for your references: Rec.709 luma on sRGB values, HSV saturation):
| | mean luma | mean saturation | p95 | crushed < 8 % |
|---|---|---|---|---|
| **Art-direction target** | 0.25–0.40 | 0.15–0.30 | ≤ 0.75 | ≤ 10 % |
| Your W1–W5 street/fog references (recomputed) | 0.25–0.41 | 0.13–0.31 | 0.61–0.94 | 0–31 % |
| Lab **raw** | 0.314 | 0.144 | 0.608 | 3.5 % |
| Lab **final** (Documentary 60 %) | 0.341 | 0.220 | 0.663 | 6.0 % |
| Lab fog light / medium / heavy | 0.345 / 0.341 / 0.342 | 0.195 / 0.220 / 0.200 | 0.70 / 0.66 / 0.63 | 10.0 / 6.0 / 0.5 % |
**"Not darker, not blurrier" (your criterion):** the final is **not darker** than raw (whole-frame luma 0.341 vs 0.314; central 70 %: +10.5 %). There is **no blur pass** in the chain; edge energy of the central 70 % is **100.7 % of raw at default grain**, and **93.2 % of raw with grain off** (the bilinear distortion resample plus anti-aliasing soften pixel-level edges by ~7 %). So it is not meaningfully softer, but it is not sharper either (`captures/SHARPNESS.md`).
**My own honest read of the pictures:** the scene hangs together as one place — fog layering, the warm-against-cold lamp accents, the wet-road sheen and the cracked asphalt are the strongest parts, and the raw render already stands on its own (your "must look real without post" gate). The lens pass is **subtle at Documentary** by design (a cooler grade, gentle edge falloff and barrel curvature, fine grain) and obvious only at Bodycam strength with mask and letterbox. The weakest parts are the **boxy stand-in houses** (flat window cards, no real facade depth), the **shrubs** (read as small weeds), and the **flashlight**, which is quiet in this fairly bright dusk — the beam shows as a soft glow in fog, not a hard cone. Whether this reaches "a place someone could film" is **your call**; I think the distance reads convincingly and the near-field is where the stand-ins show.

## 5. Performance — measured (full tables: [`PHASE1_PERF.md`](PHASE1_PERF.md))
Conditions: production build, Edge 159, headless, **1920×1080**, uncapped (no vsync/frame limit, so it shows headroom), auto-walk along the street, 3 repeats × 12 s after 5 s warm-up, medians. **AC power, Windows power plan "Balanced"** (not "Best performance"). GPU time = timer query over the whole frame.
| Default look (Documentary 60 %) | avg frame | p95 | p99 | GPU ms | draw calls* | triangles* |
|---|---|---|---|---|---|---|
| **RTX 4050 — High** | **3.70 ms (271 fps)** | 4.9 ms | 5.9 ms | 3.0 | 277 | 1.66 M |
| RTX 4050 — Medium / Low | 2.15 / 1.65 ms | 3.2 / 2.4 ms | 4.2 / 3.0 ms | 1.55 / 0.97 | 251 / 123 | 1.19 M / 0.53 M |
| **Radeon 780M — High** | **7.83 ms (128 fps)** | **14.5 ms** | **34.6 ms** | 7.8 | 284 | 1.67 M |
| Radeon 780M — Medium / Low | 3.53 / 2.03 ms | 5.7 / 3.4 ms | 20.4 / 5.0 ms | 3.45 / 1.94 | 231 / 179 | 1.15 M / 0.59 M |
\* includes the shadow-map pass (geometry counted twice) — an upper bound on what is visible.
**What this does and does not say**
* **Tier A (RTX 4050), 60 FPS @ 1080p target:** met with a large margin at every preset in this lab scene (worst config p99 = 18 ms; ≤ 1.1 % of frames over 16.7 ms). The post chain is cheap: GPU time raw 2.3 → lens chain with effects off 2.9 → Documentary 60 % 3.0 → Documentary 100 % 3.2 → Bodycam 100 % (largest overscan, ×1.16) 3.7 ms.
* **Tier B (Radeon 780M), 60 FPS target / 45 FPS floor with reduced settings:** **average and p95 are within the 60 FPS budget at High; the tail is not**: p99 = 34.6 ms and the slowest 1 % of frames average ~62 ms (16 fps). Anti-aliasing is the single biggest cost there (**MSAA off saves 2.3 ms**). **Medium meets the 45 FPS floor including its tail (p99 20.4 ms) and Low is comfortable.** So for the iGPU the honest statement is: *Medium is the stable preset; High needs the tail investigated.* I have not found the cause of the High-preset hitches (candidates: MSAA resolve + shadow map on shared memory; not diagnosed).
* **Proposed budgets (draw calls ≤ 250 / ≤ 1.5 M triangles on Tier A) are slightly exceeded at High (277 / 1.66 M)** because the licensed trees are placed as individual clones; this is well within the *frame-time* budget but would cost on a weaker CPU. Instancing the trees and merging per-house meshes is the known fix (Phase 3).
* **On battery the same laptop behaves very differently:** the RTX 4050 was power-capped to roughly 660–1,200 MHz of 3,105 (checked with `nvidia-smi`): default look at High **6.4 ms avg, p99 107 ms** (earlier build, reduced protocol, kept in `PHASE1_PERF.md` as the conservative case). If players will run unplugged, expect that.
* **Not measured:** VRAM / process memory · Firefox / Safari · a headed, vsynced window · iGPU clock speed · per-effect cost of CA/grain/dust/vignette individually (they share one pass; only aggregate steps above were measured).

## 6. Acceptance checklist (PHASE1_PLAN §7)
| Criterion | Status | Evidence / note |
|---|---|---|
| Six comparison renders + intensity ladder produced | ✅ produced | 33 stills in `captures/` (+ stats) |
| …reviewed by you | ⏳ **you** | |
| Final improves perceived realism vs raw **without being darker or blurrier** | ◐ not darker ✅ · not blurrier ✅ (see §4) · "improves realism" ⏳ **your judgement** — my view: a modest, subtle improvement | `STATS.md`, `SHARPNESS.md` |
| FX-off render already looks convincing (Q4 gate) | ◐ my view: yes at distance/fog, near-field limited by stand-ins · ⏳ **you** | `01_raw`, `03_fx_off` |
| Frame stats on Tier A **and** B recorded, no un-measured claims | ✅ | §5, `perf-results/perf_*.json` |
| Each lens effect individually toggleable | ✅ | e2e proves each toggle changes pixels |
| …and per-effect cost recorded | ❌ **not done** per effect; aggregate steps only | §5 |
| Typed `Settings` schema + player-facing graphics options | ✅ schema + tests; options live in the **Lab panel** (the shipped settings screen is Phase 7) | `Settings.ts`, `LabUI.ts` |
| Art-budget go/no-go | ⏳ **you** | §9 |
| Console clean · unit + smoke green · every asset in manifest | ✅ | §3 |

## 7. Spikes and the decisions they support
| Question | What I did | Decision |
|---|---|---|
| Custom lens pass vs `postprocessing` library | Built the custom single pass; **did not build a head-to-head** with the library | **Keep custom**: one pass, no dependency (the library's three peer range stops at < 0.188), measured cost ≈ 0.1–0.9 ms GPU on Tier A |
| `InstancedMesh` vs `BatchedMesh` | **Not spiked.** Used instancing (shrubs, procedural trees), merged geometry (houses), plain clones (licensed trees) | Defer to Phase 3; the clone approach is what pushed draw calls over budget |
| Exposure method | GPU meter + adaptation, no readback | **Adopted**; adapts ~1 s after a cut (e2e) |
| Overscan size | Bodycam 100 % (×1.16): +0.5 ms GPU (Tier A) / +1.0 ms (Tier B) over Documentary 100 % | Acceptable; overscan is derived from the distortion so Documentary pays ≈ nothing |
| Dynamic resolution | **Not prototyped** (static render-scale slider only) | Phase 8 |
| KTX2 normal-map (UASTC) quality | Sizes only (Asphalt 1k set 1.8 MB vs 7.8 MB of JPG); **no visual comparison vs PNG** | Revisit if banding is seen |

## 8. Not done / not tested / known weaknesses
* **Mouse look, pointer lock, WASD and the F key were not exercised by automation** (they need a real user gesture). The flashlight toggle was tested through its API only. **Please try the Lab by hand** (`npm run dev`, click the canvas).
* Houses and shrubs are **stand-ins**; the four Sketchfab models you would download (two houses, wagon, mailbox) are not in yet. Trees: the licensed "Small Trees" are small and leafy (3.8–7.2 m); mature and fully bare trees are still a gap (procedural bare trees remain as distant filler).
* No wind or animation, no rain, no audio. Lamp flicker is the only motion.
* iGPU High-preset tail hitches (§5) unexplained. dGPU numbers are AC + "Balanced".
* Bundled Playwright Chromium never installed (download stalled three times); everything ran on your installed Edge/Chrome. Firefox/Safari untested.
* The flashlight beam is deliberately soft; whether it is "enough" for the horror loop is a design question for Phase 2.
* The REC overlay's timecode counts from Lab start (a design placeholder), not real time.

## 9. Decisions I need from you
1. **Go / no-go on the look** (art budget): approve this direction, or tell me what to change. Specific choices: fog preset (light / **medium** / heavy) · Documentary intensity default (**60 %**) and whether Bodycam ships with mask / letterbox · streetlight warmth/strength · the "impossible place" list in `ART_DIRECTION.md` §8 (now / later / never).
2. **Approve or change `ART_DIRECTION.md` and `HOLLOW_CONCEPT.md`** (both still proposals).
3. **Sketchfab downloads** (links in `ASSET_SHORTLIST.md` §2b) — or say "keep stand-ins until Phase 3".
4. **Power:** if you want Tier A numbers under "Best performance", set that plan and re-run `node tools/perf/capture.mjs --gpu dgpu --prod`.
5. **iGPU default preset:** Medium (stable) vs High (hitches) — my recommendation is Medium until the tail is understood.
6. **Phase 2 (player movement and physical camera)** — say "go" when ready; it needs nothing else from you (Q5 is already answered).

## 10. How to look at it
```powershell
npm run dev                                            # the Lab: click the canvas; WASD, mouse, Shift, F; panel on the right
node tools/perf/labshot.mjs out.png --pose 1           # one deterministic still (--cam bodycam --intensity 100 --fog heavy --preset low --mode raw …)
node tools/perf/captures.mjs                           # regenerate the whole review set
node tools/perf/e2e.mjs                                # the 24 end-to-end checks
node tools/perf/capture.mjs --gpu dgpu --prod          # performance (use --gpu igpu for the Radeon)
```
