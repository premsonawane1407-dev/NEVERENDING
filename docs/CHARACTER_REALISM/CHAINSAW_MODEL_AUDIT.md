# Chainsaw model audit (Phase 1 of the independent-weapon spec)

2026-12-23. Inspected: the source export `assets from user/horror character/the Huntress/holding chainsaw/huntress with chainsaw , character 2.glb` and the game build `public/assets/characters/huntress_chainsaw.glb`. Both folders are git-ignored; the source file was not modified.

## What is in the files

| | Source export | Game build |
|---|---|---|
| Meshes / primitives | 1 / 1 | 3 levels of detail, 1 primitive each |
| Materials | 1, shared by body, hands, dress, hair and saw | 1 |
| Textures | 3 at 4096 x 4096 | 3 at 2048 x 2048 |
| Triangles | 1,493,998 | 23,782 / 5,980 / 1,456 |
| Connected pieces | **1** | 1, plus two specks of 6 and 2 triangles |
| Skeleton | none | 36 bones, added by `tools/characters/rig.mjs` |
| Animation clips | none | none (all movement is procedural) |
| Finger bones | none | none; `LeftHand` and `RightHand` only |
| Saw parts (housing, handles, bar, chain) | not separate; the chain teeth are modelled and painted into the one surface | same; the saw moves on one bone, `Chainsaw` |
| Holding pose | the modelled pose is the only grip | same |

## Can the saw be separated?

**No, not reliably.** The saw, both hands, the right thigh and hip side of the dress are one continuous surface.

- Cutting it out by the rig's weights is possible mechanically, but the result is not a usable saw: the faces hidden behind her hands and body were never generated, so it would have holes, and the hands would be left as open stumps wrapped around missing handles.
- The hands have no finger bones, so they cannot be re-gripped onto another saw.
- Moving nodes about in three.js cannot help: there is only one node and one mesh.

So the spec's Phase 2 (saw as its own GLB attached to a hand bone) needs **two new assets**: her with empty hands, and the saw on its own.

## What was done on the current model (no new assets needed)

| Problem | Fix | Where |
|---|---|---|
| The rig had put the right arm bones about 10 cm in front of her arm, so much of it was bound to the torso; the left elbow was 5 cm in | joints measured again from renders, model rebuilt | `tools/characters/rigs/chainsaw.fit.json` |
| The saw's rear handle and housing counted as skirt | boxes where only the saw can be, and nothing behind her | same file, `rig.mjs` |
| Skirt hem, elbow and hand scraps counted as saw or arm, and were dragged along | cleaned at load | `src/hunt/splitWelds.ts` |
| Triangles joining saw or arm to dress stretched into sheets | given to one side at load | same |
| Arms were rigid when the saw moved | the saw is posed, both arms follow by two-bone IK with the grip kept exactly | `src/hunt/sawPose.ts` |
| The chain could not run | real links round the measured bar, a smear at speed, exhaust | `src/hunt/SawFx.ts` |

Limits that remain on this model:

- Where the saw and arms lay against the dress there is no dress underneath. With the saw raised you can see small ragged gaps at the right hip and a few slivers at the waist.
- Both hands stay on the saw at all times. She cannot let go to pull the cord, gesture or grab.
- The painted chain stays still under the moving links.
- Fingers do not move.

## Recommended Phase 2 assets

From the reference sheet you made (front and back views with empty hands, plus separate saw views):

1. **Her, no saw.** Full body, relaxed A-pose, arms well clear of the body (30 to 45 degrees), fingers spread and visible, legs slightly apart, hair off the shoulders if possible. Give the generator the front, back and face images. The side view on the sheet still holds the saw: make a new one without it, or leave it out.
2. **The saw alone.** Both side views, bar level, nothing touching it. Ask for a single weapon object with no hands.
3. Export both as GLB and put them in `assets from user/horror character/the Huntress/`.

The hunt behaviour, sound and camera work do not depend on the model and carry over unchanged. The posing code takes its grip points from the rig, so it moves to a separate saw by changing where those points come from.
