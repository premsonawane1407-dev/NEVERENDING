# Stage 1 site encounters: wall peek, hiding behind a tree, a dark doorway (2026-12-22)

Three more ways for the Huntress to be *there* before the player is sure she is. They run next to the walk-up sighting ([SIGHTING_DEMO.md](SIGHTING_DEMO.md)),
share its model, its stage and its pacing, and follow the same rules from the Stage 1 spec: she is never placed where the player could see her appear, she never teleports,
and she is removed only when the **world** hides her (not because a timer ran out, not because the player looked away).

![peek, hide, doorway](img/site_encounters.jpg)
*Top to bottom: peek (house corner, seen through foliage at ~27 m), hide (behind a street tree, a sliver beside the trunk), doorway (on the porch, then walking off it). Columns: first seen, noticed, leaving. Crops of the real game, 3x.*

## How to run it
Same URLs as the sighting (`?sighting`, `?sighting=hunter|chainsaw|crying`), nothing extra to switch on: the director starts whichever encounter is due.

| URL option | Effect |
|---|---|
| `&only=walk` | the old walk-up sighting only (what `tools/characters/sighting-e2e.mjs` uses) |
| `&only=peek,hide,doorway` | the site encounters only (any subset) |
| console: `window.__lab.app.sighting.site.trigger('peek' \| 'hide' \| 'doorway')` | force one now |

## What each one does
| Kind | Where she is | What the player sees |
|---|---|---|
| **peek** | at a house / garage / wall **corner**, 0.36 m off the face, at the offset where the player's sight line just grazes the corner (1-2 of 5 body samples exposed) | a sliver of a person at the edge of a building |
| **hide** | behind a **tree** trunk (ring r+0.34 m, 1-3 of 5 samples exposed) | a shoulder / leg beside the trunk |
| **doorway** | on a house's **front step**, 1 m from the facade, facing the street | a figure standing in the dark of a door |

Common flow: **shown** (placed out of view; waits) -> **noticed** (the player comes within 11 m peek / 9 m hide / 8 m doorway while she is visible, *or* keeps his view on her for 1.6 s inside 10 degrees)
-> she holds still looking at him (peek 1.0 s, hide 0.35 s, doorway 1.9 s), afraid -> **retreat**: a step back / brisk walk / run (by kind) along a route planned to a spot the world hides
-> **removed** when no part of her (5 samples across her width) can be seen, 0.6 s after, and either >= 8 m away or after 5 s fully hidden. Nothing in the world can see her: no fade, no pop.

Planner: one straight leg to a hidden spot (3..19 m) with 0.2 m clearance either side; else two legs round a corner; else any clear way away; else a sideways way out when cornered. She walks off a
porch deck and through the foundation planting (bushes are not obstacles for her; the porch box would otherwise read as a wall in every direction). It replans every 0.8 s while she can still be seen.

Pacing: the walk-up and the site encounters **never run together** (each one's `blocked()` is the other's `busy`), and when either ends the other starts a fresh cooldown (40 s / 50 m for the sites, 30 s / 40 m
for the walk-up in the demo settings). Sites are not reused within 8 m of the last four, and the same kind does not run twice in a row when another is available.

## Where it lives
| File | Role |
|---|---|
| `src/characters/encounter/SiteEncounter.ts` | pure state machine (no three.js): site finders `peekSites` / `hideSites` / `doorwaySites`, `exposure`, `seenBy`, `exposedAny`, the planner, `SiteEncounter` |
| `src/characters/encounter/SightingHost.ts` | the director: builds the site host from the game (collision, ground, stage), runs both from one `onFrame` hook, `?only=` |
| `src/characters/encounter/Sighting.ts` | gets `blocked()`, `busy`, `rest()` |
| `tests/unit/SiteEncounter.test.ts` | 7 tests on a real `CollisionWorld`: sites are partially exposed and face the player, per-kind sequence, never moves > 6 cm a frame, removed only while hidden, cooldown |
| `tools/characters/site-e2e.mjs` | headless Edge, real streamed city: `--spots 6 --kinds peek,hide,doorway [--shots]`, `--director --minutes 8` |

## Measured (2026-12-22, dGPU Edge, six streets near the origin)
- `site-e2e`: sites found on 4/6 streets (peek), 3/6 (hide), 5/6 (doorway); **0** of the placements were in view; largest per-frame move **0.050 m**; feet within 0.35 m of the ground; **every encounter completed**;
  she was removed only while nothing could see her; 11/12 noticed the player who walked up; console clean.
- `--director --minutes 8`: 4 walk-up + 7 site encounters, **0 frames** with both active, console clean.
- `sighting-e2e --spots 3` (walk-up, with the director in place): all checks pass.

## Not done, and why
- **A window sighting.** The streamed city does not expose window positions (windows are painted into the GLB houses, and the glass is a dark card), so there is nothing to place a figure behind.
  Doing it properly needs per-house window sockets (or a gap in the GLBs) and an interior card, which is a world task, not a character one. Left for a follow-up.
- **Lighting at the site.** A doorway at night in fog is dark; she is visible mostly through the flashlight and the beam haze. The character look pass ([LIGHTING_AND_MATERIALS.md](LIGHTING_AND_MATERIALS.md)) is tuned for the dusk street.
- **Sound.** None yet (a door, a footstep, a held breath); the audio code belongs to the menu session.
