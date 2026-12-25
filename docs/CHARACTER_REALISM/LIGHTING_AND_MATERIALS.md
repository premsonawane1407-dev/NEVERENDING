# Character lighting and materials

Presentation only: `src/characters/CharacterLook.ts` rewrites the character material's shader. It does not touch the street's lights, the flashlight or the atmosphere. Off switch for A/B: `?nocharlook`.

## What was wrong (measured on stills, `tools/characters/litshots.mjs`)

| Distance | Torch on | Torch off |
|---|---|---|
| 1.1 to 1.6 m | face and chest clip to white-pink, shading gone | readable but flat |
| 2.5 to 4 m | dress, hair and skin pale pink / blond, washed out | near-black, no form against the fog |
| below the waist | shins fall into the beam's falloff and go black | black |

Causes, in order of size:

1. **The torch is a 150 cd spot.** Skin facing it at 1.6 to 4 m receives about 85 to 28 (cd-units) against a dusk ambient of well under 1, and the baked albedo is not dark (linear luma p90 to p99 of 0.17 to 0.28). The street's auto-exposure runs high (key 0.095, multiplier about 0.8 with the torch on, up to 0.97 off), so anything above about 0.3 scene-linear already reads as white after ACES.
2. **The baked texture has one roughness (0.78) for everything**, so skin, blood and hair all reflect the torch the same dull way.
3. **Nothing lifts the unlit side**: the scene environment is dim, so a figure outside the beam has no form.
4. **The beam's own haze** (volumetric in-scatter plus bloom) sits between camera and figure and adds a veil. Measured by rendering with `vol=off`: the veil is part of the pale look at 1.6 to 4 m. This is *not* changed here (see "Left alone").

## What `CharacterLook` does

| Step | Effect |
|---|---|
| Torch gain `torch = 0.2` | Scales every spot light as it lights the character (an exposure cut on the hot spot). The street, props and the hand keep the full torch. |
| Shoulder `knee 0.20, room 0.30` | Ratio-preserving logarithmic roll-off on the outgoing radiance, driven by the *brightest channel*. A dark red dress has little luminance but a huge red channel, and that channel is what the filmic curve clips to pink; a luminance knee did nothing for it. |
| Cool fill `fill 1.3`, sky `(0.05, 0.068, 0.10)`, ground `(0.016, 0.018, 0.022)` | Hemispheric ambient on the albedo, cool blue from above, almost nothing from below: the unlit side keeps its form, the legs and the shins stay readable outside the beam. |
| Rim `rim 0.14` | Faint cool fresnel rim at grazing angles; separates the silhouette from the fog. |
| Skin wrap `wrap 0.4` + red bleed | Diffuse wrap on skin; the light that would stop at the terminator keeps going, reddened (light through flesh). |
| Roughness | skin 0.52, wet blood 0.2, hair 0.5 (the bake gives 0.78 to all). Direct specular is cut on hair (-80 %) and skin (-30 %) so they do not mirror the torch at the camera. |
| Classification | skin / blood / hair per pixel from the baked base colour (hue, saturation, value), so all four states work with no extra texture. `debug=1` shows the classes as colours. Blood darkens its albedo 22 % (wet is darker than dry). |

The patch chains after the street's fog patch and the soft-tissue patch (cache key `…-charLook`). It replaces two three.js chunks inline (`lights_physical_pars_fragment`, `lights_fragment_begin`) and **throws at compile time if three's chunk text changes**, so an upgrade of three cannot silently drop it. Pinned three: 0.187.0.

## Result

![torch on (rows 1-2) and torch off (rows 3-4), neutral material above and the look below, at 1.6 / 2.5 / 4 m](img/lighting_before_after.jpg)

Rows 1 and 3: neutral material (torch gain 1, no shoulder, no fill, flat roughness 0.78). Rows 2 and 4: the default look. Columns: 1.6, 2.5, 4 m. All four states were rendered (calm, hunter, chainsaw, crying) at 2.5 and 4 m with the torch on and off.

- Torch on: skin, hair and dress keep their shading at 1.1 to 4 m; the face and chest no longer clip. The shins read as skin with blood instead of black.
- Torch off: she is still dark (the target is near-black falloff) but the silhouette, the hair line and the legs separate from the fog.
- Cost: full frame, hunter in the street, 1600x900 headless on the dedicated GPU: 10.5 ms with the look, 10.3 ms with `?nocharlook` (character visible minus hidden: +0.25 ms vs +0.59 ms, i.e. noise). The look adds about 40 lines of GLSL to a fragment shader that covers a few thousand pixels.

## Less sweat on the face (2026-12-25, owner's note: "reduce the sweat on her face")

Stress and fear sweat gathers where sweat glands are densest and most sensitive to emotion: the forehead, palms, soles and underarms (Harvard Health, https://www.health.harvard.edu/skin-and-hair-health/why-does-nervousness-make-me-sweat-so-much). On a face that reads as a thin sheen with a few beads at the forehead and temples; beads all over the cheeks and runs down to the chin read as a wet, overdone make-up effect. `faceSweat` (default 0.3) scales the sweat from the chin up (bind pose y 1.36 to 1.42): the damp film to 30 %, beads to 4 % on the cheeks and 21 % on the forehead (above the brows, y > 1.565), runs only on the forehead. The neck and chest keep the full effect. Tune live with `look.params.faceSweat`.

## Left alone, and the knobs

- **The torch haze** is shared atmosphere code (`src/atmosphere/AtmosphereSystem.ts` flashlight AtmoLight: `scatter 1.8, phaseG 0.5, backFill 0.5, spill 0.022`; `Volumetrics.ts` near-field fade). At 1.6 to 2.5 m the hair still reads lighter than it is because of it. Easing the in-scatter in the first 3 m would help further, but it also changes every other object in the beam and another session owns the flashlight work, so it is a separate decision.
- Live tuning: `character.look.params.<name> = …; character.look.sync()` (the handle is `CharacterModel.look`). `tools/characters/litshots.mjs --variants "base;default;torch=0.3,knee=0.15"` renders any combination as a contact sheet (rows = variants, columns = distances).
- Tests: `tests/unit/CharacterLook.test.ts` (the patch applies to every include it relies on, chains after an earlier patch, uniforms follow `sync()`, defaults are a cut and not a boost). The look itself is judged on stills, not by a unit test.
