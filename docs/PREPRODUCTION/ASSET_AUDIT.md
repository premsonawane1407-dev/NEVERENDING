# ASSET AUDIT — THE NEVERENDING

> **Nothing was downloaded.** Candidate data below was read from the public metadata APIs/pages of each source on **2026-12-18** (Poly Haven API, ambientCG API, Sketchfab search API, Quaternius/Kenney/OpenGameArt/Freesound pages, npm registry). I have **not seen these models rendered** — judgments from names, categories, poly counts and sizes are provisional until a visual shortlist is reviewed in Phase 3.
> Licence status is "as listed at search time". **Each asset's licence must be re-checked on its own page at download time** and recorded in `ASSET_MANIFEST.md`.

## 1. Assets already in the project

**None.** The folder holds 29 reference JPGs and 5 text files (see `PROJECT_FILE_INVENTORY.md`). No model, texture, HDRI, audio file or font exists, so nothing below duplicates an existing asset.

## 2. Key conclusions

1. **Surface materials, HDRIs and decals: well covered by CC0** (ambientCG + Poly Haven). This is the easy 60 % of the realism budget.
2. **Hero props are covered only partly by CC0 — and Poly Haven's models are heavy.** Poly Haven models are photo-scan-grade: e.g. `fire_hydrant` is 86,316 polys, `modular_chainlink_fence` 89,232 polys per module, `modular_electricity_poles` 200,610 polys, its trees run from 312 k to 17 M polys. They must be **decimated and texture-reduced** before browser use (doable without Blender — see §6).
3. **There is no CC0 source for realistic suburban houses, wrecked sedans, utility poles or road signs.** Poly Haven has no house or vehicle category (only `covered_car`); a Sketchfab search restricted to CC0 returned **zero** results for house, car, utility pole, road sign, mailbox, bicycle and dumpster. The only practical source is **Sketchfab CC-BY** (attribution required, login-gated manual download), or Quaternius/Kenney CC0 kits that are **stylised low-poly** (conflicts with "avoid generic low-poly").
4. **Vegetation is the hardest gap**: Poly Haven's trees/grass are far too heavy (`tree_small_02` = 4.65 M polys / 96 MB at 1k; `grass_medium_01` = 1.6 M polys). Plan on **card/billboard-based vegetation** built from textures, plus a few hand-picked low-poly CC-BY trees.
5. **Audio can only be partly sourced automatically.** Freesound requires an account/API token; OpenGameArt licences are per asset. Several beds (wind, hum, heartbeat, breathing) can be **synthesised in Web Audio** at zero asset cost.
6. **Recommended asset-pipeline tool: `@gltf-transform/cli` (Node, MIT, v4.5.1)** — simplify (meshoptimizer), resize/convert textures, dedup, prune, meshopt compression, KTX2 conversion. It replaces Blender for the needs of this project. KTX2 conversion additionally needs the `toktx` binary (KTX-Software) — **a missing tool that needs your OK** (Q8).

## 3. Source-by-source summary

| Source | Content | Licence (verified how) | Access | Fit for this project |
|---|---|---|---|---|
| **Poly Haven** | 522 models, 877 textures, 1,004 HDRIs | **CC0** (site licence page; "can't claim authorship"; crediting is requested, not required). The live **API** has separate terms (their pages conflict: "non-commercial free, commercial needs a licence" vs "free for any purpose with a small credit") — we don't use the API at runtime, only manual/scripted downloads of CC0 files | Direct download, no login | **High** for materials/HDRIs; **medium** for props (heavy); **low** for vegetation |
| **ambientCG** | PBR materials, decals, HDRIs, atlases | **CC0** (site-wide; verify per asset) | Direct download + public API | **High** — roads, concrete, clapboard, ground, roofs, decals (manholes, road markings, leak stains, graffiti) |
| **Sketchfab** | Community models | **Per model** (CC0 is rare; CC-BY common). "Downloadable" flag required | **Login required**; API search public; download needs a token → *user-assisted* | **Medium-high** for houses, cars, poles, fences, signs; attribution obligation |
| **Quaternius** | Stylised low-poly kits | Free for personal/educational/commercial use; listed **CC0** (itch.io/OpenGameArt) | Direct download | **Low** for environment look; **High** for the Hollow's rig/animations (Universal Base Characters ≈13 k tris avg, Universal Animation Library 1 & 2: 120+/130+ clips, glTF/FBX/OBJ) |
| **Kenney** | Stylised low-poly kits, audio | **CC0**, attribution not required (support page) — e.g. City Kit (Suburban) 40 assets, Car Kit 45 assets, Nature Kit 330, Survival Kit 80, Impact Sounds 130 | Direct download | **Grey-boxing only**; Impact Sounds possibly usable |
| **Freesound** | User-uploaded sounds | Per file: CC0 / CC-BY / CC-BY-NC (**avoid NC**) | Login required for download; API token for search | Medium — footsteps, ambience, metal, creature layers |
| **OpenGameArt** | Mixed art/audio | Per asset (CC0, CC-BY, CC-BY-SA, GPL, OGA-BY…) | No login for most downloads | Low-medium — prefer CC0/CC-BY only |
| **Mixamo** | Rigged characters/animation | Free via Adobe account; use in games allowed, **redistributing raw files is not** (community-quoted FAQ; I could not read the official FAQ text) | Adobe login | **Not recommended** — a web game ships extractable files; Quaternius CC0 covers the need |

