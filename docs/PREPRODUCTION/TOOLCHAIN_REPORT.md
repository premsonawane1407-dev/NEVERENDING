# TOOLCHAIN REPORT — Phase 0 close-out / Phase 1 preparation

> Date: 2026-12-18 · Machine: Windows 11, Node v26.5.1, npm 11.17.0 · Everything below was **run and observed**, not assumed.
> **Update 2026-12-19:** this report describes the toolchain at the end of Phase 0. It has since been exercised by the real Camera Lab — see `PHASE1_REPORT.md`. Known changes: the Playwright bundled Chromium still is not installed (three stalled downloads); `npm run smoke` now boots the Lab; `sharp` (a transitive dependency of the glTF CLI) is used by the spec-gloss → metal-rough conversion.
> Scope (as of Phase 0): toolchain only. **No game code, no assets were downloaded, nothing rendered beyond an empty WebGL2 context.** Frame-time numbers do not exist yet.

## 1. What is installed (all exact-pinned in `package.json`)
| Package | Version | Role | Notes |
|---|---|---|---|
| `three` | **0.187.0** | renderer (WebGL2) | Only 0.187.x release that exists; pinned exactly (DECISIONS §7) |
| `vite` | 8.4.4 | dev server / build | `base: './'` ⇒ static-host-ready |
| `typescript` | 7.1.2 | type check | Verified working with `@types/three` 0.187.0 (see §3) |
| `@types/three` | 0.187.0 | typings | |
| `vitest` | 5.1.2 | unit tests | |
| `playwright` | 1.66.1 | browser automation | **library only**; see §4 for the browser binary |
| `@gltf-transform/cli` · `core` · `extensions` · `functions` | 4.5.1 | GLB pipeline | `core/extensions/functions` pinned explicitly because our scripts import them |

**Deliberately not installed** (no measured need yet): `postprocessing` (pmndrs; custom lens pass is the plan), Rapier, Howler, `lil-gui`/`stats-gl` (Three ships both under `three/addons`), zod, idb-keyval. Each is added only when a phase needs it, with a recorded reason.

## 2. Tools outside npm
| Tool | Status | Details |
|---|---|---|
| **KTX-Software `toktx` v4.4.2** | **Installed, project-local** | `.tools/ktx/bin/toktx.exe` (also `ktx.exe`, `ktxinfo`, `ktx2check`…). Source: official Khronos GitHub release `v4.4.2` (`KTX-Software-4.4.2-Windows-x64.exe`, 6,417,024 B). **SHA-256 matched** the digest GitHub publishes for that asset (`1f323b0f…957fe`); **Authenticode signature valid**, signer *The Khronos Group Inc*. Installed silently with `/S /D=` into the project folder: **no admin rights, no system PATH change** (checked user + machine PATH). Remove by deleting `.tools/ktx`. Installer kept in `.tools/downloads/ktx-4.4.2/`. |
| Blender | **Not installed, not needed** | per Q8; would be explained before any install |
| Playwright bundled Chromium | **Not installed yet** | see §4 |

Project-local folders (`.tools/`, `perf-results/`) are in `.gitignore`. I deliberately put the tool downloads **inside the project** instead of `%LOCALAPPDATA%`, so you can see them and they disappear with the project.

## 3. Verification results
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | **Pass** — TS 7.1.2 + `@types/three` 0.187.0 + `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` |
| Unit tests | `npm test` | **4/4 pass** (seeded RNG: determinism, per-layer independence, negative segment indices, uniformity). Only real module so far: `src/core/Rng.ts` |
| Production build | `npm run build` | **Pass**. Renderer-only bundle 526 kB (130 kB gzip). *This is the size of Three + an empty scene, not of the game.* |
| WebGL2 smoke | `npm run smoke` | **Pass in system Edge 159.0.4402.55 and Chrome 159.0.8154.112**; console clean (0 warnings/errors after adding a favicon). Results: `perf-results/smoke.json` |
| Asset pipeline | `npm run assets:selftest` | **Pass.** Synthetic GLB (generated, no downloaded asset): texture 652 KB → **32 KB** as KTX2/ETC1S via `toktx`; meshopt applied; output declares `KHR_texture_basisu` + `EXT_meshopt_compression`. Proves the toolchain path, **not** visual quality. |

## 4. Playwright browser binary — open item
`npx playwright install chromium` **stalled three times** (connection open, 0 MB reported in the temp folder for 10–25 min each time). I stopped each attempt by PID (all were mine) and removed only the temp folders those attempts created. **The bundled Chromium is therefore not installed.** Possible causes: the download CDN being slow/blocked on this network; not diagnosed. Retry later, or via `PLAYWRIGHT_DOWNLOAD_HOST`. **This does not block Phase 1:** your installed **Edge and Chrome work through Playwright's `channel` option**, and they are the primary target browsers anyway. The bundled Chromium would only add a pinned, identical-everywhere browser for CI-style runs. Firefox is not installed (secondary target; install at Phase 8).

## 5. Findings that change how we measure
1. **Headless browsers default to the Radeon 780M (iGPU), not the RTX 4050**, even though the page requests `powerPreference: 'high-performance'`. With Chromium flag `--force_high_performance_gpu` (alongside `--use-angle=d3d11`) **both Edge and Chrome select the RTX 4050**. So the perf harness can target **both tiers automatically, with no Windows Graphics-settings change**:
   * Tier B (iGPU): default launch → `ANGLE (AMD, AMD Radeon(TM) Graphics (0x000015BF) Direct3D11…)`
   * Tier A (dGPU): `--force_high_performance_gpu` → `ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1) Direct3D11…)`
2. Both GPUs expose, in these browsers: `EXT_color_buffer_float`, `EXT_color_buffer_half_float`, `OES_texture_float_linear`, `KHR_parallel_shader_compile`, **`EXT_disjoint_timer_query_webgl2`** (GPU-time measurement is possible), S3TC and **BPTC (BC7)** compressed textures (so KTX2/UASTC will transcode to BC7), **no ASTC** on desktop; max texture 16384; anisotropy 16. ⇒ half-float HDR target, GPU auto-exposure and KTX2 are all feasible on the dev hardware.
3. These capabilities were observed on **this laptop only**. Other GPUs/browsers (Firefox, Safari, older drivers) are untested; the renderer must feature-detect.

## 6. Security audit note
`npm audit` reports **4 moderate** findings, all inside `@gltf-transform/cli`'s transitive `glob`/`minimatch` chain (a **dev-only** build tool that runs on our own files). **Production dependencies: 0 vulnerabilities.** The suggested "fix" downgrades the CLI by a major version (4.5.1 → 3.5.1), so I did **not** apply it. Re-check when the CLI updates.

## 7. Commands
| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server (http://localhost:5173) |
| `npm run build` / `npm run preview` | typecheck + production build / serve it |
| `npm run typecheck` · `npm test` | type check · unit tests |
| `npm run smoke` | open the built page in Edge/Chrome (iGPU and dGPU variants) and record GPU + capabilities |
| `npm run assets:selftest` | verify gltf-transform + toktx end to end with a generated model |

## 8. Not yet verified (so I make no claims)
Frame time, GPU time, draw calls, memory, 60 FPS on any tier · Firefox/Safari behaviour · bundled Chromium · KTX2 normal-map (UASTC) quality · any visual result.
