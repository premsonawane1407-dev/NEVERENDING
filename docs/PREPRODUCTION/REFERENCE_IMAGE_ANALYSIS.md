# REFERENCE IMAGE ANALYSIS — THE NEVERENDING

> Every image in `image refs/` was opened and looked at. Interpretations below are mine; provenance statements are inferences and are marked as such.
> Measured numbers come from a 160-px-wide downsample of each file (sRGB-encoded luma, 0–1). They are indicative of *exposure distribution*, not exact.
> References are for **mood, lighting, composition, scale and camera behaviour only**. Nothing here may be traced, ripped or reused as an asset.

## 1. Headline findings (read this first)

1. **The seven "Bodycam" references show forests and wrecked concrete/graffiti interiors — not streets.** They define the *camera look* (fisheye, fringing, blown highlights, smear), not the *environment*. The street environment is defined by the W-series and the "environment imperfections" set.
2. **The street references disagree with each other on region, season and light.** They mix US clapboard suburbia (W2, W4, cam sim 1), an Eastern-European wooden village (W1, W3, W5), Belgian brick row-housing (Background silhouettes), and Latin/Mediterranean concrete blocks (env 2, env 6). Your own notes say not to mix these. **This needs your decision** → `OPEN_QUESTIONS.md` Q1.
3. **Light conditions conflict**: sunny daylight (env 1, env 2), overcast fog (W-series, Atmospheric perspective, Background silhouettes), night with artificial light (cam sim 1, Rain and moisture) and dark interiors (Bodycam). → Q2.
4. **Exposure is far darker in the Bodycam shots than in the street shots.** In 5 of 7 Bodycam references, 51–76 % of all pixels are below 8 % luma. In the street/fog references only 0–30 % are. The original spec also says "do not make everything pitch black". The Bodycam look can be reached with *exposure behaviour* (dark-adapted, blown windows) without making the whole game murky → see §5.
5. **Every Bodycam image has a held weapon and gloved hands.** The game has no weapon. What the visible hands hold (flashlight?) is undefined. → Q5.
6. **There is no reference for THE HOLLOW's body.** The closest are the lone silhouettes in W3 and W5 (distance/fog read) and `depth of field.jpg` (backlit silhouette in a corridor). → Q6.
7. **Two images are probably not photographs/real renders:** `Atmospheric perspective.jpg` looks machine-generated (very soft, warm sepia cast, vague tree structure). Your own notes warn against an "AI-generated look". Use it for *tonal layering only*, not for detail or scale.
8. **`cam sim 1.jpg` is a real police body-camera frame** (timestamp + camera ID overlay, real residential property and vehicles). Keep it as a private reference only: do not publish it, and do not copy the vendor branding/serial overlay into the game.

## 2. Measured exposure data

