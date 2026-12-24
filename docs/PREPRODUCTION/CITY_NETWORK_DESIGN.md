# The streamed city: design, measurements, limits (2026-12-22)

Status: **built, verified and the default world** (`?world=lab` brings back the old straight Lab street). Source: `src/city/`. Companion to `TERRAIN_ELEVATION_DESIGN.md` (the elevation rules this implements) and `PHASE3_STREET_NETWORK_PLAN.md`.
Owner brief: a curved, irregular American suburban network with selective elevation, sidewalks / curbs / driveways / plots, houses, vegetation, cars and props, infinite and seamless, **no unexplained empty spaces**.

## 1. Principles

1. **Street network first.** The road graph exists before any lot, house or tree (owner research `3.txt`).
2. **Everything is a pure function of (seed, place).** No generation-order state, so any region can be built alone, agrees with its neighbours (no seams), and is rebuilt identically when the player comes back. The whole ground truth is `CityWorld.surfaceAt(x, z)`; the meshes are sampled from it and the player stands on it.
3. **Most of the world is level.** Hills / valleys / hillsides are rare, wide and capped at ~4.5 % grade; no street is ever a ramp.
4. **Stream, do not load.** Units are built within a radius of the player in time-sliced jobs and released behind with hysteresis. Nothing depends on how far the player has walked: geometry is positioned relative to a rounded unit origin so float32 stays exact.

## 2. Layers (all in `src/city/`, pure TypeScript below the mesh layer)

| Layer | File | What it does |
|---|---|---|
| Network | `Net.ts` | Lattice (pitch 110 m) of jittered / domain-warped nodes, long "main" streets, diagonals, stubs, cul-de-sacs, crescents; every edge a smooth Hermite curve (~2 m samples, minimum radius enforced). Voids become parks / woods. |
| Landforms | `Land.ts` | One optional landform per 520 m cell (~32 %): hill, shallow valley or asymmetric hillside, +-0.3 m base undulation elsewhere. |
| Road geometry | `Roads.ts` | Per-edge vertical profile (smoothed, pinned to node heights), camber and gutter fading out at junctions; per-junction fillet rings (inner / outer corners, cul-de-sac bulbs). |
| Street frame | `EdgeField.ts` | A curved street seen as a straight reference road (x = lateral, z = -arc length), so the existing `StreetGrade` machinery (cross-section, kerbs, sidewalks, lot levels, walls, stairs, driveways, aprons) grades it unchanged. |
| Index | `EdgeIndex.ts` | Spatial hash over centreline samples for ground sampling and lot clearance. |
| Lots | `Lots.ts`, `LotDress.ts` | Lots on both sides of every street (a lot exists only where it is closer to its own street than to any other: Voronoi rule), three districts (established / quiet / neglected), houses, fences, props, trees, cars, porch lights, collision footprints. Squeezed corner lots retry other house variants. |
| World | `CityWorld.ts` | Ties it together: `surfaceAt`, `groundY`, `lawn`, `onRoad`, `wild`, cached per-street contexts. |
| Meshes | `RoadMesh.ts`, `LawnMesh.ts`, `LotBuild.ts`, `Furniture.ts`, `Woods.ts` | Street unit (road, kerbs, sidewalks, driveways, walks), junction unit, 48 m lawn chunks (1 m grid near streets, 4 m far, borders stitched), lot unit, furniture unit (poles, wires, cobra-head luminaires), woods chunk. |
| Streaming | `CityStreamer.ts` | Units `e:` street, `l:` lots, `f:` furniture, `n:` junction, `c:` lawn, `w:` woods; per-kind reach (lots radius-30 m, woods radius-40 m, radius 170 m, 45 m release margin). |

## 3. Houses and buildings

* **Procedural** (`HouseLibrary.ts`): 30 variants (colonial, ranch, cottage), colour and trim as vertex colours, merged per street into ~9 draw calls.
* **Downloaded models** (`GlbHouses.ts`, `GlbGrade.ts`), instanced per variant, chosen by district weight:
  `us_house_a` (CC-BY), `suburban_house_b` (CC-BY), `modern_house_c` (CC-BY), `rusty_house` stilt shack (CC-BY, owner-supplied credit, exterior only).
  They are **colour-graded in the shader to the street's palette** (saturation, value and a soft shoulder, roughness floor, metalness ceiling, damp dirty base) and plain see-through glass is replaced with the same dark windows the procedural houses use; per-instance value varies and neglect darkens. No texture is modified.
* **Enterable buildings:** the machinery exists (`GlbHouseSpec` `shell` / `floorAtMin` / `holes` / `slabs` / `colliders` / `props`: a doorway cut out of the walls at load, wall colliders generated from the geometry with `tools/city/colliders.mjs`, ceiling and roof slabs, clutter inside) but **no enterable building ships right now**. The only one, an abandoned shop, was removed on 2026-12-22 together with the diner and the old factory because all three are Sketchfab Standard licence (no redistribution; see DECISIONS §14). A CC-BY or CC0 building can be dropped into `GLB_HOUSES` with a measured spec.

## 4. Vegetation, filler and lights