## 4. Candidate assets by category

Legend — **Fit**: ✔ good · ⚠ usable with processing/caveat · ✖ not suitable. "Polys" = value reported by the source API. Sizes are the source's own download size at the stated resolution (glTF + bin + textures for Poly Haven; the all-maps ZIP for ambientCG) — **before** KTX2/meshopt processing, so final in-game sizes will be smaller.

### 4.1 Road, sidewalk and ground materials (target: 6–10 sets, per D §12)

| Asset | Source | Licence | Format | 1K size | Role | Fit |
|---|---|---|---|---|---|---|
| Asphalt033, Asphalt031, Road007, Road008A, Road012A/B, Road013A | ambientCG | CC0 | PBR JPG/PNG (colour, normal, roughness, AO, displacement) | 6–9 MB zip | Main road base + variation; blend 2–3 with a macro-noise mask to avoid tiling | ✔ (visual check pending) |
| asphalt_01 … asphalt_07, asphalt_floor, asphalt_pit_lane | Poly Haven | CC0 | PBR | not queried | Alternative/extra road sets | ✔ |
| Concrete034 | ambientCG | CC0 | PBR | **3.5 MB** | Sidewalk / curb (smallest concrete) | ✔ |
| Concrete030/031/046/048/049 | ambientCG | CC0 | PBR | 5.7–9.9 MB | Sidewalk variation, driveways | ✔ |
| PavingStones138 (moss, appears under the "moss" query), PavingStones150/153 | ambientCG | CC0 | PBR | 4.7–5.1 MB | Matches `environment imperfections 5` (cracked paving with moss) — *to be verified visually* | ✔ |
| brick_moss_001 | Poly Haven | CC0 | PBR | not queried | Mossy brick/curb | ⚠ verify |
| Ground106/108/111, ScatteredLeaves008/009, Gravel041–043, Ground037, Moss002 | ambientCG | CC0 | PBR | 9–10 MB | Verge/dirt/leaf litter/moss layers | ✔ |
| Grass001/004/005/006/007/008 | ambientCG | CC0 | PBR | 9.6–10.5 MB | Lawn ground base under instanced blades | ✔ |

### 4.2 Building surfaces

| Asset | Source | Licence | 1K size | Role | Fit |
|---|---|---|---|---|---|
| WoodSiding001/005/006/007/008/009/011/013 | ambientCG | CC0 | 4.1–6.9 MB | **US clapboard house siding** (matches W2/W4) | ✔ |
| PaintedPlaster017 (4.5 MB), Plaster001–004/007 | ambientCG | CC0 | 4.5–7.9 MB | Painted/peeling walls, interiors | ✔ |
| Bricks089/097/100 (≈5 MB), Bricks051/060/061 | ambientCG | CC0 | 4.6–7.5 MB | Chimneys, stone-base walls | ✔ |
| RoofingTiles011–015 | ambientCG | CC0 | 4.0–6.3 MB | Shingle/tile roofs | ⚠ check look |
| CorrugatedSteel005/006A/007A/009 | ambientCG | CC0 | 3.7–5.6 MB | Sheds, garages, village-style roofs (W1/W3) | ✔ |
| Rust009, Metal063/064 | ambientCG | CC0 | 5.4–7.4 MB | Cars, poles, fences, hardware | ✔ |
| Wallpaper001A–C / 002A–C, Carpet001/012/015/016 | ambientCG | CC0 | 6–10 MB | **Backrooms only (Phase 9)** — do not download now | postponed |

