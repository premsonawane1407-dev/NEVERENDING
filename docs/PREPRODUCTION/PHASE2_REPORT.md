# PHASE 2 REPORT — player movement, physical camera, first-person hand and flashlight

*2026-12-19. Status: **built and scripted-tested; awaiting your review and go/no-go.** Phase 3 has not been started.*

Run it: `npm run dev` → open `http://localhost:5173/?play` (or the **▶ PLAY** button in the Lab panel) → click *Play*. WASD move · mouse look · Shift sprint (no stamina) · F flashlight · Esc pause (camera-comfort sliders are in the pause menu). `?play&twohands` shows the optional second hand.

## 1. What exists now
| Area | Delivered |
|---|---|
| Movement | Fixed 120 Hz simulation (`FixedLoop`), `PlayerController`: walk 1.55 m/s, sprint ×2.25 = 3.49 m/s, no stamina; custom 2-D collision (`CollisionWorld`) with sliding along walls, curb glide |
| Physical camera | `CameraMotion` springs: bob, sway/lean, roll on turns, breathing, landing/bump impacts; every layer scaled by the comfort settings; **Reduce motion** switch; sprint raises the effective lens intensity by up to +25 points (quantised, capped at 100, disabled by Reduce motion) |
| Hand + flashlight | Owner-supplied **rigged hand** and **flashlight** (see §4) as a first-person view-model drawn in a separate overlay pass; the torch lowers/shifts on sprint and lags on hard turns; **the light beam comes from the torch**, not the camera, and converges on the screen centre ~7 m ahead; soft lens halo; dust motes kept from Phase 1. **The fog shaft was rebuilt (see §7)** |
| Grip | **Solved, not hand-posed**: the hand is anchored behind the knuckle row, slid until the palm skin touches the barrel, then every finger joint curls until its skin touches; a relief pass backs a digit off if any of its skin is inside the barrel. It adapts if the torch model changes |
| Pause / comfort UI | Near-black pause overlay: Resume / Back to the lab, controls list, six comfort sliders + Reduce motion bound to the saved settings |
| One hand or two | **One right hand by default** (two of your three references show one hand); the mirrored supporting hand exists behind `?twohands` for you to compare |

## 2. What was tested, and how (all on this machine)
| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| Unit tests (`vitest`) | **73 / 73** |
| Play-mode e2e in real Edge (`tools/perf/play-e2e.mjs`) | **30 / 30** — includes speeds, collision, comfort limits, sprint lens modulation, pause menu, beam originates at the torch, a *real* keyboard `F` press toggles once, one-hand default, **grip contact** (main hand: 120 skin vertices touching the barrel — 63 finger, 39 palm, 18 thumb — **0** sinking in; support hand: 107 touching, **0** sinking in), cost and allocation checks, **a window that cannot capture the mouse produces no unhandled errors and shows a notice** (permanent and transient refusals) |
| Lab e2e (`tools/perf/e2e.mjs`) | **24 / 24** (no Phase 1 regression) |
| Licence gate | `assets:credits` passes with a warning; `assets:credits:release` **fails on purpose** (hand licence, §4) |
| First-person stills | 9 regenerated in `captures/phase2/` (with `PLAY_STATS.md`) |
| Performance, RTX 4050, AC power, 1080p, production build, 3 × 12 s per config | see below and `PHASE2_PERF.md` |

**Performance on the RTX 4050 (uncapped, headless; averages of the median run):**
| Config | frame avg | p99 | draw calls |
|---|---|---|---|
| Phase 1 Lab baseline, High (no hand/torch) | 3.49 ms | 13.4 ms* | 243 |
| Play, walking, High | 4.21 ms (238 fps) | 6.0 ms | 336 |
| Play, sprinting, High | 4.80 ms | 6.8 ms | 311 |
| Play, sprinting, Bodycam 100 %, High | 4.70 ms | 6.6 ms | 315 |
| Play, sprinting, Medium / Low | 4.29 / 3.78 ms | 6.1 / 5.3 ms | 279 / 225 |

\* The Lab baseline's tail (and 264–374 fps spread) is worse than play mode's; I did **not** investigate it. Do not read it as "play is smoother".

