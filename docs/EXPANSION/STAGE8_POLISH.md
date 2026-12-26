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