### 4.3 Decals (target 10–15)

| Asset | Source | Licence | 1K size | Role | Fit |
|---|---|---|---|---|---|
| RoadLines006–010 (1.6–2.0 MB), RoadLines019/020/022 (4–7 MB) | ambientCG | CC0 | 1.6–6.9 MB | Lane/centre-line markings, worn | ✔ |
| ManholeCover007–011, Grate002 | ambientCG | CC0 | 4.2–7.7 MB | Manholes/grates (see env 4) | ✔ |
| GraffitiSet001 | ambientCG | CC0 | 3.2 MB | Walls, fences (sparingly in a suburb) | ⚠ |
| Leaking006, 013A, 017B, 019C (static versions) | ambientCG | CC0 | 1.4–2.2 MB | Water-stain streaks on walls | ✔ (**avoid the `-ANIMATED` variants: 120–670 MB at 1K**) |
| **Crack decals** | — | — | — | Cracks overlay | **GAP** — my ambientCG decal queries returned no crack decals. Options: use the cracked base materials; generate crack/patch masks procedurally at build time; Poly Haven cracked textures (to be searched in Phase 3) |
| **Puddle masks, oil stains, dirt vignettes, leaf piles** | — | — | — | Wet patches | **GAP** — generate procedurally (noise + threshold) in the material shader |

### 4.4 Lighting (HDRI for image-based light; sky = fog-matched gradient)

| Asset | Source | Licence | 1k | Mood | Fit |
|---|---|---|---|---|---|
| `autumn_road` (overcast, low contrast, road/asphalt) | Poly Haven | CC0 | 1.6 MB | Closest to W2 | ✔ |
| `alte_veste_station` (overcast, sidewalk, suburb) | Poly Haven | CC0 | 1.6 MB | Suburban overcast | ✔ |
| `beach_parking` (overcast, **fog**, road/parking) | Poly Haven | CC0 | 1.3 MB | Foggy road | ✔ |
| `abandoned_waterworks` (overcast, overgrown, concrete) | Poly Haven | CC0 | 1.6 MB | Overgrown | ⚠ |
| `autumn_crossing`, `belfast_open_field` (overcast) | Poly Haven | CC0 | 1.6–1.8 MB | Neutral overcast | ✔ |
| `cobblestone_street_night`, `courtyard_night` | Poly Haven | CC0 | 1.6–1.7 MB | Night street (post-FPV) | postponed |

*Use 1k HDRIs only for IBL (1.3–1.8 MB each); 2k (5–7 MB) is not needed because fog hides the sky.*

### 4.5 Street hardware and props