| Image | Mean luma | p5 | median | p95 | pixels <8 % | pixels >95 % | Mean saturation | Mean RGB |
|---|---|---|---|---|---|---|---|---|
| Bodycam ref 1 | 0.12 | 0.00 | 0.06 | 0.51 | 58 % | 1 % | 0.52 | 29,33,23 |
| Bodycam ref 2 | 0.12 | 0.00 | 0.08 | 0.39 | 51 % | 0 % | 0.18 | 32,30,32 |
| Bodycam ref 3 | 0.10 | 0.00 | 0.04 | 0.36 | 59 % | 0 % | 0.36 | 24,27,23 |
| Bodycam ref 4 | 0.41 | 0.02 | 0.36 | 0.94 | 16 % | 3 % | 0.23 | 116,101,99 |
| Bodycam ref 5 | 0.09 | 0.00 | 0.05 | 0.32 | 64 % | 0 % | 0.17 | 22,23,24 |
| Bodycam ref 6 | 0.47 | 0.07 | 0.43 | 0.98 | 6 % | 8 % | 0.22 | 127,120,101 |
| Bodycam ref 7 | 0.08 | 0.00 | 0.03 | 0.35 | 76 % | 2 % | 0.23 | 21,20,18 |
| cam exposure | 0.17 | 0.04 | 0.07 | 1.00 | 60 % | 8 % | 0.01 | 44,44,44 |
| cam sim 1 | 0.31 | 0.10 | 0.23 | 0.72 | 0 % | 1 % | 0.27 | 71,84,68 |
| camera tilts | 0.23 | 0.00 | 0.21 | 0.47 | 18 % | 0 % | 0.24 | 63,57,53 |
| W1 | 0.33 | 0.10 | 0.23 | 0.71 | 3 % | 0 % | 0.30 | 75,85,103 |
| W2 | 0.42 | 0.15 | 0.32 | 0.93 | 0 % | 3 % | 0.24 | 111,106,93 |
| W3 | 0.35 | 0.02 | 0.34 | 0.74 | 30 % | 0 % | 0.25 | 89,88,94 |
| W4 | 0.25 | 0.07 | 0.18 | 0.66 | 9 % | 0 % | 0.12 | 62,66,64 |
| W5 | 0.28 | 0.07 | 0.21 | 0.61 | 8 % | 0 % | 0.20 | 68,71,80 |
| Atmospheric perspective | 0.29 | 0.08 | 0.23 | 0.72 | 7 % | 0 % | 0.40 | 87,72,52 |
| Background silhouettes | 0.33 | 0.11 | 0.20 | 0.77 | 1 % | 0 % | 0.16 | 80,87,83 |
| Volumetric-style dust | 0.24 | 0.02 | 0.15 | 0.66 | 29 % | 1 % | 0.46 | 50,63,67 |
| Rain and moisture | 0.34 | 0.00 | 0.21 | 0.92 | 32 % | 3 % | 0.25 | 86,87,86 |
| env imperfections 1 | 0.64 | 0.13 | 0.73 | 0.92 | 1 % | 1 % | 0.12 | 161,164,154 |
| env imperfections 2 | 0.40 | 0.06 | 0.32 | 0.83 | 11 % | 0 % | 0.28 | 103,103,93 |
| env imperfections 6 | 0.37 | 0.08 | 0.27 | 0.83 | 5 % | 1 % | 0.08 | 95,95,99 |

**What the numbers say**

* The **fog/overcast street family (W1–W5)** sits at mean luma ≈ 0.25–0.42, saturation ≈ 0.12–0.30, p95 ≤ 0.93, with only 0–30 % crushed blacks. This is the "believable, readable, still unsafe" zone the original spec asks for. **Proposed grading target for the street: mean luma 0.25–0.40, saturation 0.15–0.30, p95 ≤ 0.75 outdoors.** (Recommendation, to be confirmed visually in the Phase 1 look test.)
* The **Bodycam shots** are low-key (mean 0.08–0.12 in five of seven) with small, intensely bright regions (windows, flashlight cone, sun). That is a property of **auto-exposure responding to bright openings**, not of a uniformly dark scene. Reproducing the *behaviour* (exposure falls when the bright window enters the frame) delivers the look without a murky base image.
* Saturation is **low in nearly every reference** (≤0.30), apart from the forest shots and the sepia-graded road. Direction: muted grey, faded brown, dirty green — matches the original art-direction table.

## 3. Image-by-image notes

### 3.1 Bodycam in-game references (camera look) — 7 images

| Image | What it shows | Camera behaviour to learn from it | Notes / caution |
|---|---|---|---|
| **Bodycam ref 1** | Daytime overcast forest path, rifle and glove at bottom-centre | Strong corner darkening; radial/edge smear (motion blur) on the right and left margins; faint purple/green fringes on leaf edges at the top-left; crushed shadows | Forest, not street. Visible weapon |
| **Bodycam ref 2** | Peeling-concrete ruin, pistol aimed at a figure | **Clear lateral chromatic aberration and horizontal glitch bands at the bright left window**; directional motion-smear patch on the right pillar; extreme material detail (peeling paint, rubble); a pixelated mosaic over a figure's face (gameplay censor — ignore) | Best single reference for "compression/sensor artefact" feel |
| **Bodycam ref 3** | Night forest, soldier behind tree, red-dot sight, sun/lamp flare top-right | **Lens flare/ghost and colour fringing around a small bright source**, heavy vignette, very dark overall | Bright source + dark scene = exposure/bloom reference |
| **Bodycam ref 4** | Graffiti room with a blown-out skylight, pistol | **Strong fisheye with circular black lens mask in the corners**, bright clipped ceiling (highlight clipping + bloom), fringing on text, small HUD text bottom-right | Shows the *hard circular mask* style (conflicts with "subtle") |
| **Bodycam ref 5** | Night snow forest, ragged humanoid creature at ~15–20 m lit by a muzzle flash, lantern on a porch, streaking snow | **Particle streaks** (snow motion blur), practical light (lantern) as environmental storytelling, creature barely visible → best *creature-in-darkness* reference | Hands rendered almost as pure silhouette |
| **Bodycam ref 6** | Yellowed wallpaper hallway/room with a standing figure, heavy fisheye, black letterbox bars and a circular lens boundary | Wide-angle distortion on door frames; **blown window glow on the left wall**; small dashed block artefacts along the right door edge (compression-style); warm mid-century clutter; carpet, dresser, books | The most "ordinary room turned wrong" image. Also demonstrates letterboxing |
| **Bodycam ref 7** | Dark room lit only by a flashlight/weapon light; grate window; names/status text at left | **Flashlight as an ellipse with a hard-ish edge and a clipped hotspot; almost black elsewhere**; foreground blur (out-of-focus object at left); text HUD | Shows how one light source can carry the whole image |

