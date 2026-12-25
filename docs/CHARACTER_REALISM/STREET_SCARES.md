# Street scares in New game (to-do item 3, 2026-12-25)

Between her hunts the street now does something about once a minute: she is glimpsed, a lamp dies, something moves behind you. Plan approved by the owner on 2026-12-25 ("build it as written"),
with the standing request that every behaviour, animation and mechanic be grounded in references from games, documentaries and studies. Those references, and what each one changed, are below.

## What is in
| Kind | What happens | Code |
|---|---|---|
| **peek** | a sliver of her at the corner of a house, 14-36 m away; she stares, then steps back out of sight | `SiteEncounter.ts` (from the Stage 1 demo) |
| **hide** | a shoulder beside a tree trunk; she runs when you get close | same |
| **doorway** | a still figure on a porch; she walks off round the house | same |
| **silhouette** | she stands in the road at the edge of the fog (62 m, beyond the 58 m the fog lets you see), saw hanging; when looked at or approached she steps back into the fog; if you keep coming she turns and runs | `scares/Silhouette.ts` |
| **lamp** | a lit street lamp 22-50 m ahead, that you can see, loses its arc: three dips at most, the ballast hum, a click, dark. About a minute later it strikes again, faint, and takes minutes to come back | `scares/StreetEvents.ts` |
| **door** | a door shut hard (or a loose gate knocking) at a house 14-32 m away, heard from its direction | same |
| **behind** | a twig snapping, or a scuff on gravel, 6-9 m behind you, out of view | same |
| **fog** | a fog bank drifts over the street just ahead of you: thickens over 11 s, holds 14 s, thins over 15 s | same |
| **window** | a dark window of a house 14-34 m away, facing you, has its room lit while you are not looking, and she stands in it as a dark shape against the light. Looked at for a second (or approached), she holds still 1.6 s, steps out of the frame at 0.7 m/s, and 1.4-2.8 s later the light goes off | `scares/WindowSighting.ts`, `scares/WindowHost.ts` |