| Need | Candidate | Source | Licence | Polys | Size (1k / 2k) | Fit / note |
|---|---|---|---|---|---|---|
| Streetlight | `street_lamp_01` (3.87 m tall) | Poly Haven | CC0 | 30,610 | 2.1 / 5.6 MB | ⚠ decimate to ≈4–6 k; **likely not a US cobra-head** — check silhouette against W2/W4 |
| Streetlight | `street_lamp_02` (1.7 m) | Poly Haven | CC0 | 20,338 | 1.8 / 4.9 MB | ⚠ short — probably a pedestrian lamp |
| Streetlight | "Street Lamp" (bez_glaza), "Street light Lamp spotlight – 10MB" (Mehdi Shahsavan) | Sketchfab | **CC-BY** | 7,810 / 14,120 | — | ⚠ verify visually |
| Utility pole + wires | "Telephone Poles" (Caboose3d), "Utility Pole – 2048px²" (Mark Peters) | Sketchfab | **CC-BY** | 5,316 / 17,114 | — | ✔ likely; wires should still be **procedural** |
| Utility poles | `modular_electricity_poles` | Poly Haven | CC0 | **200,610** | 11.8 / 24.7 MB | ✖ as-is; ⚠ if extracting one pole + decimating |
| Abandoned car (generic) | `covered_car` (tarp-covered, 1.79×4.38×1.41 m) | Poly Haven | CC0 | 12,592 | 2.2 / 7.7 MB | ✔ **best CC0 option** — the tarp hides brand/shape and fits "abandoned" |
| Abandoned cars | "Abandoned Generic Sedan 1 – Game Ready", "Crashed Abandoned Car – Game Ready" (Rashad Ibrahimli) | Sketchfab | **CC-BY** | 9,597 / 8,334 | — | ✔ prefer *generic* over brand-named (e.g. "BMW E30", "Hudson Hornet") |
| Houses | "Abandoned House" (Sengchor), "Suburban shabby house low poly" (Simlion), "Abandoned | Building | Shop | Old | House" (YadroGames), "Old | House | Wooden | Enterable | Rusty" (YadroGames) | Sketchfab | **CC-BY** | 9,991–24,246 | — | ⚠ **the key risk**: look/style unverified; houses define the "coherent location" |
| Facades | `modular_urban_apartments_facade` (51×17 m) | Poly Haven | CC0 | 118,215 | 15.7 / 39.5 MB | ✖ urban apartment, too heavy |
| Fences | "Old | Street | Fences | Pack" (1,156 faces), "Fences | Concretes | Metal | Desert | Old | Pack" (2,476) (YadroGames) | Sketchfab | CC-BY | 1.1–3.2 k | — | ✔ efficient; verify look |
| Chain-link fence | `modular_chainlink_fence` | Poly Haven | CC0 | 89,232 | 7.0 / 15.5 MB | ⚠ decimate heavily or build with alpha-tested plane |
| Mailbox | "Home US Mailbox" (Glowbox 3D), "Mailbox" (Raphael Escamilla) | Sketchfab | CC-BY | 2,074 / 2,832 | — | ✔ |
| Road signs | "Road Signs" (FrodoUndead), "Road Traffic Sign" (Solarliu) | Sketchfab | CC-BY | 14,252 / 7,210 | — | ⚠ check sign style (US vs EU) |
| Hydrant | `fire_hydrant` | Poly Haven | CC0 | 86,316 | 5.3 / 14.0 MB | ⚠ decimate to ≈2 k (W2 shows a yellow hydrant) |
| Barrier / bin / barrel / crate | `concrete_road_barrier_02` (42,578), `metal_trash_can` (13,960), `barrel_03` (**1,473 / 0.5 MB 1k**), `wooden_crate_01` (6,576), `trashbag` (4,482), `cardboard_box_01` (16,952) | Poly Haven | CC0 | — | 0.5–4.8 MB (1k) | ✔ with decimation (barrel_03, crate, bag already light) |
| Bench | `painted_wooden_bench` (630) ; Sketchfab "Street Bench – Free Low Poly" (Kado, **CC0**, 1,692) | PH / Sketchfab | CC0 | — | 1.9 MB (1k) | ✔ |
| Bicycle | "Classic Bicycle | LowPoly" (by__Rx, 19,822), "Bicycle" (Lyskilde, 20,864) | Sketchfab | CC-BY | — | ⚠ child's bike needed; decimate |
| Dumpster | "dumpster" (YJ_ 11,193), "Low Poly | Dumpsters" (Anna Denisova 6,320) | Sketchfab | CC-BY | — | ⚠ |
| Gutters, rollers, security light | `modular_metal_gutter` (16,490), `rollershutter_door` (1,104), `security_light` (4,668) | Poly Haven | CC0 | — | 2.1–2.3 MB (1k) | ✔ detail pieces |

### 4.6 Vegetation

