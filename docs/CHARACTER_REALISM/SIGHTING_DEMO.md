# Stage 1 sighting demo (2026-12-22)

The first time the Huntress is in the game as something that **moves and reacts**, not a statue. Opt-in only (`?sighting`), so the default game is unchanged.
Spec it implements: `assets from user/horror character/the Huntress/1.txt` - Stage 1 "THE SIGHTING" ("her purpose is to create uncertainty, not attack the player"),
the "distant road crossing / building crossing" encounters and the disappearance rules ("prefer physical disappearance for stages 1 and 2", "do not visibly teleport",
"do not remove a visible character merely because a random timer expired").

> More encounters now share this director: a wall peek, hiding behind a tree and a dark doorway ([SITE_ENCOUNTERS.md](SITE_ENCOUNTERS.md)). `&only=walk` runs just this one.

## How to run it
Edge or Chrome (the Claude built-in pane cannot capture the mouse), dev server running (`npm run dev`):

| URL | What you see |
|---|---|
| `http://localhost:5173/?sighting` | Stage 1: the calm, natural-human model |
| `http://localhost:5173/?sighting=hunter` | the same encounter with the hunter model (hunched gait) |
| `http://localhost:5173/?sighting=chainsaw` | with the chainsaw model (saw carried, torso-only motion) |

Click **PLAY (walk the street)**, then **Play**, and walk along the street (WASD, mouse). About three seconds after you have walked six metres she appears in the fog far ahead
(`window.__lab.app.sighting.trigger()` in the console forces it now). The models are git-ignored, so this works on this machine only.

## What happens
1. **Waiting** - until you have walked 6 m and 3 s have passed (first time); afterwards 30 s and 40 m (rare in the real game, this is the demo setting).
2. **Appears** - on the *far* sidewalk, 64 m down the street in your direction of travel, at a spot you cannot see (the fog is ~76 % opaque at 60 m, and the check also requires out-of-view
   or behind a solid). She is never placed where you could see her pop in. The lane to you must be free of poles / mailboxes / trees.
3. **Approaches** - walks toward you at 0.95 m/s with the full-body gait (0.43 m step, arm swing, pelvis/shoulder counter-rotation, lean), looking where she is going, calm. The hunter and chainsaw limp, and their pace wanders by up to about 13 %.
4. **Notices** - when you are closer than 21 m and can see her, *or* when you keep your view on her (within 9 deg of her, under 42 m) for one second. She stops, turns toward you, and her
   head follows you; the calm model switches to the frightened "distressed" style (heavy breath, trembling). She stares for 2.4 s.
5. **Runs** - turns and runs (3.8 m/s, run gait) along a route planned so that it ends **behind a house, wall or tree as seen from your position**; if no such route is reachable,
   via a gap between houses, or back along her sidewalk into the fog.
6. **Gone** - removed *only* after the **world** has hidden her for 0.6 s and she is at least 8 m from you: a house / garage / wall / tree between you and her, or beyond the 58 m fog reach.
   Looking away does not count (a player who turns his back does not make her vanish). No fade, no teleport. Her last place stays empty.
   The escape route is planned for where you will be in ~3 s (you keep walking), re-planned up to ten times, 0.5 s apart, if she is still exposed when she gets there.

## Code
* `src/characters/encounter/Sighting.ts` - the state machine; knows nothing of three.js; talks to the game through `SightingHost`.
* `src/characters/encounter/SightingHost.ts` - binds it to the player, camera frustum, the streamed city (street frame, ground height, solids through `CollisionWorld.raycast`) and the
  character stage (`setPose`, `animator.speed` for the gait, style, gaze).
* `src/physics/Collision2D.ts` - `raycast(..., only?)` got an optional tag filter so a fence or a mailbox does not block line of sight.
* `src/characters/CharacterStage.ts` - `setPose`, `gaze`.
* `src/lab/LabApp.ts` - one line: `?sighting` creates the director.
* Tests: `tests/unit/Sighting.test.ts` (14, fake world: when she appears, never in view, walking pace, notice rules, watch time, flee plans, removal only out of sight, no teleport, never through
  a house, cooldown, off switch); `tools/characters/sighting-e2e.mjs` (the real city, see below).

## What was measured (real city, headless Edge, RTX 4050, `node tools/characters/sighting-e2e.mjs`)
Six streets near the origin (every other one with the player walking toward her, the rest standing still), whole encounter simulated at 60 Hz through the real frame hooks:
* started on all six; she appeared 62-65 m away, never in view; walking player: she notices at ~18 s, a standing player at ~47 s (she is slower than you)
* largest move in one frame 5.0 cm (the running stride): no teleport; never inside a house, wall, fence, tree, car, bush, prop, pole or mailbox (0 violations while walking or running)
* removed 17-36 m from the player, always with the world hiding her (checked independently of the director's own test); escape routes: single run to a hidden spot 4 of 6, via a gap 1, down
  the street / free 1; planning 0.7-22 ms (one-off, at the moment she turns to run)
* never stood still in the open for more than 0.2 s while running away (before the planner fixes it was 20 s on one street: it judged "hidden" from where the player was, not where he would be,
  and gave up re-planning after four frames)
* **first frame after she appears: 664 ms without the character warm-up, 13 ms with it** (`?nocharwarm` turns it off for A/B). Her shaders are compiled at load for all three levels of detail
* console clean. The same checks on the hunter and the chainsaw models (3 streets each, `--model hunter|chainsaw`): all passed, first frame after she appears 9-31 ms. Also unchanged by this work: `tools/city/city-e2e.mjs` 6/6, `tools/perf/play-e2e.mjs` 37/37
Unit tests: 16 (`tests/unit/Sighting.test.ts`); the whole suite is 200 tests in 20 files; tsc and `npm run build` clean.
Images: `img/sighting_encounter.jpg` (what the player sees: nothing at 52 m, a thin figure at 30 m, staring, running, leaving the view) and `img/sighting_closeups_gait.jpg` (nine close-ups: walking at
16 / 13 / 10 m, turning, staring, running at 0.5 / 1 / 1.6 / 2.4 s).

## Limits of this demo (honest list)
* **It is one encounter, not the Stage 1 library**: no wall peek, object hiding, dark doorway, window sighting; no random timing or progression system; no Stage 2 crying or Stage 3 hunt.
* **No sound** (no footsteps, breathing, crying): there is no audio system yet (Phase 6).
* **No collision between her and the player**: you can walk through her; she is a visual only.
* **She keeps to straight segments**: a route is straight legs (single or via one gap), not a path-finder; if nothing is reachable she runs along the street into the fog. If something blocks her in the
  middle of a run she stops and re-plans (up to four times); in the worst case she stands visible until you look away. Not seen in the tests, but not impossible in an odd corner of the city.
* **Foot sliding on turns**: she turns in place (no stepping turn) before running, and the gait is speed-driven rather than path-driven, so a fast turn can look like a pivot.
* **She looks pale and flat in the street** (see the close-ups): the character materials and lighting pass is still to do.
* **She leaves your view when she passes you** (she walks the far sidewalk, 9 m across): at 21 m she is ~25 degrees off your line of sight, and she is outside the view by ~12 m. Intended: she notices you before that.
* **A standing player waits ~47 s** for her to arrive (she walks 0.95 m/s from 64 m); walking toward her it takes ~18 s.
* Keys 1/2/3 (look-dev) still work and would move her while the demo runs; not guarded.
* The demo overrides nothing in the default game; it does not persist across reloads.