In New game it is the same woman who hunts you: the hunter with the saw, engine off. She does not look frightened when she notices you (the demo's calm model did); she stares, then goes.
Her footsteps are heard only where she really is.

## Pacing (`scares/ScareDirector.ts`)
1. Only while she is away (the hunt is dormant), never paused, never on the death or "got inside" card.
2. Not before the first real meeting with her.
3. A breather after she leaves. 4. Not when she is due back within 8 s (6 on Extreme), and while one runs (and 4 s after) her return is held (`Hunt.holdReturn`).
5. A gap between any two. 6. Never the same kind twice in a row (kept across a retry), each kind its own cool-down, her appearances further apart still.
7. A quiet stretch after a few. 8. About two street events for each appearance of her. 9. Nothing within 30 m of the lit house. 10. The far-off background noises keep quiet while one plays.

| | Easy | Normal | Difficult | Extreme |
|---|---|---|---|---|
| Breather after she leaves | 20 s | 15 s | 10 s | 6 s |
| Gap between scares | 62-78 s | 38-52 s | 30-40 s | 22-28 s |
| Her appearances, at most | 1 per 3 min | 1 per 2 min | 1 per 90 s | 1 per 75 s |
| Same kind again after | 150 s | 110 s | 90 s | 75 s |
| Quiet stretch | 90 s after 2 | 70 s after 3 | 50 s after 3 | 40 s after 4 |

URL: `?scares=0` off, `?scares=now` seconds apart (for trying them), `?scares=peek,lamp` only those, seconds apart.

## References, and what each changed
**Pacing**
- *Left 4 Dead*, Valve: Mike Booth, "The AI Systems of Left 4 Dead" (2009), https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf. The AI Director's cycle is build up, sustain peak, peak fade, then **relax for 30-45 s** with threats at a minimum, and it waits for "a natural break in the action". Used for: scares only while she is away (her absence is our relax), the breather after she leaves, and the quiet stretches (40-90 s).
- *Alien: Isolation*, Creative Assembly: "Revisiting the AI of Alien: Isolation", Game Developer, https://www.gamedeveloper.com/design/revisiting-the-ai-of-alien-isolation. A director paces the alien with a "menace gauge", **cooldown timers** so it does not return too soon, and **a cap** on how often it menaces you; time "backstage" (in the vents) is the breather, and **higher difficulty shortens it**. The alien's sounds play where it really is; there are no fake-outs. Used for: the per-kind and per-appearance cool-downs, the difficulty table (shorter gaps and breathers as it gets harder), and the rule that her footsteps are only ever real.
- Habituation of the startle response: a study of heart-rate and skin-conductance responses to eight repeated acoustic startles in 75 children, https://pmc.ncbi.nlm.nih.gov/articles/PMC4238409. Skin conductance and heart-rate recovery are already significantly weaker **from the second identical startle**. Used for: never the same kind twice in a row, and long cool-downs before a kind returns.
- "Taking Slender Apart", GameDev.net, https://ehe.gamedev.net/articles/game-design/game-design-and-theory/taking-slender-apart-an-introduction-to-horror-games-r3030: the figure "always watches you from a distance", partial glimpses frighten more than full views, and "horror needs time". Used for: the far silhouette, and street events outnumbering her appearances two to one.

**Her**
- Seeing into a lit room at night: The Naked Scientists, "Ghostly windows", https://thenakedscientists.com/get-naked/experiments/ghostly-windows: glass passes most light and reflects little, so from the dark street the lit room is what you see, while from inside "the only thing you can see is the reflection". Used for: the window sighting is a lit room seen from outside with her against the light, a dark shape rather than a lit face; she cannot see you any better than you see her.
- Standing still: a study of postural sway in quiet standing, PMC, https://pmc.ncbi.nlm.nih.gov/articles/PMC8165221/: median sway frequency about 0.65 Hz, body angular velocity about 0.5 deg/s. Used for: her silhouette sways at 0.62 Hz by a few millimetres; nobody stands perfectly still, though from the street it is too small to see.
- *Resident Evil 2* (2019): director Kazunori Kadoi on Mr. X, PC Gamer, https://www.pcgamer.com/resident-evil-2s-director-talks-mr-xs-ai-scary-footsteps-and-the-dmx-mod: his footsteps are not played separately; hearing them means he is near. Used for: the noise behind you is a twig or gravel, never her footsteps, so her steps keep their meaning.
- Backward walking: a study of preferred walk-to-run transition speeds forwards and backwards, Journal of Sports Science and Medicine, https://www.jssm.org/jssm-04-446.xml-Fulltext: people change from walking to running at **1.58 m/s backwards against 1.99 m/s forwards**. Used for: the silhouette steps back slowly (0.9 m/s, the gait run backwards), and turns to run (3.6 m/s) only when you keep coming.

**The street**
- High-pressure sodium lamps at end of life, US patent 5103137, https://patents.google.com/patent/US5103137: the sodium is used up, the lamp "can no longer maintain a continuous arc", goes out and tries to restart once it has cooled. Lighting Research Center, "Lighting Answers: HID lamps", https://www.lrc.rpi.edu/programs/NLPIP/lightingAnswers/pdf/print/LAHID.pdf: HPS **restrike 0.5-1 min, warm-up 3-4 min**. Used for: the lamp does not strobe like a film prop; it wavers, goes out, relights faint after 45-65 s and takes about 3.3 min to come back.
- Mains hum: India's mains is 50 Hz, so the ballast hums at 100 Hz (the lamp sound).
- Fog: University of British Columbia, ATSC 113 "Fog", https://www.eoas.ubc.ca/courses/atsc113/flying/met_concepts/01-met_concepts/01h-fog/index.html: radiation fog "gradually get[s] thicker"; advection fog arrives as layers with sharp edges carried by the air. Used for: a bank that drifts in over 11 s, placed just ahead so you walk into it, not a wall that appears around you.
- Hearing behind you: "Audiovisual interactions in front and rear space", PMC, https://pmc.ncbi.nlm.nih.gov/articles/PMC5962672: front and back are often confused, more for low-mid sounds and for short (15 ms) bursts than 50 ms ones. Used for: the noises behind you are broadband and longer than 50 ms, placed with HRTF, so they are heard behind.
- Photosensitivity: W3C, WCAG 2.2 success criterion 2.3.1, https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html: no more than three flashes in any second. Used for: the lamp's dips (`LAMP_SPUTTER`) are checked by `worstFlashes` in the tests; with reduced flashing the lamp only fades.

## Tests
- `tests/unit/ScareDirector.test.ts` (10): ten-minute walks against her real return timings on every difficulty and 20 seeds: Normal always at least 4 (6-7 on average), every difficulty some; **no frame with a scare while she is out there**; no kind twice in a row; none before the first meeting, in the breather or when she is due; her appearances kept apart; her return held; paused, near the lit house, and a scare stopped if the hunt starts anyway. One more test couples the director to the **real hunt state machine** (Hunt.ts) on open ground with houses, with deaths and retries: no overlap, she still comes back, held at most 25 s.
- `tests/unit/StreetScares.test.ts` (10): the silhouette (placed beyond the fog, never visible at removal, backs away then runs, no jumps, leaves if never seen); the lamp (three flashes at most, chosen ahead and in view, out, restrike, warm-up, reduced flashing, lamps off); the noise behind you.
- `tools/hunt/scares-e2e.mjs`: the real streamed city in a browser, ten minutes per difficulty, stepped at 60 Hz: counts, no overlap, never placed or removed in view, never inside a solid, first-frame cost. **Not run yet**: it was written in a cloud session with no browser.

## Windows
The houses the game builds keep a list of their windows (`HouseParts.windowList`: centre, size, wall, what hangs in it, a seed). The downloaded house models have their windows painted on, so they have none and get no window sightings.

Every window of the built houses is now drawn by one glass shader (`world/WindowGlass.ts`) in place of a flat painted card:
- **A room behind the glass, with depth.** A ray from the eye is traced into a box room behind the flat pane (interior mapping), so walls, floor, ceiling, a picture, a doorway into a dark hall and one piece of backlit furniture move with parallax as you walk past. Source: Joost van Dongen, "Interior Mapping: A new technique for rendering realistic buildings" (2007/2008), described on his blog: https://joostdevblog.blogspot.com/2018/09/interior-mapping-real-rooms-without.html. The same idea fills the city windows of SimCity (2013) and is built into Unreal Engine 4 (InteriorCubemap); Marvel's Spider-Man is widely credited with it too, which Insomniac has not confirmed in detail: https://automaton-media.com/en/news/20231201-23558/. Used for: room size, sill height (0.8 m), ceiling (2.45 m) and where the window sits in the room come from each window's seed, so two copies of a house on a street do not show the same room.
- **Two kinds of light, most windows dark.** About one house in five has one lit window (as before). A lit room is a tungsten lamp at about 2700 K (warm orange) or, in about a third of them, a television at 5500-6500 K (cold blue-white), which is why TV light looks blue from the street: https://gizmodo.com/why-is-the-light-from-the-tv-always-blue-5942869. Your reference pictures 2 and 3 are the warm kind, 1 and 4 the cold kind. The television's brightness wanders and changes at a "scene cut" every 2 to 4 seconds, each change eased over a quarter second: never more than one in a second (WCAG 2.3.1), and with reduced flashing it holds steady.
- **What hangs in the window.** Sheer curtains (sometimes parted) glow when the room behind is lit and show soft folds; heavy curtains only leak light at the seam and the top; vinyl blinds glow and let light through between the slats (now and then a slat is missing); some panes are bare. Unlit sheer curtains catch a little street light and read pale grey in a black window. Your pictures 2, 3 and 4 were the guide for the glowing curtain.
- **Condensation at the bottom of the pane.** The edge of a double-glazed pane is its coldest part (about 12-15 °C at the edge against 18-19 °C in the middle, in one manufacturer-commissioned report), so it fogs there first: https://www.vienna.at/foggy-windows-despite-ventilation-why-condensation-often-forms-at-the-edge-of-the-pane/10588397. Cold rooms with a television fog most. The fog scatters the room's light, with droplets in it. Your picture 1 was the guide.
- **Glass and frame.** Reflection is about 4-5 % looking straight at the glass, and only shows where the other side is dark (The Naked Scientists, "Ghostly windows": https://thenakedscientists.com/get-naked/experiments/ghostly-windows); it rises steeply toward a glancing angle (the Fresnel equations, as in Schlick's approximation used by most game engines). Glazing bars (2 or 3 across, one or two rows per sash, or only the meeting rail), the shadow of the wall's thickness at the edges, a little dirt.
- **Light outside.** Each lit window throws a pool of light on the ground in front (an earlier glow drawn around the window was removed: it read as light painted on the wall). The pool is worked out from where the lamp is in the room and where the window is, so it has the window's shape and its bars, longer from upstairs windows, and dim when a heavy curtain is drawn. A power cut (`setGlow`) puts all of it out.
- **Cost.** The shader runs only on the pixels of window glass, plus one small card per lit window; there are no extra lights or draw calls per window (one mesh per window type per street, as before).

**The window sighting** now uses the same glass. Either she stands behind a closed sheer curtain lit from behind, and the curtain shows her as a soft shadow while the room through the folds shows her sharper (your pictures 2 and 4), or the pane is fogged over in cold light and she stands against it with both hands flat on the glass: the hands sharp and dark where they touch, light coming red through the edges of the fingers (light passes through thin skin, the reason a hand over a torch glows red), her body only a blur behind the fog (your picture 1). When she steps away, the hands come off and the prints stay in the fog, closing up over about nine seconds, as handprints in condensation do.

## Not done yet
- Nobody has seen or heard these yet: durations, distances and loudness are first guesses to tune by eye and ear.
