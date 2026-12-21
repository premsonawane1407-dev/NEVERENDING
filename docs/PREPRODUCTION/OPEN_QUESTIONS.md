# OPEN QUESTIONS — decisions that genuinely need you

> **UPDATE 2026-12-18 — ALL QUESTIONS Q1–Q16 ANSWERED.** The owner approved the plan and confirmed every decision; see **`DECISIONS.md`** (authoritative). This file is kept as the historical record of what was asked and what I recommended. Remaining *new* items are only the ⚑ interpretations listed in `DECISIONS.md` and the approvals requested in `PHASE1_PLAN.md`, `ART_DIRECTION.md` and `HOLLOW_CONCEPT.md`.

> Only questions whose answers are **not** already in your documents or reference images. For each I give my recommended default, so you can reply "accept all defaults" or override individual items.
> **Blocking = needed before Phase 1 / Phase 3 can start properly.** Everything else can wait.

## A. Blocking before Phase 1 (look and tooling)

### Q1 — Which real-world place is the street? *(blocking)*
Your references mix four regions (see `REFERENCE_IMAGE_ANALYSIS.md` §4.2) and your own notes say not to mix them.

| Option | Evidence | Asset availability |
|---|---|---|
| **A. US suburban clapboard** (porches, brick/stone bases, mailboxes, wooden utility poles, tall dead grass) | W2, W4, cam sim 1; matches "abandoned suburban street" in the brief | Good: ambientCG WoodSiding, Sketchfab CC-BY houses/mailboxes/poles |
| B. Eastern-European wooden village (plank fences, corrugated roofs, dirt road) | W1, W3, W5 | Moderate |
| C. Hybrid / deliberately ambiguous | — | Highest style-mismatch risk |

**Recommendation: A**, graded with the W3/W5 fog mood.

### Q2 — Time of day / lighting for the first street *(blocking)*
Options: **(1) Overcast late-afternoon/dusk + fog, streetlights lit** (W2/W3/W5 mood) · (2) Night with streetlight pools (cam sim 1, "Scenario B") · (3) Both, with a switch.
**Recommendation: (1) first**, night preset later. Streetlights that "switch off" (your event list) imply they start lit.

### Q3 — Reference hardware and what "playable" means *(blocking)*
Your spec asks for 60 FPS at 1080p on "designated reference hardware" but none is designated. Proposed tiers: **A** RTX 3050/4050-class dGPU (your laptop's RTX 4050) → 60 FPS target; **B** Radeon 780M-class iGPU (your laptop's iGPU) → 45 FPS floor / 60 target at reduced render-scale; **C** weak iGPU → best-effort 30 FPS.
* Do you accept these tiers? Do you have any *other* machine (older laptop, desktop) for testing?
* Is "60 FPS on integrated graphics" a hard requirement or best-effort? (Recommendation: best-effort.)

### Q4 — Camera intensity and lens style *(blocking for the Lab)*
References range from a soft vignette (W-series) to hard fisheye + circular lens mask + letterbox (Bodycam 4/6, camera tilts).
* Default preset: **Documentary** (subtle distortion, soft vignette) — OK? A second preset **Bodycam** (stronger fisheye, circular mask, letterbox) and a 0–100 % intensity slider.
* Should a **timestamp/REC overlay** exist (cam sim 1 has one)? Recommendation: optional, off by default, with no real-brand imitation.
* I will build the Camera Lab so you can pick visually; I just need to know the *range* you want explored.

### Q5 — What does the player hold, and what can they do? *(blocking for Phase 2)*
Bodycam references show gloved hands with weapons; this game has no weapon, but your spec requires a flashlight and "physical body presence".
* Visible hands holding a **flashlight** (toggle with F, **no battery** in v1)? — *recommended.*
* Full torso/shoulders now or later? — *recommend later.*
* Camera height: chest-mounted (≈1.2–1.4 m, like real bodycams) or eye-level (≈1.65 m)? — *recommend a tunable ≈1.45 m start.*
* Any extra verbs: **jump, crouch, hide, open doors, pick up items**? Your controls list has only WASD/Shift/Esc. *Recommendation: none in v1* (so "landing response" applies only to curb drops).
* Scoring: is score = survival time + distance + evaded encounters fine?

