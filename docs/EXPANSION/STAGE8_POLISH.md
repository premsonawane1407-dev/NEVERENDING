# Stage 8: polish and frame rate (2026-12-26)

The owner's targets (to-do of 24 December, item 5): 60 frames a second on the RTX 4050 and at least 45 on the Radeon 780M. The budgets set
then: about 250 draw calls and 6 ms of processor time a frame. On 22 December the average frame time met both targets, but the draw-call
budget (600 to 700 against 250) and the processor budget (10 to 12 ms against 6) were missed, and the integrated chip still stuttered.

## Where it stands now (counted, not timed)
Counted with `node tools/perf/drawcalls.mjs` on the city at night, High preset, after stages 1 to 7. These are draw calls, which mean the
same on any machine. Timings need the owner's own machines (`tools/perf/play-perf.mjs --gpu dgpu|igpu`).

| Where | Draw calls | Triangles |
| --- | --- | --- |
| The street at the start | 761 | 1.96 M |
| Inside her house | 751 | 1.79 M |
| Inside Marlowe's | 1,232 | 3.21 M |
| Inside place D | 749 | 1.57 M |

What draws, on the street (calls, by what they belong to):
* Each street's own pieces (houses, fences, the props of its lots), one set per street seen: about 170.
* The sun's shadow pass for the same: about 105.
* The woods between the streets, one set per 48 m square, broadleaf, collection trees and pines: about 130.
* The trees along the streets: about 60.
* Bins and other props, each street's own instanced set, and their shadows: about 60.

The stages added little: rain is 1 call, the story's pieces a few, the furnished house the player is in 30 to 75.
Marlowe's is high mostly because the restaurant stands where more streets and woods are in view.

## What would bring it down, in order of what it saves
1. **One instanced set per kind across neighbouring streets and woods squares**, not one per street or square. A 3 by 3 block of squares
   would draw each kind of tree, prop and bin once. This could save about 250 calls on the street, and is the change that matters.
2. **Small props cast no sun shadow beyond about 25 m** (bins, mailboxes, tufts). Their shadows are a few pixels there at night. This could
   save 30 to 60 calls.
3. **Furniture merged per house and material** for pieces that are not opened, moved, thrown or hidden in. This could save 20 to 40 calls
   indoors.

Each needs timing on the owner's two machines before and after, because draw calls are only part of the processor time. The integrated
chip's stutter in particular has to be found where it happens (the to-do's "tell me where it stutters, and whether on power or battery").

## The first cut, done (2026-12-26)
Cut 1 above, and the houses with it. Nothing new is drawn and nothing is drawn less: `tools/perf/batch-shots.mjs` renders twelve views
(the street four ways, the woods, Marlowe's, and the street again after going 450 m off and back, by day and by night) with the batching on and with `?batch=0` (the old way) and the pictures
are the same to the pixel.
* **Trees, shrubs, ground cover, bins and lot props** (`src/city/TreeLod.ts`, `TreePool`): every street's and woods square's instances of
  one model and material go into one InstancedMesh for the whole town. To keep the triangles drawn the same, each instance is tested
  against the view on the processor whenever the camera moves or turns (a sphere from the model's own bounds), and kept within 26 m
  whatever the view, since its shadow can fall into it. Standing still costs nothing. This is how instanced vegetation is usually culled when
  one call draws a whole kind (Unity's and Unreal's foliage systems cull per instance or per cluster, not per object).
* **Houses** (`src/city/CityBatch.ts`): each opaque material's house meshes from every street go into one BatchedMesh (three.js, drawn
  with `WEBGL_multi_draw`), which still culls each street's piece against the view and each shadow cascade. A street that goes away frees
  its space for the next of the same size or smaller, so walking the town does not grow the buffers or upload them again
  (`tools/perf/batch-walk.mjs` goes three times round a square of about 450 m and checks this). New pieces are copied in a little at a time, like the
  streamer's other uploads.
* The pool and the batch are switched off with `?batch=0`, so the owner can time both on the same build.

| Where | Before | After |
| --- | --- | --- |
| The street at the start | 761 | 444 |
| Inside her house | 751 | 487 |
| Inside Marlowe's | 1,232 | 745 |
| Inside place D | 749 | 422 |
| In the woods | 1,350 | 400 to 750 |

What is left on the street: each street's other pieces (fences, paths, mailboxes, the downloaded houses) about 130 and their shadows about 80,
the ground squares 21, the road pieces 33, the lamps and poles about 45. Cuts 2 and 3 still apply. Whether this brings the processor time
under 6 ms, and whether the integrated chip still stutters, can only be timed on the owner's machines.

### What to time on the two laptops
On each of the RTX 4050 and the Radeon 780M, plugged in and then on battery, with `tools/perf/play-perf.mjs --gpu dgpu|igpu` and once
with `?batch=0` added to compare:
1. The night street at the start, standing and walking.
2. A sprint along the street and a chase with her.
3. Inside Marlowe's, looking out of the windows.
4. The woods, walking through them.
5. Heavy rain (`?rain=heavy`) on the street.
For each: the average and the worst frames, and any place it stutters.