### 3.2 Camera-effect references — 7 images

| Image | Content | Informs |
|---|---|---|
| **cam exposure** | Dark concrete hall, a doorway fully blown to white (p95 = 1.00, 8 % of pixels >95 %), dark debris floor | Exposure adaptation + highlight clipping; light "pooling" on the floor from the opening |
| **cam sim 1** | Real police body-cam frame at night: suburban street, utility pole with transformer, white car, hedges, streetlights; lens-flare streaks from bulbs; timestamp overlay; the camera housing intrudes at the top-left | A **real** low-mounted body-camera look: wide, noisy, flares from lights, practical house lighting, an actual US suburban composition (pole, hedge, driveway). Evidence that *the camera sits low on the chest*, not at eye level |
| **cam sim 2** | Fisheye photo of a European shopping street (499×333) | Barrel distortion on architecture: vertical lines bow near the edges, centre stays straighter |
| **camera tilts** | Bodycam-style frame with Dutch tilt, circular lens mask, gloved hands/pistol, graffiti room | Camera roll during movement; circular lens mask; hands low in frame |
| **chromatic abreation** | Annotated photo showing **purple on one side and green on the other** of a high-contrast edge | What *lateral CA* looks like: opposite-colour fringes that grow toward the frame edges and appear only on high-contrast edges |
| **depth of field** | Backlit silhouette of a figure in a ruined corridor, shallow depth of field, strong vignette, peeling walls | Focus falloff on foreground walls; **silhouette-at-the-end-of-a-corridor composition = The Hollow's observing pose** |
| **dirty glass** | Close-up of peeling-paint window with reflections of trees/sun, specks and dust on glass | Window material: reflection + dirt + frame wear; also what *lens dust* specks look like |

### 3.3 Atmosphere / lighting references — 4 images

| Image | Content | Informs |
|---|---|---|
| **Atmospheric perspective** | Straight wet road with a yellow centre line vanishing into sepia fog; bare trees; two utility poles (probably machine-generated) | Fog layering: contrast and saturation fall with distance; wet-asphalt sheen along the centre; strong vanishing-point composition. Treat as tonal reference only |
| **Background silhouettes** | Real photo, abandoned brick street, power pylon and cranes dissolving in mist at the end, car and two people in mid-distance | **Layered silhouettes at the end of the street** — the exact depth cue the notes ask for; scale cues |
| **Rain and moisture** | Macro of wet asphalt, warm out-of-focus lights, glittering reflections | Wet-road micro-reflection and bokeh; also the "water on lens" look |
| **Volumetric-style dust** | Concrete stairwell, slanted light shaft through fog, sparse bright dust specks | Few particles + one soft shaft (not volumetric raymarching); cool teal grade |

### 3.4 Street / environment references — 11 images

