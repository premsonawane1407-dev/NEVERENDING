# THE HOLLOW — CONCEPT SHEET (proposal for your approval)

> **Update 2026-12-26: built.** The owner asked for the model and for him in the game; he is made by code from the CC0 MakeHuman base mesh to the numbers below and hunts in the street. How, what changed from this sheet and the references: [`../CHARACTER_REALISM/HOLLOW_MODEL.md`](../CHARACTER_REALISM/HOLLOW_MODEL.md).
>
> Original status: **proposal; no 3-D model has been created or acquired** (DECISIONS Q6 + condition 7). Approving this sheet is the gate before any Hollow mesh work in Phase 4.
> Companion drawing: [`HOLLOW_CONCEPT_SCHEMATIC.svg`](HOLLOW_CONCEPT_SCHEMATIC.svg) — front + side proportion schematic drawn **to scale from the table below** (a *schematic*, not final art; the generator uses the same numbers).
> Everything here is **original design intent from your Q6 brief**. Numbers are **proposals** to be judged on screen.

## 1. One-sentence identity
A 2.65 m ash-grey figure whose body is **almost** human but built wrong in a way the eye cannot immediately name: a hollowed chest, a skull that doesn't sit on its neck, arms of different lengths, joints that bend the wrong way — and a way of moving that feels *physically incorrect* rather than monstrous.

## 2. The five mandatory traits (your list) and how each is built
| # | Trait (Q6) | Design | Where it lives technically |
|---|---|---|---|
| 1 | **Visibly recessed / hollow chest cavity** | Oval recess ≈ 0.26 m tall × 0.14 m wide × 0.10 m deep, centred just below the clavicle line; ribs arch around it; interior matte near-black, **no glow, not see-through** | Mesh edit by Node script (vertex displacement in a masked region) + dark inner material |
| 2 | **Slight asymmetry** | Left arm 1.75 m vs right 1.62 m (≈ 8 % longer); left stride ≈ 12 % longer; shoulders ~1.5 cm uneven | Bone-length scaling in the rig (Node script) + gait parameters |
| 3 | **Unnatural joint angles** | Elbows rest ≈ 10–20° hyperextended, knees ≈ 8–12° reversed (see side view) | Rest-pose offsets + IK-free pose layers on top of library clips |
| 4 | **Head subtly misaligned with neck** | Permanent ≈ 15° roll, ≈ 6–10° forward pitch; neck enters the skull ≈ 3 cm off-centre and ≈ 8° rotated | Head bone offset + neck-to-skull mesh seam |
| 5 | **Movement that is physically wrong** | See §5: irregular step timing, head stabilised against the body, no counter-rotation, burst-pulsed hunting speed | Procedural layers over library walk/run clips |

## 3. Proportions (single source of truth for model, collider and schematic)
| Part | Value | Note |
|---|---|---|
| Total height | **2.65 m** | inside your 2.5–2.8 m range; tunable ± 0.15 m |
| Head (skull) | 0.38 m long, ≈ 0.15 m wide | elongated, skull-like; a normal head is ≈ 0.23 m |
| Neck | 0.20 m, ≈ 0.07 m thick | thin; reads as fragile against the length of the body |
| Shoulder width | 0.34 m | **narrow** (an ordinary 2.65 m body would be ≈ 0.6 m) |
| Torso (shoulder → pelvis) | 0.70 m | chest depth ≈ 0.16 m |
| Thigh / shin | 0.68 m / 0.69 m (legs 1.37 m ≈ 52 % of height) | long shins |
| Arm — left / right | 1.75 m / 1.62 m (upper 0.72/0.68 · fore 0.71/0.66 · hand 0.32/0.28) | fingertips hang ≈ 0.30 m / 0.43 m above the ground |
| Fingers | ≈ 0.28–0.32 m, three-to-five visible long digits | the elongated fingers from Q6 |
| Collision capsule | radius **0.35 m**, height **2.6 m** | **lives in `LocomotionProfile`, not in the mesh** (DECISIONS §9) |

