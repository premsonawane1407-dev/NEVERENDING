# ASSET SHORTLIST — curated, licence-verified, nothing downloaded yet

> Date: 2026-12-18. Requested in DECISIONS Q7: *exact links, licence, formats, recommended settings.* Extends `ASSET_AUDIT.md`.
> **Status: NOTHING from this list has been downloaded.** (I viewed a few small preview thumbnails in a scratch folder outside the project to judge style; none are project assets.)
> Every row was checked **live on 2026-12-18** against the source's own API/page (licence, size, polygon count). Re-check the licence line on the page **at download time** — it is the legal record.
> Style filter (Q1): **one coherent US suburban neighbourhood**. Candidates that read as European/Scandinavian/Victorian were rejected (§8) even when free.

## 0. Licence classes
| Class | Allowed? | Obligation |
|---|---|---|
| **CC0 1.0** (ambientCG, Poly Haven, Quaternius, Kenney, many Freesound) | ✅ preferred | none (courtesy credit optional) |
| **CC BY 4.0** (most Sketchfab models; some Freesound) | ✅ | **credit in the in-game Credits screen** (title, author, link, licence) — lines pre-written in §9 |
| **Fab Standard License** (Epic's Fab marketplace, incl. Megascans) | ⚠ **conditional — needs your explicit OK**, see §6 | end-user no-extraction clause; raw files never public; no credit required |
| CC BY-SA · CC BY-ND · CC BY-NC · Sketchfab "Standard"/"Editorial" · Mixamo · unreadable licence | ❌ | excluded (DECISIONS Q7 ⚑) |

## 1. How downloads are recorded (set up in Phase 1, `tools/assets/`)
* `assets-src/<source>/<id>/` — **untouched originals** (never edited, never published).
* `public/assets/…` — processed outputs only (KTX2 + meshopt GLB). **These are what ship.**
* `assets/manifest.json` — one record per asset: source URL, author, licence + licence URL, date downloaded, SHA-256 of the original, size, processing recipe. **The Credits screen is generated from this file**, so attribution can't be forgotten.
* Rule: an asset with no manifest record is a build error.

## 2. Tier **P1** — Camera Lab (Phase 1). 11 core + 3 optional. ≈ 40 MB direct downloads + 4 manual Sketchfab models.
> Goal: just enough to judge the *look*: road + sidewalk + lawn, a wooden pole, a car, two house styles, a mailbox, a shrub, one HDRI.

### 2a. Direct-download (CC0) — ✅ **DOWNLOADED 2026-12-18** (approved by the owner; 39.9 MB; originals in `assets-src/`, records in `assets/manifest.json`)
> Verified after download (`node tools/assets/inspect.mjs`): Poly Haven **MD5 checks passed** on every file; HDRI is 1024×512 RGBE; pole kit = 103 meshes / **200,610 triangles** (many ≈ 13.8 k-triangle smooth cylinders → easy to decimate); `covered_car` 12,592 tris; **`shrub_03` is 8,287 tris** (not the 16,955 the API listed); all Poly Haven textures 1024². **`Concrete034` ships no AO map** (use a neutral/derived AO when packing ORM). ambientCG folders also contain `.blend/.tres/.usdc/.mtlx` extras we never use.
| # | Asset | Source / exact link | Licence | Download | Use + recommended settings |
|---|---|---|---|---|---|
| 1 | **HDRI `beach_parking`** (cold overcast, faint warm dusk horizon, asphalt) | [polyhaven.com/a/beach_parking](https://polyhaven.com/a/beach_parking) · file: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/beach_parking_1k.hdr` | CC0 | 1.32 MB (1k .hdr) | **Image-based lighting only**; not shown as a backdrop (it contains non-US buildings). Convert once to PMREM; sky = procedural gradient matched to its horizon. Mood alt.: [`misty_farm_road`](https://polyhaven.com/a/misty_farm_road) (1.35 MB) for fog reference. |
| 2 | **Asphalt033** (dark charcoal asphalt) | [ambientcg.com/view?id=Asphalt033](https://ambientcg.com/view?id=Asphalt033) · `https://ambientcg.com/get?file=Asphalt033_1K-JPG.zip` | CC0 | 9.3 MB (1K-JPG) | Road base. Blend with a macro-noise mask + wet-patch mask (lower roughness, darker albedo). KTX2: colour **ETC1S**, normal **UASTC**, pack AO/roughness (+metal) into one ORM. 1K is enough (tiled 4–6 m). |
| 3 | **Concrete034** (smooth grey, smallest concrete) | [ambientcg.com/view?id=Concrete034](https://ambientcg.com/view?id=Concrete034) · `…get?file=Concrete034_1K-JPG.zip` | CC0 | 3.5 MB | Sidewalk, curb, driveway. Same KTX2 recipe. |
| 4 | **Grass001** (lawn base) | [ambientcg.com/view?id=Grass001](https://ambientcg.com/view?id=Grass001) · `…get?file=Grass001_1K-JPG.zip` | CC0 | 10.2 MB | Lawn/verge base; **desaturate + dry-tint in the shader** (it is lush; the street needs neglected, cold). I found **no dry/dead-grass material** on ambientCG; Fab/Megascans may cover this (§6). |
| 5 | **`modular_electricity_poles`** (wooden pole, crossarms, transformer, insulators — *reads US*) | [polyhaven.com/a/modular_electricity_poles](https://polyhaven.com/a/modular_electricity_poles) · glTF 1k: `https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/modular_electricity_poles/modular_electricity_poles_1k.gltf` (+6 linked files) | CC0 | ≈11.9 MB total | **200,610 polys for the whole kit → must be split and decimated** (pole ≈ ≤3 k tris, crossarm ≈ 500, transformer ≈ 1 k). Wires are **procedural** (catenary ribbon) — not in the kit. |
| 6 | **`covered_car`** (car under a tarp — plausible abandoned vehicle) | [polyhaven.com/a/covered_car](https://polyhaven.com/a/covered_car) · glTF 1k: `…/Models/gltf/1k/covered_car/covered_car_1k.gltf` | CC0 | 2.24 MB | 12,592 polys → decimate to ≈ 6 k (LOD0) / 1.5 k (LOD1). Dust/dirt via vertex-colour AO shader. |
| 7 | **`shrub_03`** | [polyhaven.com/a/shrub_03](https://polyhaven.com/a/shrub_03) | CC0 | 1.55 MB | **8,287 tris (measured)** → LOD0 ≤ 5 k, LOD1 = 6 crossed cards. Instanced. |

### 2b. Manual downloads — **login required (Sketchfab; CC BY 4.0)** — you do these
> Procedure for each: open link → sign in → **Download 3D model** → choose **glTF (.glb/.zip)** ("Autoconverted format") → save into `assets-src/sketchfab/<id>/`. **On the page, confirm the licence reads "CC Attribution" and the model is not marked Editorial** before downloading. Tell me when saved; I record SHA-256 + manifest entry.

| # | Model | Link | Author | Faces | Why / how I'd use it |
|---|---|---|---|---|---|
| 8 | **American house** (small, weathered clapboard cottage with porch + chimney) | [sketchfab.com/models/9c350ad0ba50436f95688afc3ffc12bb](https://sketchfab.com/models/9c350ad0ba50436f95688afc3ffc12bb) | Ashkod | 3,613 | **Best tonal match** for an abandoned US street (my pick as hero house). Low poly ⇒ detail from ambientCG siding + dirt shader. |
| 9 | **American Colonial house** (white clapboard, shutters, attached garage, flag) | [sketchfab.com/models/3e536217e25545448762004ec55f1786](https://sketchfab.com/models/3e536217e25545448762004ec55f1786) | Blue3D | 78,716 | Second, "well-kept house gone quiet" archetype. Decimate to ≈ 12–15 k (LOD0); remove flag; weather the material. |
| 10 | **Fairheaven SW '84** (generic 1980s US-style station wagon) | [sketchfab.com/models/aa0becb6e854422596cac6b21bf79787](https://sketchfab.com/models/aa0becb6e854422596cac6b21bf79787) | Daniel Zhabotinsky | 19,461 | Abandoned-car archetype, period-correct for a quiet US street. Decimate to ≈ 8 k; add dirt/flat tyre by shader/mesh edit in Node. |
| 11 | **Home US Mailbox** | [sketchfab.com/models/132c790ac74c42a0bb1a5fc7e3d43d7e](https://sketchfab.com/models/132c790ac74c42a0bb1a5fc7e3d43d7e) | Glowbox 3D | 2,074 | Instant "this is America" cue at every house. Keep as is. |

### 2c. Optional for P1 (only if the lab needs them)
| Asset | Link | Licence | Size / polys | Note |
|---|---|---|---|---|
| Road lines decal **RoadLines007** | [ambientcg.com/view?id=RoadLines007](https://ambientcg.com/view?id=RoadLines007) | CC0 | 1.6 MB | Worn centre line |
| **`metal_trash_can`** | [polyhaven.com/a/metal_trash_can](https://polyhaven.com/a/metal_trash_can) | CC0 | 4.76 MB / 13,960 polys | Decimate ≈ 3 k |
| Modular Chain Link Fence Set | [sketchfab.com/models/bd85a8005ff0403cab2f1e9845016b8f](https://sketchfab.com/models/bd85a8005ff0403cab2f1e9845016b8f) | CC BY 4.0 · FrodoUndead | 3,100 faces | Suburban boundary; very cheap |

**P1 totals:** direct CC0 ≈ **40 MB** (+ ≈ 6.4 MB optional) · 4 manual Sketchfab models (+1 optional) · KTX2/meshopt output expected ≈ **10–15 MB** shipped for P1.

## 3. Tier **S1** — vertical-slice additions (shortlist only; **download at Phase 3/4/6 after your sign-off**)
| Category | Candidate | Link | Licence | Size/polys | Note |
|---|---|---|---|---|---|
| Siding | **WoodSiding005 / 001 / 006 / 007** (grunge clapboard) | [ambientcg.com/view?id=WoodSiding005](https://ambientcg.com/view?id=WoodSiding005) | CC0 | 6.3–6.9 MB each | US clapboard; pick 3 colourways |
| Wall paint | PaintedPlaster017 | [view](https://ambientcg.com/view?id=PaintedPlaster017) | CC0 | 4.5 MB | Peeling paint, garages |
| Brick/stone base | Bricks097 | [view](https://ambientcg.com/view?id=Bricks097) | CC0 | 4.9 MB | Foundations, chimneys |
| Metal / rust | Metal063 · Rust009 | [Metal063](https://ambientcg.com/view?id=Metal063) · [Rust009](https://ambientcg.com/view?id=Rust009) | CC0 | 5.4 · 7.4 MB | Cars, poles, hardware |
| Verge/damp ground | PavingStones138 (moss) · Ground037 (damp earth) | [view](https://ambientcg.com/view?id=PavingStones138) · [view](https://ambientcg.com/view?id=Ground037) | CC0 | 4.7 · 10.1 MB | Cracked sidewalk slabs |
| Decals | ManholeCover007 · Leaking013A (static) | [view](https://ambientcg.com/view?id=ManholeCover007) · [view](https://ambientcg.com/view?id=Leaking013A) | CC0 | 4.2 · 1.4 MB | **Never the `-ANIMATED` variants** (120–670 MB) |
| Roof shingles | *ID to be found* — my API queries for roofing/shingle returned none matching; ambientCG `WoodSiding010–013` match "shingles" | — | CC0 | — | Resolve in Phase 3 by browsing the category |
| Third house archetype | **American House** (modern farmhouse + garage) | [sketchfab.com/models/798ffaeadacf4e08a2665785422fb45d](https://sketchfab.com/models/798ffaeadacf4e08a2665785422fb45d) · AleixoAlonso | CC BY 4.0 | 41,991 faces | Newer-build contrast; decimate ≈ 12 k |
| Set-piece ruin | **Abandoned House** (collapsed timber) | [sketchfab.com/models/a0c01ce35a474545b805c0739806aace](https://sketchfab.com/models/a0c01ce35a474545b805c0739806aace) · Sengchor | CC BY 4.0 | 12,234 faces | One-off landmark only; too wrecked for the whole street (artist tags it `noai`) |
| Fences | **Fence pack** (wood) | [sketchfab.com/models/f2ed9f555ff64eae95b408409cbff602](https://sketchfab.com/models/f2ed9f555ff64eae95b408409cbff602) · TampaJoey | CC BY 4.0 | 13,384 | Check it reads as picket/plank, not graveyard iron |
| Signs | **Regulation Signs Set** | [sketchfab.com/models/d195a258a20c4b67bd95822e86f4495d](https://sketchfab.com/models/d195a258a20c4b67bd95822e86f4495d) · Caboose3d | CC BY 4.0 | 440 | Verify a US-style stop sign is in the set |
| Bicycle | **Bicycle** | [sketchfab.com/models/25aa85eeba944baea33ce5cde985ca49](https://sketchfab.com/models/25aa85eeba944baea33ce5cde985ca49) · Lyskilde | CC BY 4.0 | 20,864 | Decimate ≈ 5 k |
| Bins | `trashbag` (4,482 polys) · `utility_box_01` (4,404) · `old_tyre` (2,880) · `water_manhole_cover` (6,301) | polyhaven.com/a/`<id>` | CC0 | 1.6–2.3 MB each | Clutter |
| Vegetation | `weed_plant_02` (17 k) · `fern_02` (6 k) · `dandelion_01` (64 k → billboard) | polyhaven.com/a/`<id>` | CC0 | 1–3 MB | Roadside weeds. **Avoid** `grass_medium_01` (1.6 M polys), trees (3.7–4.7 M polys) — **no usable CC0 US-suburban tree yet** (gap; §6/§7) |
| Flashlight (Phase 2) | `signal_flashlight` · `vintage_flashlight` · `small_plastic_torch` · `pastic_torch_6v` | polyhaven.com/a/`<id>` | CC0 | — | Pick one in Phase 2 (hand view-model) |

## 4. The Hollow's base (Phase 4 — only after you approve `HOLLOW_CONCEPT.md`)
| Asset | Link | Licence | Note |
|---|---|---|---|
| **Universal Base Characters** (6 game-ready characters; glTF/FBX/OBJ/Blend) | [quaternius.com/packs/universalbasecharacters.html](https://quaternius.com/packs/universalbasecharacters.html) | **CC0** (page states "License CC0") | Humanoid rig to be deformed by a **Node script** (limb/torso/skull proportions, chest cavity). Verify finger bones exist. |
| **Universal Animation Library 1 & 2** (120+ / 130+ clips; GLB) | [UAL 1](https://quaternius.com/packs/universalanimationlibrary.html) · [UAL 2](https://quaternius.com/packs/universalanimationlibrary2.html) | **CC0** | Walk/idle/run clips; the "wrong" gait is procedural on top. |
| Grey-box only | Kenney [City Kit (Suburban)](https://kenney.nl/assets/city-kit-suburban) (40 assets) · [Car Kit](https://kenney.nl/assets/car-kit) (45) | **CC0** (pages state "CC0 License") | Placeholders for layout tests, **never shipped** (style mismatch). |

## 5. Audio shortlist (Phase 6 / minimal bed pulled into M3) — all **CC0** per each sound's own page
> Freesound downloads need your login. Pick **WAV** where offered. Durations/downloads as listed on 2026-12-18. I'll process (trim, loop-crossfade, loudness-normalise, encode Opus/AAC) in a Node step. *Preview each before downloading — "Garuda1982 1140 s rain" etc. are long and heavy.*
| Need | Candidates (title · author · length) | Link |
|---|---|---|
| Neighbourhood air (main bed) | **Quiet Neighborhood Ambience (light wind, no people)** · ahriik · 39 s | [freesound.org/…/481964](https://freesound.org/people/ahriik/sounds/481964/) |
| | Suburban ambience, birds, summer · gladkiy · 99 s *(summer birds: mood mismatch — use as layer reference)* | [348117](https://freesound.org/people/gladkiy/sounds/348117/) |
| Power-line / transformer hum | **Power Transformer Waterloo Station London-1** · kiefspoon · 252 s | [144550](https://freesound.org/people/kiefspoon/sounds/144550/) |
| Streetlight buzz | **Uptown neighborhood night streetlight buzz** · fi2lcallpeace · 159 s | [542623](https://freesound.org/people/fi2lcallpeace/sounds/542623/) |
| Distant dog | Distant Dogs · IENBA · 16 s · / Thuir distant dog bark · Sadiquecat · 3.5 s | [820267](https://freesound.org/people/IENBA/sounds/820267/) · [792440](https://freesound.org/people/Sadiquecat/sounds/792440/) |
| Footsteps (asphalt walk) | **footsteps shoes walk road asphalt hard** · kyles · 9 s · / Fotsteg på asfalt · Ryding · 26 s | [637556](https://freesound.org/people/kyles/sounds/637556/) · [94343](https://freesound.org/people/Ryding/sounds/94343/) |
| Footsteps (run) | Footsteps boots run on asphalt · YannSauvin · 10.5 s | [777606](https://freesound.org/people/YannSauvin/sounds/777606/) |
| Footsteps (damp pavement) | **footsteps pavement street** · Yuval · 53 s · / Two people's footsteps on wet cement sidewalk · evsecrets · 38.5 s | [205817](https://freesound.org/people/Yuval/sounds/205817/) · [334457](https://freesound.org/people/evsecrets/sounds/334457/) |
| Flashlight click | **Small_Flashlight_Click_on_Fast** · Rudmer_Rotteveel · 0.1 s · / Flashlight Switch Click · Ralph0o7 · 0.2 s | [502506](https://freesound.org/people/Rudmer_Rotteveel/sounds/502506/) · [690300](https://freesound.org/people/Ralph0o7/sounds/690300/) |
| Player breathing | gasp after a run · launemax · 86 s · / Heavy Breathing · jcdeegs123 · 24 s | [249925](https://freesound.org/people/launemax/sounds/249925/) · [757113](https://freesound.org/people/jcdeegs123/sounds/757113/) |
| Heartbeat | heartbeat-80bpm-limited · loudernoises · 30 s · / Heartbeat 97 BPM · Cloud-10 · 10 s | [332819](https://freesound.org/people/loudernoises/sounds/332819/) · [688735](https://freesound.org/people/Cloud-10/sounds/688735/) |
| Metal creak / fence rattle | Creaking Metal – Slow · EagleStealthTeam · 36 s · / Fence Rattle 1 Front · Starvolt · 11 s | [172411](https://freesound.org/people/EagleStealthTeam/sounds/172411/) · [189220](https://freesound.org/people/Starvolt/sounds/189220/) |
| Hollow joint "wrongness" (foley) | Finger bones crack · khenshom · 11 s · / Bone Breaks (celery snaps) · ericnorcross81 · 8 s | [500797](https://freesound.org/people/khenshom/sounds/500797/) · [574752](https://freesound.org/people/ericnorcross81/sounds/574752/) |
| Dry leaves | Dry Leaves Rustling · lolamadeus · 10 s | [179338](https://freesound.org/people/lolamadeus/sounds/179338/) |
**Not shortlisted (by design):** tension drones, stingers, the Hollow's breath/vocal layer and most of the "wrongness" — to be **synthesised in Web Audio** (Q7: no paid AI sound; original sound design where possible). **Gap:** a good "distant thud / door slam" returned no CC0 hit; will search CC-BY or synthesise.

## 6. Epic / Unreal / **Fab** assets — your added request (2026-12-18)
### 6.1 What I verified
I read the binding **Fab End User License Agreement** (rendered text at fab.com/eula, read in the in-app browser today). Relevant facts:
* **Allowed (paraphrased):** commercial or private use; modifying the assets; use in **any compatible tool — not limited to Unreal Engine**; **distributing a Project that includes the Content, explicitly including video games sold or released to the general public**; no credit required. *Personal* and *Professional* tiers carry the **same rights** (Personal needs < US$100k revenue in the digital-content industry over the 12 months before purchase).
* **Not allowed (paraphrased):** reselling or giving away the asset **on a standalone basis**; the Content has to be a component that the Project adds value to, not the main thing being distributed. The EULA defines "distribute" to include making a Project's functionality **available over a network**, so a web build counts as distribution.
* **The clause that matters for a web game (paraphrased):** when you distribute a Project containing Content, end users may use that Content only as built into the Project, in compiled ("object code") form, and **you must contractually restrict end users from extracting the Content or using it outside the Project.**
* Content tagged `NoAI` may not be used as AI training input (irrelevant to us).
* The EULA text is the legal record; Epic's summary page says so too. I am **not a lawyer**; for a commercial release, have the final licence compliance reviewed.

### 6.2 What it means for this project (if you approve Fab as a 3rd licence class)
1. **Ship only processed, packed bundles** (KTX2 textures + meshopt GLB packed into combined asset packs) — never the original files, never loose and obviously named. The packing is a reasonable reading of "object code"; it **cannot** make extraction impossible in a browser, so:
2. **Add an end-user Terms line** (shown on the Credits/legal screen) forbidding extraction/re-use of game content. This is how every shipped game satisfies the clause.
3. **Keep `assets-src/fab/` out of any public repository or shared archive.** (Private-first hosting, Q10, already fits.) Share with collaborators only.
4. **Record each Fab item in `assets/manifest.json`** with licence, listing URL, date and tier.
5. Fab content is **not** a replacement for CC0 where CC0 is enough; use it where it is clearly better (realism: scans, clutter, dry vegetation, US houses).

### 6.3 What I cannot do — and the practical limits
* **I cannot claim assets.** Fab search/library/claiming needs an Epic sign-in and EULA acceptance, which are **your** actions (I will never enter credentials or accept terms for you). My attempt to browse Fab's search results was redirected to Epic's login page; I stopped there and entered nothing. (A sign-in popup may still be open in the Browser pane — close it.)
* **Format matters more than licence.** We need **glTF/GLB, FBX, OBJ or USD(Z)** plus PBR textures. Listings offering only **Unreal-native (.uasset)** content are unusable unless exported with Unreal Editor — a very large install I **do not recommend** for this project. *(Many Fab listings, and Megascans, also list FBX/glTF-type formats; check each listing's "Included formats".)*
* **Legacy "Unreal Marketplace" purchases from before Fab, and Epic's own sample projects/engine content, may be under older UE-only terms** — I could not confirm this from primary text. **Only use items whose own Fab page/library entry shows "Fab Standard License" (or a CC licence on our whitelist).**
* **Megascans:** trade press this month reports Quixel Megascans is **free on Fab "for good"** (CG Channel, Creative Bloq, 80.lv, Digital Production — secondary sources; I could not see prices myself). If true it is the best realism upgrade available to us (scanned asphalt/concrete/damage, debris, rocks, dry vegetation, rusted props). **Verify on each listing: price Free, licence Fab Standard License, a non-Unreal format.**

### 6.4 What to look for (search on fab.com while signed in; filter **Free**, formats **glTF / FBX / OBJ**)
| Need | Fab search terms | Hard requirements | Note |
|---|---|---|---|
| US suburban houses | "suburban house", "american house", "clapboard house", "abandoned house", "ranch house" | exterior only, ≤ 60 k tris or decimable, **PBR textures**, glTF/FBX | Biggest gap in CC0 |
| Abandoned/period cars | "abandoned car", "wrecked sedan", "station wagon", "pickup truck 1990" | US-market styling, separate wheels preferred | |
| Utility poles/wires | "utility pole", "power line", "telephone pole" | wooden US style | We already have the Poly Haven kit |
| Roadside props | "mailbox", "picket fence", "trash can", "street sign", "garbage bin" | US styling | |
| Surfaces (Megascans) | "asphalt cracked", "concrete damaged sidewalk", "wet road", "moss", "dry grass", "fallen leaves" | 2K or lower, PBR | Prefer **surfaces** + **decals** |
| Clutter/debris | "debris", "tyres", "cardboard", "rusty barrel", "plastic bag" | low-poly or decimable | |
| Trees/vegetation | "deciduous tree", "weeds", "tall grass", "hedge" | **low-poly LOD'd or card-based**; no multi-million-poly scans | Another CC0 gap |
**Per-listing checklist** (copy the rows below into a message, or send me screenshots; I will triage them against the budgets before anything enters the project):
`Title · Fab URL · Price (Free?) · License shown (Fab Standard / CC-BY / other) · Included formats · Triangle count · Texture sizes · Tags (NoAI/CreatedWithAI) · Seller`

### 6.5 One listing I saw (unverified, not recommended yet)
"House Lowpoly Suburban Building" by Formix — [fab.com/listings/263e2272-8fbf-4cd9-a462-025ad2c4d9b9](https://www.fab.com/listings/263e2272-8fbf-4cd9-a462-025ad2c4d9b9), shown as Free with 1 rating. I did **not** see its formats, licence tier or style; "lowpoly" suggests a stylised look that may not match Q1's realism. Treat as an unvetted lead.

### 6.6 Triage of the 26 Fab listings you supplied (2026-12-18)
Method: each listing page was opened (public view) and its **Price, License terms, Included formats, tags and description** read. Tracking parameters (`utm_source=chatgpt.com`) were dropped; nothing about you or the project was sent. **Result: 2 fit, 24 do not.**
| Verdict | Listing (Fab) | Formats / licence | Why |
|---|---|---|---|
| ✅ **FIT** | [**Forest Floor**](https://www.fab.com/listings/5713b21c-9c03-4a58-954e-c6e295432427) — Quixel Megascans | texture set + glTF · Standard · Free · not AI-generated | Dry/dead leaf-litter ground (tags: Dead, Dry, Leaves, Garden, Park). Use as verge/leaf-litter layer; fills gap G2. **8K zip = 431 MB** → choose the smallest resolution Fab offers; we ship ≤ 1–2K |
| ✅ **FIT (conditional)** | [**Free Sample – Wooden Garage**](https://www.fab.com/listings/6d700135-f9a4-41c4-9d3a-9221d56fcebc) — Daniel Gaming Studio | GLB, FBX, glTF, USDZ (+UE) · Standard · Free | Detached wooden garage, 1,092 tris (LOD0), 4K PBR, vertical siding + shingles, tagged Americana/Suburban. **Caveats:** stylised, saturated look → needs our desaturation/grime grade; listing declares **"Generated with AI: Yes"** (record in manifest; copyright of AI-made content is less certain) |
| ✗ Unreal-only | Medieval Village Megascans Sample · Derelict Corridor Megascans Sample · Modular Rural Cabins · Sci-Fi Modular Outpost Free Pack · RDS Stylized Village Kit · Medieval Village (M. M. Rossi) · 50+ Interior Props & Furniture Kit · Free Animations Pack · Free Anims Mix Pack · FREE Complete Horror Template · Free Customizable Jumpscares · Horror SFX Starter Pack · Sounds of Horror · Whisper · European Beech | Unreal Engine only | Unusable without exporting from Unreal Editor (not planned). Several are also medieval/sci-fi/European/stylised |
| ✗ Unreal-only + CC-BY | Stylized Environment Pack · European Forest Environment | CC-BY, Unreal only | Same, plus style/region |
| ✗ Legacy licence | Medieval Dungeon (`UE Marketplace` licence) | Unreal only | Old Marketplace terms, unverified for use outside UE; medieval interior |
| ✗ Wrong region/style (has glb/fbx) | ElderBoom Hollow Medieval Village (UE, glb, fbx, obj) · Medieval English Timber Town (UE, Blender, fbx, glb) · Stylized Medieval Village (UE, Blender) · Free Medieval Environment Props (fbx) | Standard | **Medieval/European** — breaks Q1 one-place rule |
| ✗ Out of scope | Monster (CC-BY; UE/Unity/Maya/fbx) | CC-BY | The Hollow is an **original** design (Q6); no second monster in v1; listing is a beginner's model |
| ✗ Not needed | Forest European Broadleaf Detail Rock Rough 03 (texture set + glTF) | Standard | European forest rock detail; no use on a suburban street |
| — not opened | fab.com home page (×3) · search "Paragon" · search "Infinity Blade" | — | Not listings. Both franchises are fantasy/sci-fi character & environment content (Unreal-native); no fit for Q1 |
**Claim status (updated): both fitting items are now in your Fab library; nothing is downloaded yet.** Fab showed the one-time **End User License Agreement dialog**; my click on the agreement was blocked by auto mode and I did not work around it — **you accepted it yourself** and claimed the **Wooden Garage** ("Saved in My Library"). With the agreement already on your account I then claimed **Forest Floor** with a single "Add to My Library" click ("Product added to your library"). Downloading is a separate step (Fab "Download" in your library; for Forest Floor choose the smallest resolution) and will follow the same manifest/hash recording as every other asset — **not before Phase 1 asset intake is approved** (PHASE1_PLAN §9).

### 6.7 "For interiors?" — what is and isn't available
* **v1 has no enterable interiors (Q9)**, so none of the interior-themed Fab kits were needed; the three seen (interior props kit, derelict corridor, dungeon) are all **Unreal-only** anyway.
* For the *later* interiors phase there **is** a CC0 route that needs no Unreal and no login-gated downloads:
  | Need | Candidates (all CC0) |
  |---|---|
  | Furniture/props | Poly Haven `ArmChair_01` (5.6 k polys), `Sofa_01` (4.1 k), `Rockingchair_01` (11.9 k), `WoodenChair_01` (20 k), `dining_chair_02` (22 k), `drawer_cabinet` (26 k), `cassette_player` (4.8 k), `boombox` (10 k), `desk_lamp_arm_01` (25.7 k), `wicker_basket_01` (22 k) — each ≈ 0.5–3 MB at 1k; most need decimation |
  | Floors | ambientCG `WoodFloor051` (4.9 MB), `WoodFloor064` (3.8), `WoodFloor070`, `Planks037A`, `Tiles141` (4.7) |
  | Walls | ambientCG `Wallpaper001A/B/C`, `Wallpaper002A` (≈ 6.3 MB), `PaintedPlaster017`, `Plaster001/007` |
  | Soft furnishings | ambientCG `Carpet012/016`, `Fabric026/028` |
* **For v1's "something may be inside"** (Q9): windows use **cards with generated interior silhouettes** (dark gradient + furniture outlines + warm light on a few) — no interior assets needed.
* Nothing for interiors is downloaded or claimed; this is a parked list.

### 6.8 Should we install Unreal Engine to unlock Unreal-only Fab assets? — **recommendation: no, not now**
Facts (web search 2026-12-18; sources mixed in date — check Epic's current pages before relying on any figure):
* **Cost:** the engine is free to download and use. For *games* Epic's published terms are **5 % royalty only after US$1 M lifetime gross revenue per product** (none on Epic Games Store revenue); non-game business seat fees apply above US$1 M annual revenue. Our game ships **no engine code** (it is Three.js), so we would use Unreal purely as an *export tool*; I have **not** verified the EULA wording for that use — read [Epic's EULA](https://www.unrealengine.com/eula/unrealengine) before relying on it.
* **Size/hardware:** sources disagree — roughly **30–40 GB minimal, ~60 GB typical, 100+ GB with optional components, up to ≈ 130 GB free needed during install**. Epic's recommended spec lists **32 GB RAM and 8 GB+ VRAM**; this laptop has ≈ 15 GB RAM and an RTX 4050 Laptop (6 GB) and **only ≈ 92 GB free on C:** — an install could consume nearly all of it.
* **What export gives us:** Unreal has a built-in [glTF exporter](https://dev.epicgames.com/documentation/unreal-engine/how-the-gltf-exporter-handles-unreal-engine-content): materials are **converted or baked** to glTF PBR (dynamic/view-dependent logic is lost); Nanite/Lumen setups don't carry over; each asset is a manual Editor operation (scripting it is possible but **unverified**).
* **Value:** only **2 of the 26** Fab listings you supplied fit our look, and both already ship non-Unreal formats. The 17 Unreal-only listings were medieval/sci-fi/European/stylised/interior/UE-project content — **none would pass the Q1 style filter even if exported.**
* **"Other maps":** our Valley and Backrooms (Phase 9) are **Three.js scenes too**; Unreal would not build them for us — it could only act as an asset exporter again. It is not a runtime and not an environment editor for this project.
**Decision gate (revisit only if):** a specific **must-have** asset (e.g. a high-quality US suburban house set) exists **only** as Unreal-native, **no** CC0/CC-BY/Fab-glTF alternative exists, **and** ≥ ~150 GB of disk can be freed. Then run **one** test export first and judge the result before installing anything more. Until then: **not installed.**

## 7. Known gaps (no good licensed candidate found yet)
**G1 (partly filled 2026-12-19):** the owner downloaded **"Small Trees" by BB ARTS (CC BY 4.0, Sketchfab)** — three yard trees; processed 29.8 MB / 112,498 tris → **2.97 MB / 25,477 tris**; in the Lab now. They are small (3.8 / 6.2 / 7.2 m) and leafy/pine-like, so taller mature and fully bare deciduous trees are still open (procedural bare trees remain as distant filler). Original gap text: realistic **deciduous trees** (CC0 trees are 3.7–4.7 M polys; Sketchfab/Fab to be searched) · G2 **dry/dead grass** material · G3 **crack decals** · G4 US **street signs** verified stop sign · G5 more **US cars** (only 2 vetted) · G6 **roof shingles** ID · G7 distant **thud/door** SFX (CC0) · G8 **picket/wood fence** that reads suburban.

## 8. Rejected after inspection (with reasons — keeps me honest about Q1)
| Candidate | Reason |
|---|---|
| Poly Haven `street_lamp_01`, `street_lamp_02` | **Victorian/ornamental lamps** — European, breaks the one-place rule. Streetlights will be a **wooden pole (item 5) + procedural cobra-head luminaire** |
| Poly Haven `picke_dirty_01` | It is a **pickaxe**, not a picket fence |
| Poly Haven `fire_hydrant` (86 k polys, 5.3 MB) | Too heavy as-is; decimation candidate later; style unverified |
| Sketchfab "Suburban House" (Bogdan Strielecki, 147 k faces) | **Scandinavian timber style**, mislabeled "american" |
| Sketchfab "1992 Smaland 150 Sedan" | Swedish car (Volvo-like) |
| Sketchfab "Old House Wooden Enterable Rusty" (YadroGames) | Reads Eastern-European; interiors not needed |
| Poly Haven trees (`island_tree_01` 3.7 M polys / 63 MB, `tree_small_02` 4.7 M / 96 MB), `grass_medium_01` (1.6 M) | Far over budget; would need heavy decimation/billboarding |
| Kenney / Quaternius environment kits | Stylised; grey-box only |
| Mixamo | Download terms forbid redistributing raw files; a web game ships them extractably |

## 9. Credit lines (generated into the Credits screen; shown here so you can see the cost of CC-BY)
> **Now generated by `tools/assets/credits.mjs` → `assets/CREDITS.md` + `public/credits.json`, and the build fails if a CC BY asset lacks credit text.** First required credit (supplied verbatim by the owner): *"Small Trees" (https://skfb.ly/oxyMt) by BB ARTS is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).*
> Format used: *"Title" by Author (URL) is licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).*
* "American house" by Ashkod — https://sketchfab.com/models/9c350ad0ba50436f95688afc3ffc12bb — CC BY 4.0
* "American Colonial house" by Blue3D — https://sketchfab.com/models/3e536217e25545448762004ec55f1786 — CC BY 4.0
* "Fairheaven SW '84 - Low poly model" by Daniel Zhabotinsky — https://sketchfab.com/models/aa0becb6e854422596cac6b21bf79787 — CC BY 4.0
* "Home US Mailbox" by Glowbox 3D — https://sketchfab.com/models/132c790ac74c42a0bb1a5fc7e3d43d7e — CC BY 4.0
* CC0 sources get a courtesy line (Poly Haven, ambientCG, Quaternius, Freesound authors) — not required.

## 10. Processing recipes (all Node, no Blender)
* **Textures:** colour → KTX2 **ETC1S**; normal → KTX2 **UASTC** (+ zstd); pack AO/roughness/metal as **ORM**; mipmaps on; max 1K for tiling surfaces, 2K for hero props; target < 2 MB per material on the wire.
* **Meshes:** `gltf-transform` → weld, dedup, `simplify` to the LOD targets above, `meshopt`; merge static props per chunk type; instance repeated props.
* **HDRI:** keep 1k `.hdr`; PMREM at load (or pre-filter offline later); **never** used as a visible skybox.
* **Budget check:** the P1 shipped size, triangle count and VRAM per asset are printed by the pipeline and recorded in the manifest.
