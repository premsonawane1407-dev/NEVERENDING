# Bodycam camera + street look-dev — what was built, what was measured (2026-12-19)

Reference: the BODYCAM sheet (`perf-results/refs/bodycam_refs_sheet.png`, 6 frames) and the owner's research folder. Stills in `captures/lookdev/`.

## 1. What the references show, and what the lens pass now does
| Reference trait | Implementation (src/camera/LensPass.ts, PostChain.ts, Presets.ts) |
|---|---|
| Very strong barrel / fisheye, wide FOV | distortion 0.52 (first version 0.34 was too mild: verticals barely bent), FOV 62 → 74° (scales with intensity); with the lens mask on the render margin only covers what is visible (hidden corners are not rendered) |
| Thick-glass edge, not a hard ring | owner feedback 2026-12-19: the hard black ring is replaced by a wide smooth falloff on a super-ellipse (gentle start, steeper finish, smooth zero), faint per-channel offset at the very edge, light vignette |
| Dirty / imperfect glass at the corners | grease smudges, dust specks (clustered toward the edge, varied sizes), hairline scratches — fixed to the lens, added after the falloff, scatter nearby light (glow near lamps), lower contrast a little under smudges. Documentary: none |
| Heavy edge softness, over-sharpened centre | peripheral blur from the half/quarter-res pyramid + unsharp mask in the centre |
| Bloom / veiling glare around windows, lamps, torch | 13-tap pyramid (1/2 … 1/64), exposure-aware soft-knee threshold, warm halation; Bodycam bloom 0.75, threshold 0.62 |
| Crushed blacks, desaturated warm/neutral grade | contrast ×1.30, saturation ×0.78, +0.3 EV |
| Smeared compression blocks in the dark | REMOVED from the default look (owner: the pixel patches looked like rendering faults). The shader path still exists but Bodycam `compress` is 0 |
| Chromatic aberration growing to the edges | radius^2.3 per-channel shift, 3.4 px at the corner |
| Motion smear when turning | 9-tap blur along the camera's angular velocity (shutter 1/120 s), off for stills/jumps and with Reduce motion |

Documentary keeps its owner limits (≤ 4 % distortion, subtle bloom/softness, no compression, mask ignored). Intensity 0–100 % scales every effect; the pause menu now has Camera / Effect strength / Lens mask / Letterbox.

## 2. Honest limits
* The references are lit interiors with huge dynamic range (blown windows); our scene is a foggy dusk street, so the "blown highlights" come from streetlamps, lit windows and the torch only. It reads as the same camera, not the same lighting.
* Lens impurities are procedural (noise + scatter), not a photographed dirt map; a real dirt texture could replace them later.
* Hand: the bright blob on the index finger was a point light inside the torch head 2–5 cm from the skin (inverse-square blow-out); now a constant gentle warm fill (decay 0) and a dimmer lens halo.
* Judged by eye against stills; there is no numeric "match score". Intensity is the tuning dial if you want it stronger or weaker.
* Real-hardware feel (pointer lock, sprint blur at 60 Hz displays) is untested by me.

## 3. Street look-dev
Dense US suburban street (21 lots, three house kinds with gables/eaves that sit on the walls, shutters, porch/garage lights, foundation, AC units), lot-line fences (privacy / picket / chain-link / none), back fences, front fences with gaps for doors and drives, yard props (shed, swing, trampoline, grill, clothesline, woodpile, doghouse…), curbside bins/hydrants/hoops/bikes, mailboxes, foundation bushes, a far row of simplified houses so there is no empty horizon. Colliders for houses, garages, fences, props, trees.

Trees: after your feedback only *some* trees looked wrong, I had replaced all of them. Now: the detailed "Small Trees" model is back on the front lawns (bark decimation relaxed 14 % → 42 % to remove faceting and plank branches; leaf cards get outward crown normals at load to remove the black patches); generated trees (src/world/TreeGen.ts) fill back yards and the far background to keep the triangle count down.

## 4. Models you added (`assets from user/`) — assessed with `tools/assets/ingest-glb.mjs` (report only; nothing shipped)
| File | Licence (embedded) | Verdict |
|---|---|---|
| british_coffee_house | CC BY 4.0 (Amir Hamza) | 10k tris, PBR, but a UK commercial building — not a US house |
| the_stonewall_inn_photogrammetry_scan | CC BY 4.0 (Miguel Bandera) | real NYC landmark, 200k tris, baked lighting — not suitable as horror set dressing |
| fort_flagler_battary_william | CC BY 4.0 (peter54) | WA coastal bunker ground slab, baked lighting, 250k tris |
| morris_road_air_raid_shelter / the_blackfriar_pub_2025 / the_hand_and_shears_pub | CC BY 4.0 (artfletch) | London photogrammetry, 330–730k tris, unlit baked textures (ignore our flashlight/streetlights) |
New models: `node tools/assets/ingest-glb.mjs "assets from user/<file>.glb"` prints licence/cost; add `--write --name <id> [--max-tris N --tex 1024]` to optimise and register it.

## 5. Measured (AC power, headless 1920×1080, production build, sprinting down the street)
| | RTX 4050 | Radeon 780M |
|---|---|---|
| High | 163 fps (p99 9.2 ms) | 105 fps (p99 16.5 ms) |
| High + Bodycam 100 % (final: fisheye 0.52, glass falloff, impurities) | not re-measured after the last change (162 fps before it) | 65 fps (p99 33 ms) |
| Medium | — | 204 fps |
| Low | — | 278 fps (earlier run, before the tree restore) |
Not re-measured after the tree restore: Low preset. The first run after launch on the iGPU hitches once (shader compile); steady state is the figures above.
Tests: vitest 74/74, Lab e2e 24/24, play e2e 30/30, `npm run build` OK.
