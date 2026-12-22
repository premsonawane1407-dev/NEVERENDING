# Atmospheric lighting, Tyndall scattering and volumetric light — design

Status: written 2026-12-21 before implementation; section 6 is updated with what was actually built and measured.
Supersedes the line "no ray-marched volumetrics" in TECHNICAL_FEASIBILITY.md / PREPRODUCTION_REPORT.md: the owner has now asked for
volumetric light explicitly, so the rule becomes **"localised, budgeted, quality-scaled ray-marching only"**.

## 1. Vocabulary (the owner's distinction, kept in the code)

| Term | In the code | What decides how it looks |
|---|---|---|
| **Participating medium** (volumetric fog, mist, haze, airborne dust) | `atmosphereField`: extinction multiplier `m(p)` (zone volumes, noise patches) × the global fog density; plus a small separate dust density | zone, height, noise, distance |
| **Volumetric lighting** | the ray-march pass: for every pixel integrate `transmittance × σ(p) × Σ lights(p)` between the camera and the scene depth | which lights, shadow maps, scene depth |
| **Tyndall-like scattering** | the *phase function*: forward-biased Henyey–Greenstein + a back/side floor, plus a wavelength tint (side/back scatter slightly blue, forward scatter warm) | angle between the light's travel direction and the line of sight |

So a beam is only seen where (medium is present) AND (a light reaches that point, not blocked) AND (the viewing angle favours it). Clear streets
have a thin medium → almost nothing is drawn, by construction rather than by a switch.

## 2. What the current renderer is, and what it allows

* Forward renderer, one HDR (half-float) scene target, MSAA 4×, then **one** lens pass (distortion, CA, grain, tone map, grade) fed by a 6-level blur pyramid
  and a GPU auto-exposure. Fog is per-fragment in every patched material (`labFog`: exp² + height falloff + aerial desaturation, matched to the sky).
* Real lights: one shadowed directional "key", one shadowed spot (flashlight, only on *High* shadows), two un-shadowed point lights crossfaded between the
  nearest lamps. Streetlight/porch light "glow" is faked with additive halo sprites, light-pool cards and emissive cards.
* The flashlight shaft is an analytic additive cone; the dust is 450 `Points` inside the cone. Neither knows about shadows or other lights.
* The scene target has **no depth texture** (a multisampled depth renderbuffer cannot be sampled).

## 3. Techniques considered

| Technique | Fit | Cost (1080p, estimated before measuring) | Verdict |
|---|---|---|---|
| Fullscreen ray-march of every light at native resolution | Correct, shadow aware | 8–15 ms on the Radeon 780M | **Rejected** (the iGPU is a supported target) |
| Screen-space radial "god rays" (post blur toward the light) | Needs the light on screen; fails with the sun behind the camera, wrong for local lights | ~0.5 ms | **Rejected** for shafts (no occlusion by real shadow maps; fake) |
| Per-light additive cone meshes (what the flashlight has) | Cheap; no phase function, no shadows, "solid cone" look | ~0.1 ms/light | **Kept only as the *Off* fallback** |
| Analytic point-light in-scatter in the material fog | Free-ish, but no shadows and no beams | ~+5 % fragment cost | Rejected (cannot show a flashlight beam through a fence) |
| **Localised ray-march at ¼–½ resolution, depth-clipped, shadow-map aware, nearest-N lights, quality scaled** | Gives phase function, density variation, occlusion by trees/fences/houses (flashlight + key shadow maps) | estimated 0.6–1.6 ms dGPU before measuring; **measured on the RTX 4050: +0.7 / +1.7 / +2.7 ms (Low / Medium / High)**, see §6 (the first version, 26 steps at ½ resolution, cost +8 ms and was rejected after measuring) | **Chosen** |
| Froxel / 3-D texture volumetric fog | Best quality, reusable for many lights | extra compute-like passes, 160×90×64 fills per frame | Rejected: too heavy for the budget, and our light count is tiny |
| GPU dust particles lit per-vertex by all lights, shadow-tested | Dust visible only when lit | 300–600 points: negligible | **Chosen** (replaces the 450 cone-only motes) |

Known approximations (kept honest in the final report):
* Only the **flashlight** and the **key light** shafts are shadow-mapped. Streetlight and porch-light volumes are clipped by scene depth only.
* The key light's shadow map covers ±46 m around the player, so sun shafts exist inside that box and fade at its edge.
* Low-resolution marching + a depth-aware upsample: thin foreground silhouettes can show a faint halo on *Low*.

