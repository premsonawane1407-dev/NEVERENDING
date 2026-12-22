# Phase 3 — endless street NETWORK: design (2026-12-19) — rules LOCKED 2026-12-21, stage 1 starts after the terrain-elevation slice

Owner choice 2026-12-19 (overrides the logged "linear corridor", DECISIONS Q9): **a full 2-D street network**, walk any direction forever. Not started.
The corridor was my recommendation because this is the most expensive option; this plan is how it stays affordable.

## 1. Shape of the world
* **Street graph on a seeded grid.** Intersections at jittered grid points (spacing 70–110 m, varies per row/column). Each edge is a street segment. Per seed some edges are removed → T-junctions, dead ends, cul-de-sacs. Streets stay axis-aligned (our house rotation, 2-D collision and lot logic all assume it), irregularity comes from missing edges, varying block sizes and street widths (main vs side).
* **Chunk = one street segment + its junction + the lots along it** (about 80 × 80 m). Identical seed ⇒ identical chunk; revisiting regenerates the same place. Recurring "familiar places" = a few landmark chunk templates the generator reuses (the strongest idea in your research).
* **Districts:** architecture family (colonial / cottage / ranch / neglected variants) chosen per region of the map, never mixed arbitrarily.

## 2. How it stays within budget
| Concern | Approach | Today |
|---|---|---|
| Draw calls ≤ 250 | load only chunks inside the fog radius (≈ 9–12), merge each chunk's houses/fences/props per material, instance trees/bushes per chunk | whole 260 m street built at once: ≈ 330–450 calls |
| Hitches | build queue ≤ 2 ms/frame, one chunk at a time, geometry/material pools, dispose behind the player | whole street built up front in 2.4 s |
| Float precision | floating origin: rebase the world every ~512 m (render + collision) | not implemented |
| Collision | per-chunk collider groups added/removed (needs a remove API; the spatial grid exists) | colliders only ever added |
| Lights | already only 2 real lamp lights near the player; lamps beyond are emissive only | OK |
| Memory | bounded per-chunk "world memory" dictionary later (door open, window light off) with a size cap | none yet |
| Ground height | per-chunk sampler (driveways, curbs) replaces today's single pad list | single list |
| Creature (Phase 4) | navigate on the street graph + local steering; far simpler than a nav-mesh | n/a |

## 3. Honest risks
* **Intersections show more at once** (up to four arms in view), so worst-case draw calls are in junctions. Mitigation: fog radius per view, distance culling of small props, per-chunk merging. Will be measured, not assumed.
* **Corner lots / curved cul-de-sacs** need new lot logic; start with square corners and one cul-de-sac template.
* **Looks "gridded"** if every block is identical: variation must come from district families, missing edges, block sizes and recurring landmarks.
* Biggest single job so far (plan size XL). Expect it in stages with a visible result each time.

## 4. Stages (each ends with stills + a measured report; you approve before the next)
1. **Foundation:** ChunkManager, seeded graph, per-chunk build/dispose, floating origin, collision add/remove, road/sidewalk/curb + a plain junction piece, existing house/fence/tree/prop builders moved to per-chunk. *Done when:* you can walk 2 km in a grid with junctions, no hitch > 50 ms, draw calls ≤ 250, flat heap.
2. **Variety:** removed edges, dead ends, cul-de-sacs, districts, recurring landmarks, side-street dressing, streetlights/poles/wires at junctions.
3. **Soak + audit:** 30-minute walk, seed determinism tests, automated floating/intersecting object audit, perf on RTX 4050 and Radeon 780M.
4. **Dressing fixes already noted:** lawn reads as gravel, oversized bush leaves, black windows (interior silhouettes + a few lit windows).

## 5. Design rules — LOCKED by the owner 2026-12-21 ("lock in these four rules and start stage 1")
Order agreed in practice: the terrain/road elevation system (docs/PREPRODUCTION/TERRAIN_ELEVATION_DESIGN.md) lands on the current street first, because stage 1's per-chunk builders must call the shared elevation functions (`Terrain`, `StreetGrade`) instead of assuming y = 0.
**A. Procedural vs downloaded models.** Consistency comes from the shared shading pipeline (one fog/lighting/grime patch, one texel density, one palette, ambientCG CC0 surfaces), not from who made the mesh.
* Generate: roads, curbs, junctions, sidewalks, lots, ordinary houses/garages, fences, shopfronts, poles/wires — anything that must connect at arbitrary junction shapes or exist in hundreds of variants.
* Download (hero pieces only): unique landmarks and props — a distinctive house or church, a gas-station canopy, a bus shelter, a particular car, a payphone. Gate: PBR (not KHR_materials_unlit / baked light), ≤ 20–40 k tris, ≤ 2 k textures, 1 unit = 1 m, US-style, CC0 or CC-BY. Check with `node tools/assets/ingest-glb.mjs <file>`; accepted ones are re-skinned through `patchMaterial` (our fog + grime) so they match.
**B. Enterable buildings.** v1 stays "no full interiors" (logged). Cheap walk-in shells instead: unfinished wood-frame houses (open skeleton, no interior walls), garages/carports with the door up, bus shelters, a few ruins and a monument/landmark per district. Full interiors = a later phase, a handful of set pieces, never every building.
**C. Non-residential spots.** Yes, sparingly: corner stores, a closed café, laundromat, gas station, church/school — dark, shuttered, one flickering "OPEN" sign or vending machine. Fictional brand names only (no real trademarks). They give districts and landmarks and break up the grid.
**D. Spacing.** No dead strips: a gap between buildings is either closed (building, fence, hedge) or a deliberate passage ≥ 1.5 m. Side gaps 3–4.5 m, front lawns 6–7 m (today ≈ 8 m), back yards shallower, corner lots filled (hedge/tree/fence), no wide empty lawn.
