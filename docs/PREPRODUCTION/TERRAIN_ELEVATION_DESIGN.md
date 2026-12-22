# Terrain and road elevation: design (owner request 2026-12-21)

Status: **design for the implementation in progress.** Companion to `PHASE3_STREET_NETWORK_PLAN.md`.
Owner rule: *most suburban streets are gently graded; realism comes from variation, transitions and consistency, not exaggerated terrain.*
Owner reference photo (hilly street with block retaining wall, steep driveway, stepped houses, poles on a slope) is kept locally in `image refs/` (third-party, not published). It is the **occasional hilly variant**, not the norm.

## 1. What is flat today (inspection result)

| Where | Flat assumption |
|---|---|
| `Lab.ts` | road `worldPlane` y=0; curb/sidewalk boxes at fixed -0.25..0.12/0.15; lawn plane y=0.04; ground sampler = constants + pad rectangles with fixed y |
| `Neighborhood.ts` | houses `y=0.04`; pads y=0.07; tree/bush instances y=0.02; far-row houses y=0.04 |
| `Fences.ts` | every box is built at y relative to 0 |
| `Props.ts` | poles y=0, wires use absolute y 5.86/6.12/4.78, lamp pool y=0.07, mailboxes y=0.525.., cars y from bounding box only, shrub scatter y=0 |
| `Yard.ts` | yard props instanced at y=0 |
| `PlayerController` | every height change is a "step": `stepDelta` fires on any change > 0.1 mm, so a continuous slope would make the camera step-bob constantly |
| `Collision2D` | 2-D only: fine for terrain, but retaining walls need explicit colliders (a wall higher than `maxStep` would otherwise be climbed at 30 m/s) |
| everything | no chunks yet: the street is one fixed 260 m build (Phase 3 stage 1 introduces chunking) |

## 2. Architecture: one world-space elevation function, no chunk dependence

```
Terrain (pure, seeded, src/world/Terrain.ts)
  hilliness(x,z)  very low frequency (~650 m) 0..1: most places ~0, ~1 in a minority of districts
  street(x,z)     "street-level surface" S: 3 octaves (420/190/85 m) x gain(1 .. 2.3 by hilliness)
  detail(x,z)     small irregularity D (16/5.5/2.1 m, +-10 cm total), lawns only
  height = S + D
        |
StreetGrade (pure, src/world/Grading.ts)   anchors the local street to the field
  roadCentre(z)   = S(0,z)                 road follows the field along its centre line
  road cross-section: crown 2 %, gutter pan -3 cm, curb +15 cm, sidewalk +12 cm (+/-1 cm settled slabs)
  per lot: finished-floor level Y = sidewalk + 0.12 + 0.8*(natural cross slope) + jitter, bounded
  yard level Y(z): plateau under each house, smoothstep between neighbours (side yards)
  front yard: sidewalk verge -> Y (gentle), or terraced: block wall at the sidewalk edge + planted embankment
  back yard: Y blends into the natural terrain S+D by the back line
  walks / driveways / aprons / stairs: conform to the above
        |
GroundMesh (three.js, src/world/GroundMesh.ts)   builds geometry from the same functions
  road strip, curbs, sidewalk slabs, aprons, driveways, walks, stairs, retaining walls, foundation skirts, lawn height-field chunks
Everything placed on the ground (houses, fences, props, trees, poles, lamps, cars, mailboxes) asks StreetGrade for its height.
Player ground sampler = StreetGrade.surfaceAt(x,z)  (same functions, so what you see is what you stand on)
```