## 4. Architecture (new module `src/atmosphere/`)

```
types.ts          AtmoLight (per light source config), AtmoVolume, ZoneParams, QUALITY table
Zones.ts          ZoneField: regions (circle/box, feathered) -> blended ZoneParams at a point + the fog volumes nearest to the camera. Pure TS, unit tested
LightSlots.ts     picks the N most important registered lights each frame with fade in/out (no popping). Pure TS, unit tested
glsl.ts           shared GLSL: density field, light evaluation, phase function (materials, ray-march and dust use the *same* functions)
uniforms.ts       the shared uniform objects (like labUniforms)
AtmosphereSystem  light registry (add/remove/removeByTag for streamed chunks), zones, presets, quality, per-frame uniform packing
Volumetrics.ts    the half-res ray-march pass + render target management
Dust.ts           GPU dust motes lit by the same light list
Presets.ts        environment presets (overcast dusk = default, late afternoon, night) incl. key light, sky, fog colour, shaft strength
```

Integration points (small, additive): `Renderer.ts` (depth texture on the scene target, ray-march between world and overlay, lens pass adds the result),
`LensPass.ts` (adds the upsampled scattering before exposure so exposure, grade, grain and dirt treat it as scene light), `materials.ts` (fog density
multiplied by the shared field), `Flashlight.ts` (beam becomes a light source; the cone mesh is the fallback), `Lab.ts` (registers lamps, porch lights, zones).

Streaming: lights and fog volumes carry a `tag`; a chunk loader adds its lights on build and calls `removeByTag(chunkKey)` on dispose. The zone field is a
pure function of world position + registered regions, so it works for any chunk the generator produces.

## 5. Visual restraint — how the BODYCAM look is protected

The owner's condition: the upgrade must **elevate** the BODYCAM-inspired realism, never disturb it. It is enforced mechanically, not only by taste:

1. **The scattering is composited as scene light, before exposure, grade, grain, dirt and distortion** — so it inherits the Bodycam contrast curve, crushed blacks and lens artefacts. It is *not* blurred by the periphery softness and it adds **no bloom** of its own (the bloom pyramid is built from the scene only).
2. **Toe + ceiling in the composite** (`LensPass`, `uVolToe`, `uVolCeil`): a faint, wide veil is exactly what the approved fog already is, so it is suppressed (smooth toe); whatever passes can never add more than ~a quarter of display-referred white (smooth ceiling), so no beam becomes a white solid.
3. **Phase functions chosen for direction, not for fill**: street luminaires use a strongly forward phase (g 0.72, no isotropic fill) — a dome of light you see *toward* the lamp, nothing when you look away. Torch g 0.5. The default (g 0.28 + fill) flooded the whole frame near a lamp and was rejected from the stills.
4. **Local by construction**: luminaires reach 26 m (36 m apart), porch lights 12 m, torch 28 m, each with a smooth window; each ray is only marched inside the hull of the active lights' spheres.
5. **Overcast dusk has no shafts** (`shaft: 0`): there is no direct sun to make them. Shafts exist in the `day` preset and for zones that ask for them.
6. **The medium is thin by default**; zones/volumes raise it locally; dense atmosphere is an *event* (`AtmosphereSystem.pushEvent`), reserved for scripted moments.
7. Lamp scatter follows the lamp's own state (dead = none, flicker = flicker); halo sprites are reduced while the air carries the glow.
8. **Quality *Off* reproduces the approved look**: legacy cone + motes, uniform fog, no zones/patches/depth path.
9. **Guard** (`tools/perf/atmo-guard.mjs`): for 8 fixed poses × {Documentary, Bodycam 100 % + lens mask} it renders *Off* and *High* and compares the same picture statistics used for the reference images (mean luma, p5, p95, crushed %, clipped %, saturation). Budgets: |Δmean| ≤ 0.035, Δclipped ≤ 0.35 %, |Δcrushed| ≤ 3.5 pt, |Δsat| ≤ 0.04, |Δp95| ≤ 0.08 (×1.3 for the two poses standing within ~6 m of a lamp with the torch on). **Result: pass.**

## 6. Status (2026-12-21)