| Image | Region/style (inferred) | Time / light | Key observations | Fit for "abandoned suburban street" |
|---|---|---|---|---|
| **W1** | Eastern-European wooden village, dirt road, plank fences, leaning poles, corrugated-metal roofs, surreal domed towers in the fog | Overcast fog, blue-grey with warm autumn foliage patches | Soft vignette baked in; very readable depth layering; mean luma 0.33 | Mood ✔ — architecture ✖ if US suburb chosen |
| **W2** | **US suburban street** (clapboard, stone-base houses, porches), bare deciduous trees, cracked wet asphalt, heaved concrete sidewalk slabs, tall dead grass | Overcast fog, warm brown grass vs grey sky | The only image that matches *"abandoned suburban street"* literally; houses sit back on lawns; yellow hydrant at the vanishing point; orange barrier at left | **Best match** (photo) |
| **W3** | Fog-bound dirt road, sagging wire between poles, broken plank fences, **a lone human silhouette ≈60 m away** | Overcast, violet-grey | The creature-observing reference: tiny dark figure centred on the vanishing point | Mood ✔✔ (creature) |
| **W4** | Third-person frame from a commercial horror game (UI text "Objective: Explore the town."; appears to be *Silent Hill 2* (2024) — **unverified**), clapboard houses with porches, rusted cars, utility poles, flashlight cone in fog | Overcast heavy fog, desaturated green-grey | Vehicle spacing, porch architecture, **how much fog is "heavy but legible"**, flashlight in fog | Architecture ✔ (US), fog ✔; do not copy its layout |
| **W5** | Figure seen from behind on a fogged road, tall pines, one pole, glowing ground fog | Overcast/dusk, blue-grey | Emotional register of "alone and being watched"; ground-fog lit from behind | Mood ✔ |
| **env imperfections 1** | Cracked concrete road in 21:9 render with a dog, grass in cracks, puddle, curb stone, litter | Bright overcast/sun | Detail density: crack network, grass tufts through cracks, curb geometry, puddle patch | Surface detail ✔; light ✖ |
| **env imperfections 2** | Real-time render of overgrown Mediterranean/Latin apartment street, mossy walls, boarded windows, tall grass, a Volkswagen van | Clear sunny sky | Material layering (moss on north faces, drainpipe, boards); "overgrowth against buildings" | Detail ✔; region/light ✖ (also a real vehicle brand) |
| **env imperfections 3** | Photo: cracked concrete path crowded by ground-cover plants and dry leaves | Dappled sun | How vegetation *encroaches inward* from edges and sheds leaves on the surface | Overgrowth rules ✔ |
| **env imperfections 4** | High-angle render of an abandoned car park: yellow bay lines, manholes, cracked asphalt, white spill stains, rubble piles, cardboard heaps, burning barrel | Dim overcast | **Decal vocabulary**: manholes, crack networks, patch repairs, debris clusters near edges, storytelling (barrel fire, chair) | Decal layout ✔ |
| **env imperfections 5** | Seamless cracked-paving material with moss in the joints | Neutral | The finish quality wanted for the *ground material* (cracks, moss, pitting) | Material target ✔ (ambientCG has comparable sets) |
| **env imperfections 6** | CG street of concrete houses with graffiti, overhead wires, lattice pylons, satellite dish, boarded windows, tyres and crates | Overcast grey | Dense street-clutter vocabulary: wires, pylons, drainpipes, balconies | Clutter ✔; architecture is not suburban |

## 4. Consolidated visual interpretation

### 4.1 What the references agree on
* **Muted, desaturated palette**; grey sky; warm brown/orange dead grass as the *only* warm accent; blue-violet shadows in fog.
* **Fog is atmospheric perspective, not a wall.** Near ground is readable; houses fade by ~40–60 m; poles/trees/pylons persist as silhouettes beyond that; the horizon is a bright, low-contrast gap. The creature is read as a small dark vertical mark against that bright gap (W3, W5, Background silhouettes).
* **Utility poles with sagging wires** are in 8 of 11 street/atmosphere references — a recurring identity element. Wires are cheap to generate procedurally.
* **Surface truth**: cracked, heaved concrete and asphalt; grass and weeds growing from cracks; leaf litter; puddles; stains; manholes; curbs that are broken or sunk; debris *clustered near edges and objects*, never evenly scattered.
* **Camera character**: wide field of view; edge darkening; fringing on bright edges; highlights that clip rather than roll off gently; low-mounted viewpoint.

### 4.2 Where they conflict (needs a decision, not a silent choice)