## 3. What was NOT tested or NOT done — read this part
1. **Radeon 780M (Tier B) play-loop performance is not measured.** The first attempt was cut off, and when I retried the laptop was **on battery** (status "discharging", 86 %), which makes GPU numbers meaningless. Re-run on AC: `npm run build` then `node tools/perf/play-perf.mjs --gpu igpu --prod --repeats 3 --secs 12 --warm 5` and `node tools/perf/play-perf-report.mjs`. The Phase 1 open item (iGPU High-preset p99 hitches) is still unexplained and may reappear here.
2. The dGPU numbers were taken on the build *before* two later source edits (the grip "relief" step, which runs once at load, and the optional second hand's grip). I expect no frame-time effect but **did not re-measure**.
3. **Real mouse feel and the pointer-lock Esc-to-pause path cannot be tested by me** (headless browsers don't give a real pointer-lock gesture). The scripted checks cover the logic, not how it *feels*. A 10-minute human comfort session has not happened — that is yours.
4. **Visual review is not done by you yet.** Known rough edges: the jacket sleeve is a plain dark cylinder stand-in; in off-axis inspection views the skin rim-light shows a bright cut-out edge (in the player's view it reads as a soft warm edge); torch label/emissive details not reviewed up close; the hand is lit dimly on purpose (low-key, like your references) and may read too dark in some fog presets.
5. Camera effects the owner research mentions — bloom/halation, peripheral softness, motion blur, compression artefacts, AO — are **not built** (see `RESEARCH_ENDLESS_STREET_AND_BODYCAM.md`).
6. No audio yet (footsteps, breathing, torch click): Phase 6, with a minimal bed pulled forward to the first playable.
7. `dist/` should be rebuilt before any public build.
8. **The flashlight-shaft rework (§7) came after the RTX 4050 measurement and was not re-measured.** It adds a 7-step loop per covered pixel, expected small but unmeasured; it needs the same AC-power run as item 1.

## 4. Assets and licences — one blocker for public release
| Asset | Author | Licence | Status |
|---|---|---|---|
| Flashlight | Tristian Giles | **CC BY 4.0** | Credit text recorded verbatim; appears in the generated credits |
| Rigged hand — Game model *(replaced and removed 2026-12-22, see DECISIONS §14.7)* | Lorenzo Drago | **Sketchfab "Free Standard" — not Creative Commons** | **Public release blocked pending your decision.** I read Sketchfab's licence text: it forbids making the model available "in a way that allows third parties to use, download, extract or access" it as a stand-alone file and requires terms on the host site against republication. A browser game sends the GLB to every player. Local/dev use is unaffected. |
| Poly Haven torch (CC0) | Abiyyu Panggalih | CC0 | Now unused by the view-model; still in the repo |

Both files were processed from your originals (never modified): flashlight 29.2 MB → 1.44 MB, hand 3 MB → 1.31 MB (KTX2 + meshopt). Details in `DECISIONS.md` §12.

## 5. Decisions I need from you
1. **The hand model:** (a) accept the licence risk and ship it with obfuscation + site terms, (b) replace it with a CC0/CC-BY hand, or (c) ask the author for permission.
2. **One hand (default) or two hands** — look at `?play` and `?play&twohands`.
3. Go / no-go for **Phase 3 (the street)**. Your new research raises separate choices (region, corridor vs 2-D network, interiors, extra camera effects) — they are listed at the end of `RESEARCH_ENDLESS_STREET_AND_BODYCAM.md`.

## 6. Files changed or added this phase
`src/player/{PlayerController,HandRig,ViewModel}.ts` · `src/camera/CameraMotion.ts` · `src/physics/Collision2D.ts` · `src/input/*` · `src/ui/PauseMenu.ts` · `src/lab/{PlayMode,LabApp,LabUI}.ts` · `src/fx/Flashlight.ts` · `tools/assets/{process-viewmodel,inspect-glb,credits}.mjs` · `tools/perf/{play-e2e,play-captures,play-perf,play-perf-report,gripshot,gripfit,playshot}.mjs` · `assets/manifest.json` · `docs/PREPRODUCTION/{DECISIONS,PHASE2_PERF,PHASE2_REPORT,RESEARCH_ENDLESS_STREET_AND_BODYCAM}.md` · `README.md`. Debug-only helpers kept under `tools/perf/dbg-*.mjs`.

## 7. Fixes made after the first report (2026-12-19)
* **Hard "dome" of light over the road (flashlight shaft).** The shaft shader measured each pixel's angle from the *camera's* axis, which only matched the beam while the light sat on the camera. With the torch in the hand, offset and angled, the cone's 26 m far rim showed as a glowing dome with a hard curved edge. The shaft is now evaluated in the cone's own space: each pixel integrates haze density along its view ray through the cone, the density is zero at the cone's edge, zero at its far end, and cut short where the beam meets a wall, tree, pole or the ground (new `CollisionWorld.raycast`). Checked in stills: standing, heavy fog on the road, and with a wall inches from the lens. Tuned by eye; no numeric image test exists for it.
* **"Uncaught (in promise) SecurityError: … not valid for pointer lock" (2 errors in your console).** When the window cannot capture the mouse (the Claude Browser pane is one), the retry after a refused lock request had no `.catch`. Now one shared helper (`requestPointerLockSafe`) retries only when the *raw-input option* was the problem, treats "document not valid for pointer lock" as permanent for the window, and play mode shows a notice in the pause menu ("This window does not allow mouse capture… open this page in Microsoft Edge or Google Chrome"). The Lab camera logs one warning instead of errors. Also fixed: in play mode a click used to send two lock requests (play mode and the Lab camera); the second was rejected as "in use". The Lab camera now stands aside while play mode is active. Verified in the same pane with real clicks: no errors, one warning (Lab) or the notice (play). **Mouse-look cannot be used inside that pane at all; use Edge or Chrome.**
