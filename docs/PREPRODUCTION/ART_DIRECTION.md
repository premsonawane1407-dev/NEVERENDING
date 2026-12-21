# ART DIRECTION — PROPOSAL (awaiting your sign-off)

> Status: **proposal.** Per your condition 7, this changes nothing until you approve it; the Camera Lab (Phase 1) exists to *test* it visually and replace my numeric guesses with values you have seen.
> Inputs: `DECISIONS.md` (Q1, Q2, Q4), `REFERENCE_IMAGE_ANALYSIS.md` (measured luma/saturation), `ASSET_SHORTLIST.md`.
> Numbers marked **(target)** are starting points derived from your reference measurements, **not** results.

## 1. North star
**A place someone could have filmed with a real camera — until the player realises that the place, and something in it, cannot possibly be real.**
Two rules follow:
1. **Real first.** The world must read as plausible *without* post-processing (Q4). The lens pass adds a camera; it never rescues the picture.
2. **Wrongness second, and quiet.** Unreality arrives through structure and behaviour, not through colour filters or gore.

## 2. Locked by your decisions
| Pillar | Decision | Source |
|---|---|---|
| One coherent place | **US suburban clapboard neighbourhood.** No Eastern-European/Victorian/Mediterranean elements. W3/W5 supply *fog mood only*. | Q1 |
| One light | **Overcast late afternoon / early dusk, fog, streetlights already lit**; cloudy muted sky; low-contrast daylight; slightly cold, desaturated palette; subtle warm light vs cold; damp/wet roads where appropriate. No time-of-day system. | Q2 |
| Camera | **Documentary** default (subtle), **Bodycam** preset (stronger, optional circular mask/letterbox), 0–100 % intensity, optional timestamp/REC (off, original design) | Q4 |
| No interiors | Buildings convince from outside: dirty windows, curtains, interior silhouettes, a few lit windows | Q9 |

## 3. Colour and tone (all **(target)**, from W1–W5 measurements)
| Quantity | Target for the street | Evidence |
|---|---|---|
| Mean luma | **0.25–0.40** | W-series 0.25–0.42; Bodycam interiors 0.08–0.12 are *not* the street target |
| Mean saturation | **0.15–0.30** | W-series 0.12–0.30 |
| p95 luma outdoors | **≤ 0.75** (headroom for lamps/flashlight to clip) | W-series ≤ 0.93 incl. sky |
| Crushed blacks (<8 % luma) | **≤ 10 %** of pixels in a normal view; more only when dark-adapted | W-series 0–30 % |
| Palette | Cold grey-blue sky and shadows (blue-violet in fog) · dirty green-grey lawns · faded clapboard (weathered white, sage, ochre-grey) · wet charcoal asphalt · **warm accents rationed:** lamp light (~2400–2700 K), dead grass brown, one or two lit windows | W2/W4/W5 |
Colour-temperature rule: ambient ≈ cool (7–9 kK), streetlights ≈ warm (~2.4–2.7 kK) → the *contrast* of warm pools in cold fog is the main colour event. Nothing saturated outside lamps and the rare lit window.

## 4. Light and atmosphere
* **Sky/ambient:** IBL from the `beach_parking` HDRI (cold overcast, faint warm horizon) — lighting only, never shown as a backdrop. Procedural sky gradient matches its horizon.
* **Sun:** none visible. One very soft, low-contrast directional light for the overcast key (single shadow map, fades with distance).
* **Streetlights:** lit, emissive heads + **warm light-pool cards on the road** + analytic specular streaks on the wet asphalt; spacing ≈ 35–45 m (US residential), staggered; **not** real lights (cost). One or two lamps flicker or are dead, deterministically per segment.
* **Flashlight:** the only real dynamic light; narrow cone, hotspot, slight wobble; neutral-warm (~4500 K); visible light shaft in fog with sparse specks (≤ 500 motes).
* **Fog (3 presets for you to compare in the Lab):** light / **medium (proposed)** / heavy. Proposed medium: houses ≈ 50 % faded at ~45 m and gone by ~120 m; **poles, trees and the horizon gap persist** as silhouettes (W3/W5 depth read); fog colour = sky horizon; height falloff so ground fog is slightly denser; aerial-perspective desaturation per material. The fog also hides streaming and the creature's spawn/despawn.
* **Wetness:** road is *damp*, not raining: lowered roughness in patches (puddle mask + tyre tracks), darker albedo, no SSR. No rain particles in v1.