## 4. Surface, face, and what it must NOT have
* **Skin:** ash-grey, desaturated, **dry and matte** (roughness ≈ 0.7–0.8), skin-over-bone: slightly lighter on bone ridges (clavicle, knuckles, skull), darker in hollows; subtle uneven tone and dust; **no veins, no wetness, no gore**. Starting albedo ≈ sRGB (125–130, 122–127, 118–122) — to be judged under the street's light, since fog and grade will shift it.
* **Face:** mostly featureless; **one very subtle dark recess** on the lower face; **no recognisable mouth, no eyes, no glow, no teeth.**
* **No clothing.** No tendrils, no suit, no weapons, no horns, no extra limbs.
* **Silhouette test:** at 80 m in fog it must read as *a tall thin vertical mark with a tilted head* (W3/W5 references). The LOD2 impostor is that silhouette.
* **Differentiation from existing characters (Q6: do not copy Slender Man or others):** grey skin-over-bone instead of pale/suited; a **cavity in the torso**; **asymmetry and reversed joints** instead of uniform tallness; a head **misaligned** with the neck; **no teleporting/static-statue gimmick as the core** — the pause is a rare tell (§5). Before final approval I will check the finished silhouette side-by-side against your named reference and other widely-known tall-thin figures and report the overlap honestly.

## 5. Behaviour and animation language (animation is cosmetic; AI/collision are separate — DECISIONS §9)
| State (Q6) | Look and feel | Proposed tunables *(Phase 4 spec will own them)* |
|---|---|---|
| **Observing** | Completely still. Occasionally the head slowly tilts a few degrees and settles. Finger curls rarely. | Head tilt every 6–15 s (randomised), 4–8°, 0.6–1.2 s settle |
| **Stalking** | Slow, testing steps, **irregular cadence** (step duration ±35 %), left stride longer, torso does not counter-rotate, **the head stays locked on the player while the body sways beneath it** | 0.9–1.3 m/s |
| **Hunting** | Leans forward 25–35°, arms trail, **speed arrives in bursts** (2–3 Hz pulses) rather than smoothly, asymmetrical stride | 3–4 m/s base with bursts |
| **Attack** | Sudden: the long arm reaches first, the last ≈ 3 m close in ≈ 0.25 s, then the capture sequence (≤ ≈ 5 s, reduced-flashing option) | sequence design in Phase 7 |
| **The Unnatural Pause** | While *observed* (view cone + line of sight) it may stop; small head movements; resumes when the player looks away. **Cooldown 20–40 s randomised, a random chance to skip an eligible moment, duration capped, never during Chase** | exact numbers in `CREATURE_AI_SPECIFICATION.md` |
**One design risk to decide (⚑ gameplay):** if a pause can last as long as the player keeps staring, staring becomes a permanent safe state. Proposal: a **hard duration cap (≈ 2–6 s)** after which the Hollow *breaks the pause* by shifting to Hunting if still observed within ≈ 12 m. This keeps the pause unpredictable and prevents stare-lock.

## 6. Sound identity (sparse, no roar)
No vocalisation and no breath. The Hollow is announced by **absence and foley**: dry bone/joint clicks (CC0 foley candidates in `ASSET_SHORTLIST` §5), a faint wrongly-timed footfall, and **ambient dropouts** (the power-line hum or dog stops when it is near). Layers are synthesised in Web Audio where possible (Q7: no paid AI sound).

## 7. How it will be built without Blender (Phase 4, after approval)
1. **Base:** Quaternius *Universal Base Characters* (CC0) humanoid + *Universal Animation Library* clips (CC0). *Check first:* finger bones exist.
2. **Node deformation script** (`@gltf-transform` + custom code, reproducible, no DCC app): scale limb chains, thin the torso, elongate the skull, offset the head, carve the chest cavity (vertex displacement in a masked region + dark inner material), apply the asymmetry.
3. **Skin:** procedural ash-grey albedo/roughness (shader noise + bone-ridge mask) — no downloaded skin textures needed.
4. **LODs:** LOD0 ≤ ≈ 15 k tris, LOD1 ≈ 4–6 k, LOD2 = runtime-generated silhouette impostor.
5. **Spike first (risk retirement):** stretched-rig artefacts (non-uniform bone scale) and "fearful, not silly" motion with few clips are the two real risks; the spike decides if a purchased/CC-BY creature base is needed instead (would be proposed to you first).
6. **The uploaded-image creature** replaces *appearance only* and inherits this brain/locomotion/audio (DECISIONS §9 rule 5).

## 8. What I need from you
1. **Approve, adjust or reject** the five traits and the proportions (use the schematic).
2. **Stare-lock rule (§5):** cap the pause and escalate — yes / no / different.
3. **Head-tilt direction:** fixed to the creature's right (as drawn) or randomly flipped per spawn?
4. **Chest cavity:** opaque dark recess (proposed) or a darker "see-through" suggestion? (see-through adds cost and reads less physical)
5. **References:** do you have any art/photos of the *mood* you want (not to copy)? I can also compare my final silhouette against them.
6. **Concept art beyond a schematic:** a painted concept sheet would need an image-generation API key (not set up) or your own commissioned art; I do **not** recommend it before the Camera Lab. Say if you want it anyway.