| Need | Candidate | Source | Licence | Polys | Size | Fit |
|---|---|---|---|---|---|---|
| Deciduous/bare trees (W2) | "Old tree" (evolveduk), "3 English Oak Set" (Yag1z), "Coniferous Forest Assets Pack" (Dari) | Sketchfab | CC-BY | 8,107 / 28,379 / 58,390 | — | ⚠ verify; decimate; LOD |
| Dead trunks/stumps | `dead_tree_trunk` (101,802), `dead_tree_trunk_02` (155,864), `tree_stump_01` (41,046) | Poly Haven | CC0 | — | 3.8–4.7 MB (1k) | ⚠ decimate heavily; used as hero props only |
| Shrubs/ferns | `shrub_03` (16,955 / 1.6 MB), `fern_02` (6,232 / 1.1 MB) | Poly Haven | CC0 | — | ≤1.6 MB (1k) | ✔ fern_02, ⚠ shrub_03 |
| Full trees | `tree_small_02` (4.65 M polys, **96 MB** at 1k), `jacaranda_tree` (312 k, **205 MB**), pine trees (≤17 M polys) | Poly Haven | CC0 | — | — | ✖ not usable |
| Grass | `grass_medium_01/02` (1–1.6 M polys) | Poly Haven | CC0 | — | 2.9 MB (1k) | ✖ as meshes; ⚠ **bake into alpha-card blades** |
| Dry grass / weeds | — | — | — | — | — | **GAP** — build instanced cross-quads from a leaf/grass texture |
| Alternative low-poly nature | Kenney Nature Kit (330 assets, CC0) | Kenney | CC0 | — | — | ✖ for final look (stylised); ⚠ for grey-box |
| "PSX Dead Tree Pack" | Sketchfab | CC-BY | 1,244 | — | ✖ PSX style conflicts with realism |

### 4.7 Wires, sky, distant silhouettes (mostly procedural)

| Need | Plan | Asset required |
|---|---|---|
| Overhead wires | Catenary curves between pole anchors → thin tube/ribbon geometry, one shared material | none |
| Sky | Fog-matched gradient dome + low-res cloud noise; optional 1k HDRI for IBL | HDRI only |
| Distant silhouettes (pylon, house roofs, tree lines, cranes as in *Background silhouettes*) | Dark alpha-masked silhouette cards on 2–3 depth layers; pylon = one small geometry | ~4 silhouette textures (author in code or trace from CC0 geometry) |

### 4.8 Characters and animation (the Hollow, first-person body)

| Need | Candidate | Source | Licence | Notes | Fit |
|---|---|---|---|---|---|
| Hollow base mesh + rig | **Universal Base Characters** (≈13 k tris avg, humanoid rig, glTF/FBX) | Quaternius | CC0 | Retarget with non-uniform bone scale (arms ×1.4–1.6, legs ×1.3, torso thinning, head elongation). **Verify finger bones exist** for "elongated fingers" | ⚠ spike in Phase 4 |
| Locomotion/idle/combat/death clips | **Universal Animation Library 1 and 2** (120+ / 130+ clips; ~60–70 % in the free tier) | Quaternius | CC0 | Walk, jog, sprint, idle, crawl, death. Stalk/hunt asymmetry added procedurally | ✔ |
| Hollow alternative: fully procedural body (tapered capsules + skinned limbs built in code) | none | — | Avoids all dependencies but costs more effort and looks cruder | fallback |
| Arms for first-person | Same Universal Base Characters (arms only) or procedural | Quaternius | CC0 | Needs its own view-model FOV/near-plane | ⚠ Phase 2/7 |
| Flashlight (held) | `vintage_flashlight` (10,562 / 1.8 MB 1k), `pastic_torch_6v` (4,352 / 1.5 MB), `signal_flashlight` (9,730 / 1.9 MB) | Poly Haven | CC0 | `pastic_torch_6v` is the lightest — decimate | ✔ |
| Creature impostor atlas | Generated at build/run time by rendering the Hollow from N angles | none | — | Also usable for LOD2 | ✔ |

### 4.9 Audio

| Need | Plan | Source | Licence notes |
|---|---|---|---|
| Wind, room tone, electrical hum | **Synthesise** (filtered noise, 50/60 Hz + harmonics) | Web Audio | none |
| Heartbeat, breathing (player) | Synthesise or short CC0 samples | Web Audio / Freesound | CC0 |
| Footsteps (wet asphalt, concrete, gravel, grass), sprint | Samples | Freesound / OGA / Kenney | CC0 or CC-BY only |
| Creature footsteps, breathing, growls, distortion | Layered samples + pitch/formant/convolution processing | Freesound / OGA | CC0 or CC-BY only; **avoid CC-BY-NC** |
| Metallic clanks, door, car alarm, distant birds | Samples | Freesound / OGA | CC0 or CC-BY |
| UI clicks | Kenney Interface Sounds / synthesised | Kenney | CC0 |
| Reverb impulse responses | **Generate** exponentially-decaying noise IRs in code | none | — |
| Music | None planned (sparse stingers at most) | — | — |
| AI-generated SFX (ElevenLabs skill exists) | Optional; needs a paid API key; licence terms must be reviewed | — | Q7 |