## 5. Architecture and set dressing — the "one neighbourhood" rules
**Period:** a quiet US suburb, built roughly 1940s–1990s, decades past its last repair.
| Element | In | Out |
|---|---|---|
| Houses | Wood **clapboard** (3 colourways), brick/stone foundations, porches, garages + driveways, shingle roofs, chimneys, shutters, small front lawns, set back ≈ 6–9 m on ≈ 20–30 m lots | Brick row houses, corrugated roofs, plank village huts, concrete blocks, balconies |
| Street | Two-lane asphalt ≈ 7 m, poured concrete curbs and sidewalks (heaved slabs), driveway aprons, storm drains, faded centre line | Cobblestones, dirt road, tram/rail |
| Utilities | **Wooden poles** with crossarms, transformers, sagging wires (procedural), **cobra-head** streetlights | Victorian/ornamental lamps (rejected assets) |
| Props | Mailboxes at the kerb, chain-link and picket fences, hedges, trash bins, basketball hoop, stop sign / street signs, a kid's bike, newspapers | Branded vehicles/signage, foreign plates, text in other languages |
| Vehicles | Generic **1980s–2000s US-market** sedans/wagons/pickups, some tarped, some flat-tyred, parked as if left | Branded cars, hero vehicles |
| Vegetation | Dead/neglected lawns, weeds through cracks, bare or late-autumn deciduous trees, overgrown hedges | Lush summer foliage, palms |
**"Stopped mid-life" cues** (cheap, powerful): a curtain moved aside, a lit window in about 1 of 8 houses, an open garage with darkness inside, a porch light on, a bike on a lawn, a newspaper still bagged. **No corpses, no blood, no text graffiti.**

## 6. Surface truth (from env-imperfection references)
Layered ground: base asphalt/concrete + crack and patch decals + puddle mask + leaf litter + weeds **entering from edges** + debris **clustered near objects and edges** (never evenly scattered). Walls: grime gradient at the base, moss on north faces, water-stain streaks (static `Leaking*` decals), peeling paint. Windows: dirty, roughness-varied glass with a cheap env-map reflection; curtains/blinds as cards. Gap: no CC0 crack decals/dry grass yet (`ASSET_SHORTLIST` §7) — Phase 1 tests procedural masks.

## 7. The camera (Q4) — starting values for the Lab, to be replaced by what you choose
| Parameter | Documentary @100 % *(target)* | Bodycam @100 % *(target)* | Notes |
|---|---|---|---|
| Barrel distortion | ≈ 3–5 % at the corners | ≈ 12–18 % | 10–15 % render overscan to avoid edge holes |
| Vignette | soft, ≈ 20–25 % corner darkening | ≈ 40 % | |
| Chromatic aberration | ≈ 0.3–0.6 px at the screen edge | ≈ 1.0–1.5 px | edge-weighted, only on bright contrast |
| Grain / noise | very light, exposure-dependent | slightly heavier | no scanlines, no VHS |
| Exposure adaptation | slow dark→light, quicker light→dark | same, stronger | GPU log-luminance, no readback |
| Camera motion | walk/sprint bob + inertia, low amplitude | stronger | every source user-scalable; reduce-motion preset |
| Mask / letterbox | none | **optional** circular mask / letterbox | |
| Timestamp/REC | **off by default**, optional, original design | same | no real vendor UI |
The Lab renders an **intensity ladder (0/25/50/75/100 %) for both presets** on the same frame so you choose by eye. Hard limits from you: **no excessive fisheye, CA, blur or shake.**

## 8. How the place becomes "impossible" (OPTIONAL — a menu for later, not part of v1 scope until you pick)
Quiet structural wrongness that rewards attention, none of it needed for the first slice: house numbers that keep rising without end · the same sagging wire span repeating *exactly* · a dog bark that returns identically · lit windows whose curtains move when you look away · distance to the lamp ahead that never shrinks · a street name sign that is always the one you just passed. These support "cannot possibly be real" without breaking the believable surface. **Decision for you:** keep this list for the post-slice polish pass, or drop it.

## 9. Risks to the look, and the counter-measure
| Risk | Counter-measure (tested in Phase 1) |
|---|---|
| "Tech-demo" look (clean PBR, repeated tiles) | Macro-variation masks, grime/edge-wear shader, hand-placed clutter, three colourways, per-house variation |
| Fog as a flat grey wall | Height falloff, aerial perspective, preserved silhouettes (poles/trees), bright horizon gap |
| Post-processing carrying the realism | Acceptance gate: **FX-off render must already convince** (DECISIONS Q4) |
| Dark-and-murky instead of atmospheric | Luma targets in §3, measured on captures, not eyeballed |
| Style drift as assets arrive from different authors | One shared grade + dirt shader; every asset passes the §5 table; manifest review |
| Asset gaps (trees, dry grass, cracks) | Procedural fallbacks first; Fab/CC-BY searches (`ASSET_SHORTLIST` §6–7) |

## 10. What you will be asked to approve after the Camera Lab
1. The fog preset (light/medium/heavy).
2. Documentary and Bodycam intensity (from the ladder) and whether the Bodycam mask/letterbox ship.
3. The streetlight warmth and spacing.
4. The luma/saturation targets (§3), checked on measured captures.
5. Whether the FX-off render passes the "already convincing" gate.
6. The §8 "impossible place" list: now / later / never.