* Street trees and woods share one tree system: procedural full tree ~5.1k tris + leaves, `far1` ~2.3k, `far2` ~1.1k (same crown silhouette), swapped by distance (`TreeLod.ts`, instanced per tier). Scanned trees are used near the player only.
* **No empty fields:** `CityWorld.wild()` tells the woods builder where land is neither road, sidewalk nor lot; those areas get woods (denser further from the street), scattered trees near the street, and the odd meadow with brush.
* **Downloaded props and cars** (all CC-BY 4.0, `PackSpecs.ts` / `StreetPack.ts`): `street_props` is cut into pieces (wheelie bins in five colours, hydrant, dumpster, traffic cone, concrete barrier, trash bag, cardboard box, bench) and `basketball_hoop` is the driveway hoop. Bins, hydrants and hoops replace the procedural ones; bags / boxes / dumpsters / cones / barriers appear on neglected lots (a few bags on tidy ones, a rare bench), placed with their own PRNG so the rest of the layout did not change. `abandoned_sedan` is the wreck on neglected driveways, `sedan_1936` the rare classic on tidy ones; the tarped `covered_car` stays the common car. Everything is flattened to one geometry per material, graded like the houses, instanced per street, and has a collider where it is solid. If a model fails to load the procedural prop is used instead.
* **Downloaded vegetation** (all CC-BY 4.0; `FloraSpecs.ts` / `Flora.ts`; ingested with alpha-safe textures: cut-out leaf textures stay WebP, everything else JPEG): `pine_tree` (a tall slim tree with its crown on top; full model up to 18 m, a 4.4 k-triangle copy to 75 m, two proxy crowns beyond; its exposed roots are buried) in the woods and behind quiet / neglected houses; five broadleaf trees of `trees_collection` (the 41 k-triangle one and the 2 m bush are left out) as extra "scanned" variants on lawns and in the woods, tinted to the autumn palette and using the procedural crowns beyond 20 m; ground cover that is only drawn near the player: grass tufts, daisy patches (flowers + leaves; the thin-stem mesh was dropped), willow shrubs and six ferns from `vegetation_pack` (the rest of that showroom pack is not used: desert-style and vine specimens). Meadows get daisies and tufts, the woods floor ferns, tidy lawns almost nothing; own PRNGs, so the earlier layout did not move.
* Utility poles every ~36 m with sagging conductors and cobra-head lamps (state by district: on / flicker / dead). Lamps and porch lights register with the atmosphere system (`Lab.cityUnitLoaded`); the lighting itself belongs to the atmosphere module.

## 5. Measurements (RTX 4050, laptop on battery: **no frame times taken**)

| What | Result |
|---|---|
| Rendered load at eye level (incl. shadow pass) | 0.75 - 1.90 M triangles, 460 - 840 draw calls along a 6 km out-and-back walk (the props pack and the vegetation together added ~60 textures, roughly 80 MB of video memory when all have been drawn; the calls are mostly one InstancedMesh per plant piece, merging the six ferns would save a few) |
| Ground truth vs drawn meshes (7,000 random points over six walks, two seeds) | 0 holes, mean error 1 mm, worst 18 cm (grass at lot terraces, 5 points in 3,660 above 10 cm) (`tools/city/soak.mjs`) |
| Memory over 3 out-and-back laps on the same ground | heap 160.8 -> 161.0 MB, textures 162 -> 162 (lap 2 -> 3; textures upload the first time each model is seen), geometry counts repeat: bounded |
| Units built | worst single unit ~110 - 190 ms (not frame-sliced inside one unit; 5 ms/frame budget decides when), usually far below |
| Unit tests | 162 passing (`npx vitest run`), type check clean, production build clean |
| End to end (`tools/city/city-e2e.mjs`) | 6/6: city is default, spawn on sidewalk, walking, 25 s sprint streams, torch beam origin, console clean |

## 6. Bugs found while verifying, and fixed

* **Torch beam came from 1 m above the torch.** `Flashlight.ts` never zeroed the SpotLight's local position (three.js lights default to (0, 1, 0)); the real light, its shadow and the volumetric beam all started there. One line fixed it; the e2e now guards it.
* **Released streets leaked their instanced-mesh buffers.** `disposeGroup` freed geometry but not `InstancedMesh` per-instance buffers and the renderer's binding state (483 vertex-array objects retained over two laps, 70 after the fix).
* Slab triangle counter was hard-coded for two slabs (caught by the new unit test).
* A "46 MB per lap heap leak" turned out to be a **measurement artefact**: a whole walk inside one browser task keeps WebGL command data queued. Measure per step, as `soak.mjs` now does.

## 7. Known limits and what is not done

* Frame times are now measured (AC power): see `PHASE3_PERF.md` (dGPU 73 - 100 fps; JS and draw-call budgets of the plan are not met, frame budgets are; iGPU still hitches on a few percent of frames).
* No enterable building ships (see section 3). The stilt shack's floor is 3 m up and is not enterable.
* Houses have no per-window lit/unlit variation for the downloaded models (procedural ones do).
* Street caches (`CityWorld` contexts, network, road geometry) grow slowly with exploration (a few MB per kilometre); an LRU is not needed at this size but would be the first thing to add for multi-hour sessions.
* The hand model is Sketchfab Free Standard and must not be published until the owner decides (see `assets/manifest.json`, DECISIONS §12).

## 8. Tools (all `PERF_PORT=<free port> node tools/city/<name>.mjs`)

`citybench` (real-time frame times, `--cpuprof`, `--hitches`) - `drawprof` (draw calls by category) - `stillset` + `stilldiff` (pixel before / after) - `vram` - `ctxcost` - `citycam` (framed stills, triangle report) - `packfind` (where props and cars landed) - `nodes` (node tree of a GLB) - `multishot` (several first-person stills + contact sheet) - `walktest` (real player controller) - `city-e2e` (PASS/FAIL) - `soak` (streaming, ground audit, laps) - `groundhits`, `leakprobe*`, `heapdiff`, `heapretain`, `leakclasses` (memory forensics) - `beamprobe` (torch beam pose) - `landmarks` (where the downloaded buildings land) - `viewer` (model look-dev) - `colliders` (collision footprints from a GLB) - `glbmats` (model materials).