### 4.10 Fonts / UI

| Need | Plan | Licence |
|---|---|---|
| Title + UI typefaces | One condensed serif/sans pair from Google Fonts (OFL) or similar, self-hosted | OFL — choose at Phase 7 |
| Icons | Hand-drawn inline SVG | n/a |

## 5. Gaps summary (what is *missing* and has no clean CC0 answer)

| # | Gap | Impact | Proposed handling |
|---|---|---|---|
| G1 | Realistic suburban houses | **High** — define the whole street | Sketchfab CC-BY shortlist reviewed with you; or one hero house modelled from kit-bashed CC0 modules; **decision Q7** |
| G2 | Wrecked sedans | Medium | `covered_car` (CC0) + 1–2 Sketchfab CC-BY generics |
| G3 | Utility poles | Medium | Sketchfab CC-BY pole; wires procedural |
| G4 | Game-ready trees/grass | **High** (silhouettes, overgrowth) | Card-based vegetation + 2–3 CC-BY low-poly trees + dead-trunk hero props |
| G5 | Crack/puddle/stain decals | Medium | Procedural masks + cracked base materials |
| G6 | Road signs (US style) | Low | One CC-BY pack or procedural plates |
| G7 | Audio library | Medium | Synthesis + user-assisted downloads |
| G8 | KTX2 toolchain (`toktx`) | Medium (VRAM) | Install KTX-Software (Q8) |
| G9 | Concept art for the Hollow | Medium | Q6 |

## 6. Processing pipeline (no Blender required)

```
download (CC0/CC-BY)  →  tools/assets/raw/         (never edited, hashed)
   gltf-transform: dedup → prune → simplify (meshopt, ratio per asset class)
                 → resize textures (1k default, 2k hero) → channel-pack ORM
                 → KTX2 (UASTC for normals, ETC1S for colour) → meshopt compress
   →  public/assets/…  +  asset manifest entry (source, licence, author, URL, size, polys, texture res, intended use, credit required?)
```
* Raw downloads and processed outputs live in separate folders; the processed set is reproducible by script.
* Targets: props ≤ 10 k tris at LOD0, hero houses ≤ 25 k, trees ≤ 8 k (LOD0) + card LODs, texture sets 1k (2k only for road/house hero materials), ORM-packed.
* The manifest enforces: *no asset enters the build without a licence line*.

## 7. Proposed asset budgets (to be validated in Phase 1)

| Budget | Tier A (reference) | Tier B (iGPU) |
|---|---|---|
| Initial download to reach main menu + first segments (compressed) | ≤ 30 MB | ≤ 30 MB |
| Full street v1 download (compressed) | ≤ 120 MB | ≤ 120 MB |
| Texture memory resident (GPU) | ≤ 600 MB | ≤ 300 MB |
| Triangles in view | ≤ 1.5 M | ≤ 600 k |
| Unique materials in a frame | ≤ 40 | ≤ 30 |
| Draw calls | ≤ 250 | ≤ 150 |

These are planning numbers, not measurements.

## 8. Curated starting library (per D §12 — "starting targets, not quotas")

| Category | Target | Currently identified |
|---|---|---|
| Houses | 3–5 | 4 Sketchfab CC-BY candidates (unverified look) |
| Vehicles | 3 | `covered_car` + 2 Sketchfab generics |
| Street props | 5–8 | barrel_03, trashbag, cardboard_box_01, metal_trash_can, bench, mailbox, sign, hydrant |
| Trees | 3–4 | Sketchfab "Old tree"/"English Oak" candidates + dead-trunk hero |
| Fences | 2–3 | 2 Sketchfab YadroGames packs |
| Streetlights | 2 | `street_lamp_01` + 1 Sketchfab |
| Surface materials | 6–10 | ≥ 12 ambientCG candidates |
| Decals | 10–15 | RoadLines, Manholes, Leaking, Graffiti; cracks procedural |

## 9. Verification still required before any download
1. Review thumbnails/renders of the Sketchfab shortlist with you (I only have names and counts).
2. Confirm each Sketchfab licence and author credit text on the model page.
3. Confirm Quaternius Universal Base Characters includes finger bones and check file sizes.
4. Pick final ambientCG/Poly Haven sets by viewing them against W2/W4/env 5.
5. Check that CC-BY attribution in a credits screen is acceptable (Q7).
