# Night mode: moonlight and blackout (2026-12-22)

Owner request: "i want to see what happens when there's no light or slight moonlight, just like resident evil games" (reference stills: a backlit silhouette in a fog-lit doorway, near-black corridors
with one lamp, a torch pool on a wall with everything else black). The default stays the overcast dusk the owner approved ("it is like late evening, which is fine").

![dusk, night, blackout](img/night_modes.jpg)
*Top to bottom: dusk (default), night (moonlight), blackout, each with the torch off and on. Same spot, same camera.*

![her in the doorway, blackout, torch on](img/night_blackout_encounter.jpg)
*Blackout with the torch: the doorway encounter, black except what the torch reaches.*

## How to switch
- **Pause menu (Esc) -> Time of day:** Overcast dusk / Night, moonlight / Blackout, no light. Applies at once, is remembered for the next visit (`localStorage` key `neverending.timeOfDay`).
- URL: `?env=night`, `?env=blackout` (and `?env=day`, the old debug preset). `?fresh` and `?env=` ignore the remembered choice, so tools and look-dev stay at dusk.
- Console: `window.__lab.app.setTimeOfDay('night')`.
- **Pause menu -> Day / night cycle** (its own control, added 2026-12-23): Off / Fast (2 min a loop) / Normal (8 min) / Slow (20 min). One loop: dusk held 30 %, fades to moonlight over 20 %, night held 30 %, fades back over 20 %.
  It runs only while you are playing (the pause menu freezes it) and is remembered (`neverending.timeCycle`); picking a Time of day turns it off. URL: `?cycle=fast|normal|slow`. Blackout is not part of the cycle: it is a power cut you choose.
  Lamps and windows dim together with the light, not one by one.

## What each mode is
| | Dusk | Night (moonlight) | Blackout |
|---|---|---|---|
| Fog / sky | grey-blue, 0.33 | cold blue, 0.02 (1/17th), faint moon halo + disc | almost nothing (0.004), no glow, no stars of light |
| Key light | 1.0 | moon 0.6, cold, casts shadows | 0.03 |
| Ambient (env) | 0.42 | 0.08 | 0.012 |
| Street lights | as built (dead / flickering ones stay so) | 50 % | **out** |
| Lit windows, porch lanterns (and their glow in the air) | on | 80 % / 50 % | **out** |
| Auto-exposure may brighten by | up to +3 EV | up to +0.8 EV | up to +0.9 EV |
| Grade | 1 | saturation x0.62 | saturation x0.5 |
| Torch beam haze | 1 | x0.22 | x0.20 |
| Torch beam half-angle | 21 deg | 21 deg | **36 deg** (wider, so the dark can be searched) |
| Torch strength | 150 cd | 150 cd | **65 cd** (the same lamp spread over a wider cone) |
| Huntress / hand ambient | 1 | 0.25 | 0.05 (lit by the torch alone) |

The rule that makes it look like those games: **the picture does not brighten to compensate**. The default auto-exposure raises a dark scene by up to +3 EV (8x), which is why the first night preset
(which existed but was never shown) looked like a blue afternoon. Night and blackout cap that at < 1 EV, so dark stays dark and the torch is what you see by.

## Where it lives
| File | What |
|---|---|
| `src/atmosphere/DayCycle.ts` | the cycle: where in the loop we are, and the blend of the dusk and night presets (`tests/unit/DayCycle.test.ts`) |
| `src/atmosphere/Presets.ts` | `night` rewritten, `blackout` added; new fields `lampLevel, windowGlow, exposureEv, maxEv, charAmbient, flashScatter, saturation, contrast, torchAngle` (dusk's are the identity values; `tests/unit/TimeOfDay.test.ts` pins them) |
| `src/world/Lab.ts` | `applyEnvironment` applies lamps (street lamp factor, porch atmosphere lights, lens materials), the house library's window / lantern glow, and publishes exposure + grade (`envExposureEv`, `envMaxEv`, `envSaturation`, `envContrast`, `onEnvironment`) |
| `src/city/HouseLibrary.ts` | `setGlow(windows, lanterns)` (the lit window cards and porch lantern materials; applies to houses built later) |
| `src/camera/AutoExposure.ts`, `src/core/Renderer.ts` | the cap on the auto exposure (`maxEv`, default 3 = unchanged) |
| `src/atmosphere/AtmosphereSystem.ts` | `flashScatter`: the torch's own air scatter scales with the time of day |
| `src/characters/CharacterLook.ts` | one shared `uCharEnv`: her cool fill and rim fade (she must not glow in the dark) |
| `src/player/ViewModel.ts`, `HandRig.ts` | the hand's ambient / key / sky follow the time of day; its warm silhouette backscatter and the torch "spill" fade when the torch is off (at dusk the look is exactly as before) |
| `src/lab/LabApp.ts`, `src/ui/PauseMenu.ts`, `src/lab/PlayMode.ts` | the switch, persistence, lens sync |
| `tools/city/nightshots.mjs`, `tools/city/envperf.mjs`, `tools/city/timeofday-e2e.mjs` | comparison stills, per-time-of-day GPU cost, the menu end-to-end check |

## Lessons (so they are not paid for twice)
- Contrast in the lens pass pivots at 0.18 in **linear** light: any boost zeroes everything under ~5 %, i.e. the whole night picture (banding on texture noise, black ring round the torch glow). Night uses desaturation only.
- Moon shafts in the ray-march (`shaft > 0`) cost 2.5 ms with p95 spikes to 23 ms for a strength of 0.06 (invisible): night has `shaft: 0`.
- The porch lanterns' air glow is a separate set of atmosphere lights (tag `porch`): the street-lamp factor did not reach them, so a "blackout" still had a warm house.

- A soft-edged spotlight is at full strength only on its axis, so widening it also adds a lot of light everywhere off axis. At 0.62 rad and 150 cd the pavement a metre from the lamp burned to white and the whole frame read as a lit set: turn it down when you widen it (`torchPower`).

## Measured (RTX 4050, 1600x900, full frame with gl.finish, spawn view)
| | torch off | torch on |
|---|---|---|
| dusk | 7.1 ms | 7.9 ms |
| night (with moon shafts, before removing them) | 8.8 | 10.4 (p95 23) |
| blackout | 7.3 | 7.3 |
Night without the shafts costs about what dusk does. (Re-measure on AC power for the record.)
Checks that pass: `timeofday-e2e` (menu choice -> preset, exposure cap, grade, saved, restored, `?fresh` and `?env=` behave), the unit tests for this work (2026-12-23; the menu check now covers the cycle, the wider torch and its strength), `atmo-switch` stress (132 configurations incl. blackout), the site encounters at night and in the blackout.

## To do
- Street lamps and windows coming on one by one as the cycle turns to night (they dim together today).
- Backlit silhouettes like the first reference (a bright fog bank behind a dark figure): the fog colour is one value for the whole sky, so a bright patch of fog in one direction needs a directional term in the fog (or a big soft light behind a doorway). Not done.
- A torch pool that is hot in the middle and falls off fast (the references' wall) rather than a flat-lit area: that is the flashlight's beam profile (`src/fx/Flashlight.ts`, which the menu session is editing) - left alone.
- Window glass is a dark card in the GLB houses; lit-window variety at night is limited to the procedural houses.
- Sound (wind, distant sounds) is the audio session's.
