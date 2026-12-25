# Stage 1: doors, walk-in houses, using things (2026-12-25)

## What it does
* About a third of the procedural houses in tidy streets and well over half in neglected ones can be walked into (`src/world/interiors/access.ts`, a pure function of the lot's key on its own random stream, so the city's layout did not move). Of those, the front door or the back door may be locked, never both. Every other house's front door can be tried: it is locked.
* A walk-in house is built hollow (`House.ts` `buildHouse(spec, { hollow })`): real walls with the doorways and ground-floor windows cut out (`shell.ts`), plaster inside in each room's own colour, interior walls with doorways and wide cased openings, casings, skirting boards, a floor of oak strips (tiles in the kitchen and bath), a ceiling, window glass, and a front and back door. Upstairs (colonial) is not built yet.
* Doors (`Door.ts`) swing on their hinges, stop against anyone in their way, latch with a click, can be slammed, and rattle when locked. Their collision follows the leaf. They block sight like walls (`TALL` now includes `door`).
* The feet stand on the floor and the doorstep (`src/gameplay/Floors.ts`), and footsteps know the surface (`wood`, `tile`).
* One small prompt (`src/ui/InteractPrompt.ts`): the key and a verb, only for the thing in reach that is faced. **F** from behind the shoulder, **E** in first person (where F is the torch).
* Every door noise is also a world sound event with position, loudness, radius, duration, time and fade (`src/gameplay/SoundEvents.ts`) for her hearing in stage 3.
* What the player changes is kept by stable ids (`WorldState.ts`): a door left open is still open when the street streams back in.
* Light indoors: the sky's light reaches inside only through the windows (`daylight.ts`, baked per vertex, scales the indirect light only), the street haze is cleared indoors (an atmosphere zone per house), and the characters lose most of the sky's light while the camera is indoors.

## References
* House plans. Virginia Savage McAlester, *A Field Guide to American Houses* (Knopf, 2nd ed. 2013): the centre-hall plan of the Colonial and Colonial Revival house, the one-storey ranch with living room by the entry and bedrooms down a hall, the bungalow whose door opens into the living room. Wikipedia "Ranch-style house", "Bungalow", "Colonial Revival architecture".
* Doors. International Residential Code R311.2 (an egress door at least 32 in clear by 78 in); US stock doors: interior 30 to 32 in by 80 in, 1 3/8 in thick, exterior 36 in, 1 3/4 in. The six-panel "colonial" door is the commonest American pattern.
* Using things. Resident Evil 7 and Resident Evil Village show a small prompt only when an item or door is in reach and in view; Alan Wake 2 likewise with a short verb; Silent Hill 2 (2024): doors open on the interact button and a locked one says so in a short line.
* Daylight indoors. CIBSE Lighting Guide 10 *Daylighting: a guide for designers* and BRE 209 *Site layout planning for daylight and sunlight*: the daylight factor of a side-lit room falls from several per cent at the window to under one per cent 4 to 6 m back.
* Door sounds. Andy Farnell, *Designing Sound* (MIT Press 2010), chapters on creaking doors (stick-slip friction exciting the panel's resonances) and latches. Sound falls about 6 dB per doubling of distance (inverse-square law); a timber stud wall is about STC 33 to 35 (Wikipedia "Sound transmission class").

## Tests
* `tests/unit/Interiors.test.ts`: every room reachable from the front door, rooms fill the inside, plans agree with the houses, doorways open and outer walls closed, windows walk like walls but do not block sight, doors open in about a second to 95 degrees, latch, slam, rattle when locked, stop against a body, access is deterministic, floors, sound events, picking what is faced, what is remembered, daylight falls off.
* `node tools/city/house-shots.mjs [out] [--env night]` (with `E2E_SOFTWARE=1` on a machine with no GPU): finds the nearest walk-in house, uses its door, walks in, looks round, shuts and opens an inner door, pushes against the back wall, tries a locked door. Pictures of the first run: `/mnt/project-files/neverending/screens/expansion/stage1*/`.

## Not in this stage
Furniture and props inside (Poly Haven CC0 models next), upstairs and stairs, her opening doors (stage 3), slamming on a held button (stage 4), recorded door sounds (stage 5), the downloaded-model houses stay shut.


## Furniture (stage 1b)
41 Poly Haven models (CC0), listed in `tools/assets/furniture.json`, processed by `tools/assets/furniture.mjs` (triangle budget per piece,
1k or smaller textures, meshopt) into `public/assets/models/furniture/`. `src/world/interiors/furnish.ts` lays out each room; `Furnisher.ts`
streams them in within 32 m and out beyond 44 m.

Layout rules and where they come from:
* Coffee table about 45 cm (18 in) in front of the sofa; at least 90 cm (36 in) clear round a dining table; television about 2 m from the
  seats; seats 1 to 3 m apart (Apartment Therapy, "Dimensions to follow: proper furniture spacing basics",
  https://www.apartmenttherapy.com/dimensions-to-follow-proper-furniture-spacing-basics-149156; Homes & Gardens, "A guide to living room
  clearances", https://www.homesandgardens.com/interior-design/living-rooms/a-guide-to-living-room-clearances-measurements-and-spacing).
* Nothing in a doorway or a door's swing, nothing tall under a window, big pieces backed against walls (the same guides; door swing from the
  plan's door widths).
* Neglect: missing, pushed and knocked-over pieces and rubbish, as in the Resident Evil 7 Baker house (see `RE_REFERENCES.md`).

Realism check against the existing street (owner's rule that new assets match the game): every piece gets fog, grime and the street's colour
grade (`FURNITURE_GRADE`, after `city/GlbGrade`'s PACK_GRADE), and `tools/city/asset-match.mjs` sets furniture beside the tarped car and bins
to compare them in the same light. The first comparison found the scans too clean (a white chair glowing, a varnished table shining) and that
copied materials had lost their fog (three's `Material.clone()` does not copy `onBeforeCompile`); both fixed.

## Interior surfaces (stage 1b)
Photo-scanned ambientCG sets (CC0) replace the shader-drawn floor, walls, ceiling and tile, through the same KTX2 path as the street's asphalt
(`tools/assets/interior-tex.mjs`): WoodFloor041 (worn softwood strip, 9 cm boards), Tiles012 (black and white 12 in marble checker),
PaintedPlaster017 (walls, tinted per room), Plaster001 (ceilings). Scale and brightness are set from the photos (`ISURF` in
`src/city/HouseLibrary.ts`); the shader still lays the water stains, mould, scuffs, dust and cracks over them.