### Why this cannot seam or jump
* Heights are a **pure function of world (x,z) and the seed**. A chunk, a junction or a curved street never stores its own elevation, it asks the function. Two chunks that share a boundary evaluate the same function at the same points, so they agree to floating-point precision. A unit test checks values across arbitrary boundaries.
* Roads take their height from the field along their **centre line** (`S` sampled at the centre line). Two roads that cross both evaluate `S` at the same junction point, so they meet at one height; the junction piece blends the two cross-sections with distance-weighted heights (planned in Phase 3 stage 1, the contract is already what `StreetGrade.roadCentre` does).
* Slopes are bounded by construction: octave amplitudes are scaled so the 99.9th percentile of `|grad S|` stays below the road limit (tested over a 3 km x 3 km sample), the hilliness mask only raises the gain in a minority of districts.
* Lot levels are derived **per lot from the field plus a seeded jitter**, so every lot is the same wherever it is generated (it only depends on the lot's world position and seed).

### Grades (all measured by unit tests)
* typical street 0 - 3 %, hilly district up to ~6.5 %, hard limit 7 %. No mountains: |S| stays within a few metres over a district.
* driveway <= 18 % (garage lots; their level above the sidewalk is capped at 1.2 m), front yards <= ~18 % except planted embankments, side yards <= ~20 %.
* camber 2 %, gutter 3 cm, sidewalk settlement +/-1 cm with occasional 2.5 cm heaves.

## 3. Lot grading detail
* **Gentle lot** (most): sidewalk verge flat for 0.6 m, then eased slope to the house level; house sits 10 - 50 cm above the sidewalk; foundation skirt runs down to the lowest ground under the footprint.
* **Raised terraced lot** (hilly districts, like the reference): wall at the sidewalk edge, height = half the rise, capped at 1.1 m, so it **tapers** as the street climbs to meet the yard; planted embankment above; stairs through the wall to the front door; steep driveway ramp.
* **Sunken lot**: lawn falls away from the sidewalk, driveway ramps down, no wall.
* Colliders: wall segments higher than 0.3 m get 2-D colliders (stairs stay open), so the player cannot climb a wall.

* **Hillside factor.** In the hilliest districts the land beside the road is steeper than the road (roads follow contours), so the field beside the street is amplified up to 4x there (`StreetGrade.sideHill`); ordinary streets keep the plain field. Lots follow 62 % of the road grade (level plateau, raked yard); neighbouring lots differ by at most 0.4 m, which keeps side-yard banks under about 25 degrees.

## 4. Player and camera
* The ground height under the player is continuous. Changes under 5 cm per tick (slope, slab lips, gutter) are smoothed (about 40 ms) and do **not** raise `stepDelta`; only real steps (curb, stairs, driveway lip >= 5 cm) do, so the camera step layer keeps working as before.
* Walking uphill does not change speed in v1 (kept simple, can be added as a comfort option later).

## 5. Performance budget
Road 2 m rows (~1.5 k tris), sidewalk/curb ribbons, lawn height-field in 60 m x one-side chunks on a non-uniform grid (dense near the street, sparse far away; ~20 k tris, frustum-culled, no shadow casting). Everything else reuses existing instancing: only matrix y changes. Targets: no measurable change at High on the dGPU; iGPU Bodycam stays >= 60 fps.

## 6. Integration with the endless street (Phase 3)
`Terrain` and `StreetGrade` have no dependency on the fixed 260 m street: chunk generation will call `StreetGrade`/`Terrain` for any chunk, and floating-origin shifts only subtract an offset from inputs. Until chunking exists the Lab street is one "chunk" and a `?flat` switch restores the old flat ground for A/B comparison.

## 7. Owner reference set (2026-12-21) and what each one asks for
| Ref | Shows | Built now | Deferred hook |
|---|---|---|---|
| Valley street (PA) | street dropping away, houses on stepped pads, small block wall + porch steps, parked cars | rolling `S`, stepped lot levels, sloped yards, walls + steps | parked cars pitch to the road grade (done with the placement pass) |
| Hillside (LA) | terraced planted slope, concrete stairs with rail, curb return at a corner, painted curb, garage under the house | terraced lots, stairs, garage ramps | planted terraces / succulents / painted curb / curb returns (stage 1 junction piece) |
| Florida curb | rolled gutter, **storm inlet with concrete apron at the low point**, sidewalk set back behind a grass verge | gutter pan + inlet positions at road sags (gutter dips there) | inlet grate + apron geometry |
| New England | alligator-cracked asphalt, manhole cover, stone wall + steps to a raised lot, overgrown edge | walls + steps, raised lots | cracked asphalt / patches / manhole as a road-wear decal layer (`StreetGrade` already exposes the road frame it needs) |

## 8. Status and verification (2026-12-21)
**Built and tested.** `Terrain`, `StreetGrade`, `GroundMesh`, grading of houses/fences/props/poles/lamps/cars, player slope following. Evidence:
* Unit tests: 10 files, 99 of 99 pass (25 are the new terrain and grading tests: determinism, no seams across chunk borders, grade percentiles, camber, inlets at sags, driveway and stair limits, terraced walls taper, continuity of the walkable ground).
* `tools/perf/e2e.mjs`: 24 of 24. `tools/perf/play-e2e.mjs`: 37 of 37, including new checks: sprint the whole street (z +30 to -213) with body/ground error 0.5 cm, camera never jumps more than 1.2 cm per frame on the road (0 step events), eye height never below 1.41 m, net climb 4.1 m, a front walk with 6 stairs is climbable (6 step events for 6 risers) and a retaining wall cannot be climbed.
* `tools/perf/terrain-audit.mjs` (ray cast onto the drawn meshes versus the height the player stands on, 85 k points): no holes; road mean 0.09 cm, max 1.1 cm; sidewalk/curb max 5 cm (slab lip); front lawn mean 0.14 cm (max 10.8 cm at stair/driveway edges, 0.06 % above 8 cm); yards max 6.7 cm; far field max 14.7 cm (1.2 % above 8 cm, beyond the back yards).
* First-person stills in `captures/terrain/` (`t01`-`t10`): gentle start, rolling street, terraced block wall tapering with the street, stairs through the wall, raised yard with fence following the slope, sunken left-side lots, look-back, and a `?flat` A/B of the same view.
* Console clean in every run. Production build succeeds.

**Geometry cost** (same camera, dGPU): 478 draw calls and about 1.51 M triangles in both terrain and `?flat` (the ground meshes are the same size; the new terrain does not add draw calls). One-time Lab build: about 3.4 s versus 2.3 s flat (measured on battery power, so indicative only). The extra second is height evaluation for about 100 k ground vertices; **Phase 3 stage 1 must build ground per chunk and spread it over frames** (or cache the evaluation), it cannot afford a 1 s hitch per chunk.

**Not measured yet.** Frame time on RTX 4050 and Radeon 780M (the laptop was on battery when I tried, and the rule is AC power only), Bodycam stills on the hillside, a visual pass on every house variant on a steep lot.

**Deferred details (hooks exist):** cracked/patched asphalt and manholes, inlet grate and concrete apron geometry, painted curbs, stair cheek walls and rails, planted terraces and embankment shrubs, curb returns at junctions.