**Built and verified** (everything uncommitted in the working tree): the `src/atmosphere/` module, the lens-pass composite, the density field in every world material, GPU dust, the flashlight as a light source, lamps + porch lights registered, four street zones + four mist pockets, three environment presets (`?env=dusk|day|night`), quality tiers (`?vol=off|low|medium|high`, Settings `graphics.atmosphere`, Lab dropdown, presets Low/Medium/High map to them).

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `vitest run` | 14 files, 135 tests pass (9 are the atmosphere suite: zones, slots, snap mode, events, quality budgets) |
| Lab e2e | 24/24 (after making stills deterministic: light fades settle at once when the clock is frozen) |
| Play e2e | 37/37 |
| `npm run build` | OK |
| Stability stress (`atmo-switch.mjs`) | 99 quality × environment switches + resizes, no exception, console clean |
| BODYCAM guard | pass in both camera presets (see §5.9) |

**Measured cost** — RTX 4050 laptop, 1920×1080, headless Edge, dev server, **AC power confirmed at start and end**, real play loop sprinting with scripted look sweep, High graphics preset, Bodycam 100 %, 3 × 10 s medians (`tools/perf/atmo-perf.mjs`):

| Atmosphere | fps | GPU ms | extra GPU vs Off |
|---|---|---|---|
| Off (approved legacy look) | 126 | 6.59 | — |
| Low | 127 | 7.63 | +1.0 |
| Medium | 120 | 8.31 | +1.7 |
| High | 108 | 9.28 | +2.7 |
| High with the pass skipped (depth path + density field only) | 129 | 7.59 | +1.0 |

So at High about 1 ms is the fixed cost (scene depth texture + density field in the fog of every material) and 1.7 ms is the ray-march. Frame-time tails at High were noisier than Off in some runs (p99 up to 25 ms in the AC run, 15 ms in a separate 900-frame capture with 3 frames > 18 ms) — not explained, see open items. The first implementation (26 steps, ½ resolution, two noise octaves, sun term always on, dust noise) cost +8 ms (68 fps) and was cut by per-ray light hulls, 16 steps at 0.4 scale, one noise octave, shared dust noise, hoisted sun branch and a live-light loop bound.
**Not yet measured:** the Radeon 780M (iGPU). The laptop went onto battery during the later re-run, which invalidated it (file quarantined as `perf-results/atmoperf_dgpu_INVALID_battery_midrun.json`); the iGPU and a clean second dGPU pass need AC power.

**Known approximations / limits**
* Only the flashlight (and the key light in `day`) shafts are shadow-mapped; streetlight and porch-light volumes are clipped by scene depth only, so a lamp's glow is cut by poles/houses in front of the camera but not by occluders between the lamp and a point in the air.
* The key light's shadow map covers ±46 m; shafts exist inside that box. Sun shadow texels snap in world XZ, so a low sun may shimmer slightly.
* The half-resolution march uses a depth-aware upsample; thin silhouettes can show a faint halo on Low.
* No interiors exist yet: lit-window spill, window shafts and indoor dust are supported by the API (zones + lights) but **not exercised in the game**.
* Streaming: lights and zones are tag-based (`removeByTag`), unit tested; it has **not** been hooked into the city/chunk generator (that work is in another session).
* The `night` preset is a demonstration: at night auto-exposure rises and the *legacy* halo/bloom/torch-hit glare on very close objects is strong with the system **off** as well — a separate look-dev topic.
* The torch beam in the air is deliberately faint against the bright dusk fog (a real torch is); it reads against dark backdrops, in mist pockets and at night.
* Judged by eye + the statistics above; there is no objective "realism score".

**Tools** (all in `tools/perf/`; set `PERF_NO_HMR=1` if another session is editing `src/`): `atmoshots.mjs` (stills, `--bodycam` = 100 % + mask), `atmo-guard.mjs` (BODYCAM look guard, exit 1 on a budget breach), `atmo-perf.mjs` (cost per quality, AC power only), `atmo-switch.mjs` (stability stress), `atmo-probe.mjs` / `atmo-sweep.mjs` (component isolation and parameter sweeps), `atmo-frames.mjs` (frame-time series).

**Open items:** iGPU measurement; investigate the High frame-time tail; consider a lower-cost "Low" density-field path; calibrate lamp halo sprite opacity (`Lab.haloWithAir`) against the BODYCAM reference lamps; connect to the streamed city.