### Q6 — THE HOLLOW's identity *(blocking for Phase 4, but needed early)*
* There is **no visual reference** for the Hollow in the folder. Do you have reference art, or may I propose a concept sheet (needs either your references or an image-generation API key)?
* **Overlap risk:** "very tall, thin, long-limbed, featureless" is very close to a famous creepypasta figure; your own rule is "do not copy". Proposed differentiators (pick or add): a visibly **hollow chest/torso cavity**; an **elongated, skull-like head with a permanent tilt**; **ash-grey, skin-over-bone** look with no clothing; **asymmetric limb length**; slow **backwards-bent joint** gait while stalking. Which direction do you want?
* Is "featureless face" mandatory, or may a faint dark hollow/mouth cavity exist?

### Q7 — Asset acquisition and licences *(blocking for Phase 3; shortlist needed before Phase 1 ends)*
* Is the game ever intended to be **commercial/monetised**? (Rules out CC-BY-NC audio, changes Poly Haven API terms exposure, affects any Mixamo use.)
* Is **CC-BY with an in-game credits screen** acceptable? **Almost all realistic suburban houses, cars and poles are CC-BY** (a CC0-only filter on Sketchfab returned zero results for those). CC0-only would force stylised kits (Quaternius/Kenney) or hand-built houses.
* Login-gated downloads (Sketchfab, Freesound) can't be done by me without your account. Will **you** download the models/sounds from a shortlist I prepare (I'll give exact links + settings), or should I restrict myself to direct-download sources (Poly Haven, ambientCG, Quaternius, Kenney) plus procedural content?
* Is AI-generated sound (ElevenLabs skill; paid key) acceptable for creature sounds? *(recommendation: no, unless you want it.)*

### Q8 — Tooling I may install on your machine *(blocking for texture compression/baking)*
| Tool | Why | Recommendation |
|---|---|---|
| Node asset pipeline (`@gltf-transform/cli`, dev-only) | decimate/resize/compress models and textures without Blender | **Yes** |
| **KTX-Software `toktx`** | KTX2/Basis texture compression (VRAM and download size) | **Yes**, or accept larger/slower textures |
| **Blender (installed headless, used only by scripts; you never open it)** | real lightmap baking, better decimation, creature retargeting checks | **Optional** — without it "baked lighting" becomes approximation (IBL + AO + light pools) |
| Playwright browsers (dev-only) | automated tests/perf capture | **Yes** |

## B. Needed before Phase 3 (world design)

### Q9 — World topology and scope of exploration
* Recommended: a **linear street corridor** (infinite in both directions) with side streets that end in fog-blocked dead-ends. Alternative: an open neighbourhood grid (much higher cost, lower art quality per metre).
* **Enterable interiors in v1?** (Lighting scenario C and "a house with one light on" imply interiors, but no gameplay requires them.) *Recommendation: no interiors in v1; windows are dark/dirty, one lit window as set-piece.*
* Should the player be able to **turn around and walk back** indefinitely (so both directions stream)? *Recommendation: yes.*

## C. Can wait (defaults apply unless you object)

| # | Question | Default |
|---|---|---|
| Q10 | **Audience / hosting:** private build, itch.io-style public web, or your own site? (affects credits, content/photosensitivity warnings, headers) | Private first, static-host-ready |
| Q11 | **Death sequence intensity** and a content/photosensitivity warning at first launch | Short (≤5 s), flash-limited, with "reduce flashing" setting |
| Q12 | **Music:** none, sparse stingers, or ambient bed? | None / sparse stingers |
| Q13 | **Difficulty curve** wish: how soon should the first chase happen? | First observing ≈60–90 s, first chase ≈4–6 min |
| Q14 | **Gamepad support** | No (keyboard + mouse only) |
| Q15 | **Language** | English only |
| Q16 | **Title typography/UI look** (any fonts or mood you like) | Condensed serif/sans pair, near-black UI, no gradients |

## D. Assumptions I will make unless you tell me otherwise
1. Desktop browsers only; Chrome/Edge primary, Firefox secondary, Safari best-effort. No mobile.
2. No backend; all data local; uploaded images never leave the device.
3. WebGL2 renderer, GLSL shaders; Three.js pinned at 0.187.x; vanilla TypeScript UI; native Web Audio; custom 2-D collision (Rapier deferred).
4. Precedence of instructions: this brief > your three insist-points > THE HOLLOW and VISUAL REALISM docs > the original spec > the advisory transcript.
5. Phase order from this brief (0–9), with the creature *appearance contract* defined during Phase 4 so the PNG creature and the Hollow share the AI from day one.
6. Authored segment kit + deterministic seeded variation for the "endless" street.
7. No jump/crouch; flashlight toggle with F; no battery.

## E. What I need back (minimum to start Phase 1)
**Q1, Q2, Q3, Q4, Q7, Q8** (or "accept all recommendations"), plus approval of the plan.