| # | Conflict | References involved | My proposal (not applied until you confirm) |
|---|---|---|---|
| 1 | US suburban vs Eastern-European wooden village vs Belgian brick vs Latin concrete | W2/W4/cam sim 1 vs W1/W3/W5 vs Background silhouettes vs env 2/6 | **US suburban clapboard** for architecture (matches the written brief "suburban street" and the best asset availability), graded with the **W3/W5 fog mood** |
| 2 | Day / overcast / night | env 1-2 vs W-series vs cam sim 1 | **Overcast late-afternoon/dusk with fog** as the primary look; streetlights lit; a **night preset** later |
| 3 | Hard circular lens mask + letterbox vs "subtle, optional, not constantly distorted" | Bodycam ref 4/6, camera tilts vs `VISUAL REALISM EXPANSION` §4 | Soft vignette by default; circular mask and letterbox as *optional* camera-style presets |
| 4 | Dark crushed exposure vs "don't make everything pitch black" | Bodycam ref 1/2/3/5/7 vs spec §6 | Exposure-adaptation behaviour; street target mean luma 0.25–0.40 |
| 5 | Held weapon + gloved hands vs a game with no weapon | All Bodycam refs | Visible hands holding a flashlight (proposal) — Q5 |
| 6 | Real branded vehicle (VW bus) | env 2 | Use generic, unbranded vehicles |

### 4.3 What the references do **not** cover
* No concept art, silhouette or turnaround for **THE HOLLOW**.
* No **night street lit by streetlights** except `cam sim 1` (which is a real camera frame, not a game look).
* No references for the **Valley** or **Backrooms** environments (Phase 9) and no interior references except the Bodycam ruins.
* No **UI/HUD**, typography or main-menu art references (the Bodycam HUD text is incidental).
* No **audio** references (the notes describe them in words only).
* No **first-person body/arms** reference other than the gloved arms with weapons.

## 5. Translation: reference → implementation decision

| Visual evidence | Implementation consequence | Cost class |
|---|---|---|
| Fringing at bright edges only (CA image, Bodycam 2/3) | Lateral CA in the lens pass, scaled by distance-from-centre and *by local luminance contrast*, ~0.3–0.8 px at screen edge at rest; boosted by sprint/encounter | Very cheap (in-pass) |
| Fisheye curvature, mask (Bodycam 4/6, cam sim 2) | Barrel distortion UV warp + 10–15 % render overscan; mask optional | Cheap, but overscan adds fill-rate |
| Blown windows/doorways (cam exposure, Bodycam 4/6) | GPU auto-exposure (centre-weighted) with slow dark→light and faster light→dark adaptation; tone-map shoulder that clips | Cheap |
| Flashlight ellipse with clipped hotspot (Bodycam 7) | Spot light + hotspot texture + slight beam wobble; exposure interaction | One light, optionally one shadow |
| Light shaft with sparse specks (Volumetric-style dust) | Additive cone/card with scrolling noise + ~200–500 `Points` near light sources | Cheap, overdraw-sensitive |
| Wet-road streaks and bokeh (Rain and moisture) | Analytic specular of the nearest N streetlights in the road shader + roughness puddle mask; no SSR | Cheap–moderate |
| Fog layering (Atmospheric perspective, Background silhouettes, W-series) | Exp² fog with **height falloff and sky-matched colour**, per-material aerial-perspective desaturation; distant silhouette cards/pylons | Cheap |
| Creature as tiny silhouette at the vanishing point (W3, W5) | LOD2 silhouette impostor, drawn only inside the fog band; spawn/despawn hidden by fog and obstructions | Very cheap |
| Damage vocabulary (env 1/3/4/5) | Layered ground material: base + crack decals + patch decals + puddle mask + edge-vegetation instances + debris clusters | Moderate (decal overdraw) |
| Dirty glass | Window material with roughness/dirt texture, a reflection from a cheap env map, no real transparency sorting | Cheap |
| Blocky dash artefacts on edges (Bodycam 6), horizontal bands (Bodycam 2) | Gated "compression glitch" in the lens pass, only on supernatural events | Cheap (uniform-gated) |

## 6. What I need from you (summary — details in `OPEN_QUESTIONS.md`)
* Q1 region/architecture · Q2 time/light · Q4 camera intensity and mask · Q5 what the player holds · Q6 Hollow design references.
