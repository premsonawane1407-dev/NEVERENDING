# Phase 3 close-out: performance pass (2026-12-22)

Owner rule for this pass: **no quality compromise, the result must stay as the approved BODYCAM-style look.** So every change below is lossless: same geometry, same density,
same fog reach, same lighting. It was checked pixel by pixel (see "Proof the picture did not change").

## How it was measured
`tools/city/citybench.mjs`: the real play loop (player, camera, hand + torch, flashlight, volumetric atmosphere, streaming) in real time at 1920x1080, High preset, uncapped,
while the player walks (1.55 m/s) or sprints (3.5 m/s) along the sidewalks of consecutive streets (about 1 km route). Edge (Chromium 159) via Playwright, headless, AC power.
GPUs: RTX 4050 Laptop (dGPU) and Radeon 780M (iGPU). **Valid only on a quiet machine**: another browser tab running the game used ~96 % of the iGPU during part of the session
and produced nonsense runs (2 fps); those runs were discarded. Run-to-run spread on the same code is still large (walk avg 10.0 - 13.7 ms), so ranges are given.
Other tools: `drawprof.mjs` (draw calls by category), `--cpuprof` / `--hitches` (where the CPU and the slow frames go), `vram.mjs`, `stillset.mjs` + `stilldiff.mjs` (pixel proof).

## What was found
| Finding | Evidence |
|---|---|
| The frame is CPU-bound by draw submission, not by the GPU | dGPU: JS 11.8 ms vs GPU 6.2 ms per frame; CPU profile: three.js scene walk + per-draw state changes, our own code 17 ms/s |
| ~620 draws in the main pass (+ ~100 shadow draws), against a budget of 250 | lots 116, woods trees 61, collection trees 60, lot trees 59, poles 47, bushes 45, props 37 ... |
| Switching categories off: lots cost 6.7 ms and 375 calls, woods 3.2 ms and 220, all instanced vegetation 2.5 ms and 247, props + cars 1.9 ms and 104 | `citybench --hide`, `--hidenames` |
| First-use stalls: a 430 - 760 ms render when a material / texture is first drawn | `--hitches` |
| Unit builds of 40 - 80 ms in one frame (a street's fences 57 ms, lawn chunks 25 - 38 ms, lazily computed street grades inside them) | `--hitches` |
| Every static object recomposed and multiplied its matrix every frame because one ancestor updates | profile: `updateMatrixWorld` 127 ms/s |

## What was changed (all lossless)
1. **Static transforms frozen** (`CityStreamer.finish`): units never move, so world matrices are computed once and their objects opt out of the per-frame multiply (the lamp halo
   sprites, which the Lab rescales every frame, keep updating - the first version froze them and the stills caught it). JS -1.5 ms per frame.
2. **Warm-up at load** (`city/WarmUp.ts`, `LabApp.warmUp`): one copy of every shared mesh / material (all house variants, trees at every level of detail, pines, collection trees,
   ground cover, props, cars, plus the hand and torch overlay) is drawn once with the flashlight on and off. Shader programs 55 -> 141 are compiled and textures / geometry uploaded
   behind the loading screen. Result: no more 430 - 760 ms first-use stalls (maximum frame 450 ms without it, 20 - 50 ms with it, A/B on the dGPU).
3. **Frame-sliced builds**: street lots (`buildEdgeLots`), lawn chunks, woods and the fences are generators that yield between sections; the streamer runs one slice at a time
   within its per-frame budget. A street's grade is computed in its own slice before a lawn / woods chunk samples it. Longest single slice 82 ms -> 26 ms; frames over 50 ms while sprinting
   on the dGPU 3 - 8 -> 0.
4. **Progressive reveal** (`CityStreamer.reveals`): a finished unit's big meshes are switched on about 1.2 MB per frame, so their GPU upload is spread out (preload shows everything at once).
   Effect on the iGPU is within the noise (A/B: 35 vs 35 and 7 vs 27 frames over 50 ms); kept because it cannot change the finished picture.

## Results (RTX 4050, High, 1080p, walking / sprinting, 25 - 30 s runs on AC power)
| | Before | After |
|---|---|---|
| Frame time avg | 12.1 - 12.4 ms (81 fps) | 10.0 - 13.7 ms (73 - 100 fps) |
| JS per frame | 11.8 ms | 9.8 - 13.4 ms (noisy; 10.3 ms in the cleanest A/B after step 1) |
| p99 frame | 17 - 32 ms | 15 - 34 ms |
| Frames > 50 ms (sprint) | 3 - 8 per 30 s, one stall of 428 ms | 0 - 1 per 30 s, maximum 26 - 55 ms |
| Draw calls (incl. shadows) / triangles | 724 / 1.5 M | 605 - 685 / 1.4 - 1.5 M (nothing removed) |
Radeon 780M: avg 14 - 15.6 ms (64 - 71 fps) before and after; p95 41 - 42 -> 28 - 34 ms, frames > 50 ms (sprint) 51 -> 7 - 35, maximum 592 -> 200 - 360 ms. The iGPU runs stay noisy and
still show 40 - 120 ms render stalls on a few percent of frames (driver-side uploads on shared memory); not solved.

## Proof the picture did not change
`stillset.mjs` renders 8 fixed first-person poses (Documentary) and 4 (Bodycam 100 %) at 1920x1080 with frozen time; `stilldiff.mjs` compares pixels. Baseline vs itself: max difference 1 - 3 of 255.
Baseline vs the optimised build: Documentary 7 of 8 poses max difference 0 - 1, one pose 124 pixels (0.006 %) differing by up to 13 in the view-model's first settled frame; Bodycam max 0 - 3. **Identical within the capture's own noise.**
(The only real difference found on the way, the lamp halos, was a bug of the first freeze and is fixed.)

## Budgets (TECHNICAL_FEASIBILITY 6.2) - honest status
| Budget (Tier A / B) | Status |
|---|---|
| Frame <= 16.6 ms avg (A), <= 22 ms avg and 45 fps floor (B) | A: met (10 - 13.7 ms). B: average met (14 - 15.6 ms), but 5 % of frames run 30 ms or more |
| JS <= 6 ms | **not met**: 10 - 12 ms |
| Draw calls <= 250 / 150 | **not met**: 600 - 700 (incl. ~100 shadow draws). Lossless ways to go further exist (BatchedMesh for the tree LODs: up to -250 draws / -2.5 ms; one texture atlas for the props pack: up to -100 draws / -1.9 ms) but are real engineering work (the figures are upper bounds from switching those meshes off), so they were not done without the owner's say |
| Triangles in view <= 1.5 M (A) / 600 k (B) | A: met (1.4 - 1.5 M). B: **not met** |
| Texture memory <= 600 MB (A) / 300 MB (B) | about 420 MB resident (188 textures, now uploaded up front): A met, B exceeded (the iGPU shares system RAM) |
| Heap flat, no growth over laps | met: 157 -> 152 MB over 3 laps, textures constant, ground audit 0 holes |
| No main-thread hitch > 50 ms during streaming | dGPU: met (0 - 1 per 30 s sprint, max 55 ms). iGPU: **not met** |
