# THE NEVERENDING — cinematic opening and main menu (Stage 1)

Status 2026-12-22: **built behind `?menu`, verified in headless Edge on the dGPU, not yet tried by a human** (real listening, a real mouse with pointer lock, and a real play-through are still to do). Nothing is committed. NEW GAME is a working but plain placeholder: Stages 2 to 4 polish it (see §6).

## 1. What was asked, how it was read

The owner asked for a cinematic, environmental main menu over the real street, a seamless NEW GAME into play, and then (latest message) for **a cinematic intro first, which becomes the main menu**, with interesting button and toggle sounds, the most cinematic place on the map as the start, "default entry, I build behind", and the name NEVERENDING. A later note allows scene content that is not in the game, for the intro only, as long as it looks cinematic, real and scary.

* The opening, the menu and NEW GAME are **one continuous scene**: the real streamed street, one render loop (`LabApp.frame`), one camera writer (`PlayMode`). The menu is a transparent HTML overlay.
* "Default entry. I build behind" was read as: keep it behind a flag until told. Making it the default is one line (§2).
* The title on screen is "THE NEVERENDING" (one constant, `GAME_TITLE` in `src/menu/entry.ts`).
* Nothing was downloaded. Every sound is generated live in Web Audio, and the picture uses only what the game already has. (Intro-only extra models were allowed, but the only person-shaped model in the repo is the Huntress, whose generating service's terms are unconfirmed and whose first appearance the owner reserved for Stage 6.)

## 2. How to open it

| URL | What |
|---|---|
| (nothing), or `?menu` | gate ("CLICK TO BEGIN"), opening, menu |
| `?menu&gate=0` | no gate (sound starts at the first click or key; the browser refuses it before) |
| `?menu&intro=0` | straight to the menu |
| `?menu&hero=dusk-glow` (or `picket-fence`, or an index) | another start place |
| `?nomenu`, `?play` | never the menu |
| `tools/menu/audiolab.html` (with `npm run dev`) | every sound, the street bed, the whole opening; offline measure with WAV download |

**The default since 2026-12-24** (owner: the live site opened on the Camera Lab instead of the main menu): a plain address opens the menu. `?sighting`, `?world=`, `?hunt=` and `?nogui` still go straight past it, as do `?nomenu` (the Camera Lab) and `?play`; `?menu` asks for it over any of them. The measurement tools always send `?world=`, so they needed no change.

## 3. The start place

48 candidate points on the streamed city (seed 7001) were scouted and framed under a menu mock (`tools/menu/scout.mjs`, `framing.mjs`, `heropoint.mjs`). **`lamp-street`** won: a warm cobra-head lamp upper right with its pool on the road, a lit upstairs window, cool fog, a dark quiet left third for the type, and three lamps receding ahead (about 12 m, 50 m, 119 m). Edge `G:2,-1:2,0`, x 259.469, z −4.157. Alternates `dusk-glow` and `picket-fence`. The baked data (`src/menu/heroPlaces.data.ts`, generated, do not hand-edit) is **checked against the live city when the game loads** (same seed, on a road, the 20 m of road behind it too); if it fails, the game uses its old spawn and the calm opening, and says so in the console. The **game starts at the same place**, looking where the menu looks (road heading turned 0.2 rad to the left), so the menu pose is the gameplay pose lifted 6.5 cm.

## 3b. The darker setting (owner's request, 2026-12-22)

"Prioritize darker setting and aesthetic to bring that horror effect." The opening, the menu and the game that follows now run at the **existing `night` time of day** (`src/atmosphere/Presets.ts`: cold moonlight, lamps at half strength, desaturated, houses as silhouettes, the flashlight is what you see by) instead of the overcast dusk. On top of that: a soft vignette over the picture (`.nv-vig`, fades with the menu at NEW GAME), and the opening's exposure curve was re-cut for night (it reaches full exposure at 16 s).

* This changes the look of the game **as entered through the menu**. The plain game (no `?menu`) is untouched.
* Back to the overcast dusk: `?env=dusk`, a time of day the player picks in the pause menu (saved; it wins over the menu's default), or `MENU_ENV` in `src/menu/entry.ts`.
* **Decision for the owner:** this supersedes "overcast dusk" for the menu entry. Confirm that night becomes the game's default look, and say whether to push darker still (the `blackout` preset is there: no lamps, no windows, the flashlight is everything).

## 4. The opening (24 s; 22 s until the menu answers; any key skips it after 1 s)

The picture, the lamps, the letters and the sound are all computed from the same plan (`src/menu/IntroShots.ts`, `IntroScript.ts`), so they cannot drift apart. Reduced motion gives a calm 11.5 s version (no glide, no flicker, no outage).

| t (s) | Picture | Sound |
|---|---|---|
| 0 | black, exposure −4 EV | the street bed fades up out of silence: wind, room tone |
| 1.4 | 2.39:1 letterbox bars slide in | |
| 2.4–4.2 | the cover lifts: a few lit windows in the dark | |
| 3.0–11.0 | the street lamps ignite **far to near**, each with a short stutter | each strikes (crackle + tick) at its own place in space; the wire hum grows with them |
| 5–12 | the street emerges as the exposure opens like an eye | |
| 6.2–21 | the camera glides 20 m along the road's centre line, with hand-held sway that dies away, a roll that levels out, the pitch and heading settling onto the menu pose | a deep rumble under the glide |
| **12.6–17.6** | **the dark walks toward you:** the three lamps ahead go out one after another toward the camera (each stutters, then dies), the street is dark ahead for a moment, then they come back in the same order | the wind drops and the wires fall quiet, then return |
| 15.4–19.0 | the title catches letter by letter like failing neon ("THE", then NEVERENDING scattered) | a rising tone breaks on a deep boom at 18.8; a tick per letter |
| 19.2–20.6 | tagline | |
| 19.6–21.8 | bars slide away | one soft "open" |
| 20.6–23 | the five items appear | one soft tick each |
| 22 | menu live; the camera breathes a little (60 % of the gameplay breathing; no head bob) | |

With "reduced flashing" the lamps simply switch on, the letters fade, and there is no outage.

## 5. The menu

NEW GAME / CONTINUE / SETTINGS / CREDITS / EXIT, left aligned, muted off-white, a red dash and a brighter label on the selected one (`#a8433a`, the family of the pause card's red). No rectangles. Mouse hover and arrow keys (W/S, Home/End, Enter/Space, Esc) select.

* **CONTINUE** is dimmed ("No saved game", a double wooden knock) until saving exists.
* **SETTINGS** is a bespoke panel in the same style: Sound (master, interface, ambience), Comfort (reduce camera motion, reduced flashing), Graphics (low / medium / high). It edits the real settings, live.
* **CREDITS** reads `public/credits.json` (the licensed work).
* **EXIT** fades to black with "You can close this tab" and a Return button (a browser tab cannot close itself).
* A soft dark scrim behind the left column keeps the type readable on a bright street: this is the one exception to Q16 "no gradients".
* System fonts only (Bahnschrift / Segoe UI; Iowan Old Style / Palatino Linotype / Georgia for the title). Responsive (≤ 820 px wide or portrait stacks the column), `prefers-reduced-motion` honoured.

## 6. NEW GAME (state machine)

`GATE → INTRO → MENU_IDLE → MENU_TRANSITION → CAMERA_HANDOVER → FLASHLIGHT_ACTIVATION → GAMEPLAY_READY` (`src/menu/flow.ts`; an illegal move changes nothing, which is what makes a double click harmless). Times are from `src/menu/NewGameSequence.ts` (pure, tested):

| t (s) | State / what happens | Stage 1 does | Later |
|---|---|---|---|
| 0–0.6 | MENU_TRANSITION: the choice brightens, input off, a "confirm" sound; **pointer lock is requested inside the click** | yes | |
| 0.6–1.8 | the menu fades; the 3D never stops | yes | |
| 1.2–2.8 | CAMERA_HANDOVER: the camera eases down 6.5 cm to the real eye height 1.45 m | yes | |
| 2.0–3.5 | the real first-person hand and torch (off) come up into view from below right | raised into view (Stage 3, see 6c) | |
| 3.5–4.2 | FLASHLIGHT_ACTIVATION: the thumb presses the switch (3.5 s), the contacts meet 34 ms later and the real flashlight comes on, flickering twice | real click, flicker on the real light (Stage 4, see 6d) | |
| 4.2–5.5 | the beam settles and reaches out: the near road first, then what stands further along, the fog in the cone | reach 5.5 m → 70 m (Stage 4, see 6d) | |
| 5.5 | GAMEPLAY_READY: look and movement handed to the player | yes | |
| 5.5–7.0 | walking eased in | yes | |

Guards: no second NEW GAME; keys and mouse are ignored until 5.5 s (including a held W and the F key); one flashlight activation; one `AudioContext` for the whole session; one camera writer.

### 6b. Stage 2: the camera hand-over, proven frame by frame (2026-12-23)

The camera hand-over was built in Stage 1 as part of the state machine; Stage 2 is the proof and the edge cases (`node tools/menu/handover-e2e.mjs`, 5 scenarios, 51 checks; pictures and the chart in `captures/menu/stage2/`: `handover_strip.jpg`, `handover_trace.png`).

* **One writer.** `PlayMode.applyCamera` is the only code that moves the camera during play (audited: the others are the orbit camera, suspended while playing; the scripted fly path, off; the one-frame shader warm-up, which restores it; and `Lab.setPose`, a tool command). The menu, the opening and NEW GAME only set an *offset layer* (`play.intro`) that `applyCamera` adds, so there is nothing to conflict with.
* **What the camera does** (measured every frame at real time): the lowering is an eased 6.5 cm drop (1.516 m -> 1.450 m above the ground; 5-8 cm asked) at up to 6.4 cm/s in the middle and under 0.4 cm/s at its ends; the breathing grows from 60 % to the full gameplay amount (about 2 mm) by 5.5 s; at the hand-over of the controls the frame step is 0-0.06 mm and 0-0.002 deg, no bigger than any ordinary frame before it; the camera looks exactly where the player looks (yaw 0 deg off, pitch 0.07 deg off, the breathing); the player does not move or turn until 5.5 s even with W held and the mouse swung.
* **A real mouse in the room.** A mouse locked into the page reports the physical mouse even in headless Edge. During the first runs a person's mouse moves arrived during the transition (the game ignored them, as designed) and one 20 deg turn after the hand-over (correct: the player has the camera then). The tool now drops trusted mouse-moves so a run is not disturbed by a hand on the desk.
* **Edge cases, each its own page:** NEW GAME by Enter (pressed three times: one start); a 1.5 s freeze of the page in the middle of the lowering (the loop clamps its step to 0.1 s, so the camera moves at most 6 mm) and a window resize right after (aspect follows, the hand-over completes); **the mouse capture lost mid-transition** (what Esc does: the transition carries on, no card; at 5.5 s the game is paused with the Resume card and the torch on; Resume gives the mouse back with no jump, then W walks 1.7 m in 1.2 s); **mouse capture refused for good** (the transition completes, the card shows the notice); reduced motion (same states at the same times).
* **Not changed:** no code in `src/` needed to change for Stage 2 (Stage 3 then changed how the hand arrives, see 6c; the camera is untouched by it). The one thing a person might still want is a little *weight* in the lowering (a 0.3 deg dip of the head as the eye comes down); it is not in the brief, so it is left out. Say so if you want it.

### 6c. Stage 3: the hand and torch come up into view (2026-12-23)

Until now the hand was drawn at once at 2.0 s (Stage 1 placeholder). Now it rises into the frame between 2.0 and 3.5 s, as a person brings a torch up to look:

* `src/player/HandReveal.ts` (pure, unit-tested): `revealPose(k)` gives offsets that `ViewModel` adds to its own resting pose, so the sway, breathing and lag keep working underneath. It starts 12 cm below and 12 cm to the right of the grip (a few centimetres toward the body), wrist turned down 26 degrees and in 10 degrees with an 8 degree roll; the arm lifts quickly and slows as it arrives, the wrist comes level a little later, the hand overshoots the grip by about 7 mm and settles. At k = 1 every offset is exactly 0, so ordinary play is unchanged.
* The progress `k` is `NewGameSequence.hand` (now LINEAR in time over 2.0 - 3.5 s: the pose does the easing). `MenuDirector` writes it to `play.intro.viewK` (0 = not drawn at all, 0..1 = coming in); `PlayMode` passes it to `ViewModel.setReveal`. `leaveIntro` sets 1.
* The torch stays OFF the whole way in; it lights at 3.5 s as before. The camera lowering (1.2 - 2.8 s) is separate and unchanged.
* **Measured** (`node tools/menu/reveal-e2e.mjs`, 3 pages, 23 checks; pictures `captures/menu/stage3/reveal_hand_strip.jpg`, `reveal_strip.jpg`): first drawn at 2.00 s with 0 of its 6084 vertices on screen; the first part appears at about 2.25 s; the fastest the hand moves is 0.23 m/s (torch head the same), 0.03 m/s in the last 0.2 s; it is in the grip (within 2 mm of where it rests afterwards) at 3.5 s, 8 mm above it at its highest; the torch is unlit and its halo hidden until 3.5 s; no shader compiles (146 programs throughout); median frame 6.1 ms while it moves, 6.3 ms before; with a 1.5 s freeze in the middle it moves no more than the loop's 0.1 s step allows and still ends in the grip. The stills are taken with the loop frozen INSIDE the frame (a screenshot takes longer than a frame, and one taken after a wait shows a moment up to a second later).
* **For Stage 4 (seen in the stills, not touched here):** when the torch lights at 3.5 s the beam shows as a large pale veil over the upper left of the frame and a white halo round the torch head, more like a cloud than a pool of light on the road. That was the real flashlight and fog work, done in Stage 4 (6d). Also the hand is fairly bright for the dark (the torch-off hand level at night, `setEnvironmentLevel`); a decision for that stage too.
* **Reduced motion:** the reveal is not scaled by the comfort settings (it is a short, slow slide, at most 0.23 m/s, at the bottom of the screen); the camera itself does not move for it. Say if you want it shorter or fading in instead.

### 6d. Stage 4: the real flashlight comes on (2026-12-23)

The torch is the game's own light (the shadow-casting spotlight, which the fog shader reads for the haze in the cone). Nothing is faked for the opening: the sequence only drives that light's strength (`gain`) and cut-off distance (`range`), and the halo round the lens.

* **The press and the contact (3.5 s, 34 ms).** A real torch has a switch that travels before it makes contact. At 3.5 s the thumb presses (`torchClick` starts with a dull thock of the rubber button); the beam stays at exactly zero until 3.534 s, when the metal contacts meet (the sharp click, a faint spring ring). `CONTACT = 0.034` is shared by the sound and the sequence and a test keeps them equal.
* **The flicker (3.534 - 3.95 s).** The light comes on at 0.62, dips to 0.24, rises to 0.78, dips to 0.46, then 0.92, 0.86 and a steady 1.0 from 3.95 s: two small dips from a loose contact, never to black, never more than 2 in any second (the usual photosensitivity limit is 3). The two small ticks in the click fall on the two dips. With *Reduced flashing* on there is no dip at all: one smooth rise to 1.0 over about a second (3.534 - 4.5 s).
* **Near road first (3.534 - 5.5 s).** The light's cut-off starts at 5.5 m, so only the road at your feet is lit, and grows to the torch's full 70 m at 5.5 s (slow to leave the near road, no speed when it arrives): the first houses along the road are lit at about 4.85 s (23 m), the far road and the fog at the end of the street come last. At 5.5 s it is exactly the ordinary torch (gain 1, range 70, power 150): the game's own torch from then on.
* **Code.** `Flashlight` has `power` (set by the environment, as before), `gain` and `range`, and writes `intensity = power x gain`, `distance = range` each frame, before the atmosphere reads it. `NewGameSequence` gives `beam` and `reach`; `MenuDirector.stepNewGame` applies them (once the torch is on) and plays `torchClick` once. `ViewModel.setBeam` drives the lens halo and the glow on the knuckles with the same level.
* **Look changes, global and for your eyes** (before/after stills below). In the first stills of the torch the beam was a large pale disc hanging over the road, plus a white ring round the torch head: the brief says no flat white circle or fake glow. Measured causes: the torch's haze in the first metres of the cone is seen end-on from 0.4 m behind the lens, and with `scatter` 1.8 it was bright enough to hit the lens pass's ceiling, so it came out flat (the disc did not change when the scatter went up to 4.5, and only went away below about 1). Changes, all in one place each:
  * `FLASH_SCATTER` 1.8 to **1.0** and `FLASH_CORE` (haze softening radius at the lens) 0.4 m to **2.5 m** (`AtmosphereSystem.ts`): the haze keeps a gradient, brightest where the beam is densest. This changes the torch's haze **in every environment**, in play as well as in the opening.
  * The lens halo opacity 0.30 to **0.14** (`ViewModel.ts`, `GLOW_OPACITY`): a faint ring that follows the flicker instead of a white one.
  * Measured on the same frames (pale pool in front of you, average grey level out of 255): 68.5 before, **52.2** after; the 95th percentile 137 to 106. What remains is the spotlight's own pool on the dark road, which is what a torch does; the pale cloud above the horizon is gone. To go further, change `FLASH_SCATTER`: 0.6 makes the haze almost invisible, 1.8 is the old look. At dusk (`?env=dusk`, `node tools/menu/torch-e2e.mjs --only=look --env=dusk`, picture `look_before_after_dusk.jpg`) the torch hardly shows against the bright fog; the same change dims its pool slightly (99.9 to 92.5) and does not harm that look.
* **Measured** (`node tools/menu/torch-e2e.mjs`, 5 pages, 33 + 8 checks; pictures `captures/menu/stage4/torch_strip.jpg`, `look_before_after.jpg`): the torch is off until the press and the first light is at 3.55 s (the first frame at or after the 34 ms contact); the real light equals power x gain and its distance equals the reach on every one of ~170 frames; reach 5.5 m at the start, 7.0 m at 4.2 s, 23 m at 4.85 s, 70 m at 5.5 s; gain never below 0.24 once lit, two dips, steady at 1.0 from 4.0 s; reduced flashing: 57 distinct rising levels, no dip; exactly one activation and one `torchClick`, 3.58 s after the confirm on the audio clock; no shader compiled (146 programs throughout); `torchClick` measured offline like the other sounds: peak −12.5 dBFS, tail 0.35 s, four seeds all different with a 3.5 dB peak spread; with a 1.5 s page freeze in the middle of the flicker it still ends as the ordinary torch; the stills show the flicker in the picture (the road is darker in each dip than the frame after it), the road ahead lit before the far road, the fog in the cone lighter by 33 grey levels on average without a clipped pixel added (0.04 % before and after), the brightest 5 % of the lit road under 215.
* **Frame time:** with the torch lit the median frame is 12.1 ms against 6.8 ms before in one run, and 18.1 against 15.9 ms (x1.14) and 18.1 against 18.2 ms in two more: this laptop's frame time swings by up to 2x between runs (power state), so only the ratio is meaningful and it is 1.0 - 1.8x. The cost is the torch itself (shadow map + haze), not the opening: the sequence adds no shader, no draw call and a shorter light range makes less work, not more. One frame over 100 ms in each run (the cause of these isolated stalls is still unknown).
* **Not verified:** how it sounds (the click is synthesised and measured by numbers, nobody has listened); real mouse and pointer lock; the integrated GPU; AC power. **Not done (Stage 5):** the curtain and the mailbox; the beam finding a fence or mailbox *on purpose* (the reach grows evenly, so what it first catches is whatever stands along the road: the picket fence on the right and the houses on the left at 4.9 - 5.5 s).

### 6e. Stage 5: the street's small hidden details, and the sound that goes with them (2026-12-23)

**Two details, found in the real city, not painted into it.** The city merges its houses and mailboxes into a few big meshes per material, so `src/details/find.ts` reads their vertex buffers: lit windows are 6-vertex quads in the one "lit window" material, mailboxes are 36-vertex blocks (post, box, flag) in the mailbox material. `HeroDetails` picks the window and the mailbox by where they stand relative to the start (the city is generated from a fixed seed, so it is the same pair every time; if the street ever changed and nothing fits, nothing is shown and nothing breaks), and attaches its own meshes as **children of those city meshes, in their own space**: they live and die with the tile, follow the floating origin, and are found again if the tile is rebuilt. No city file was touched.

* **The curtain.** In the lit upstairs window 34 m ahead on the left (the blue house; the window is 1.0 x 1.5 m, about 5 m up): a panel of cloth (8 x 14 points) hung from a rod just above the glass, half the window wide, pinned at one side, drawn the way the window is (unlit, the colour of the window's own light, copied every frame, so a power cut that darkens the windows darkens the curtain, with the same fog). A calm breeze barely stirs it; every 9 - 21 s a gust lifts the hem up to 27 cm out of the window and swings the free edge 11 cm; pleats shade it. At the menu's camera it is about 10 x 35 pixels: you only see it if you look at that window. Far away (over 16 m) it is stepped 30 times a second.
* **The photograph.** In the black mailbox on the left sidewalk, 9 m ahead (the nearest mailbox in front of you): a small colour print caught in the gap of the door, running out 10 cm and then hanging and curling, its free end lifted by the wind. It is drawn, not photographed: a faded night print of this street, yellowed, creased, water-stained, a corner torn off, an orange date stamp half lost in the stain, a line of pencil on the border that cannot be read, and, small, far off under the lamp in the picture, a lone figure with a long shadow. It is lit by the real lights (the lamp, the moon, your torch). **The mailboxes in this city all have their door end facing away from the start (+z)**, so the photograph hangs out of the far end of its box and is seen from behind and the side: from the menu and from the reveal camera it cannot be seen (it is dark, 10 cm wide at 9 m, hidden behind the box); it shows from about 3 m, from the side, in the torch.
* **One wind.** `src/details/wind.ts` (pure, seeded) is the street's wind: a breeze that is always a little there, and a gust every 9 - 21 s. The curtain, the paper **and the wind you hear** (`Ambience.gust`, which the bed's own random gusts no longer do) all follow it, so when the curtain lifts the wind swells with it. Reduced motion turns the cloth and paper down to 45 %.
* **Not in the torch during NEW GAME, by the street's geometry.** The photograph's mailbox is about 40 degrees left of the torch's axis at the end of the hand-over, so the reveal does not light it; the mailbox the beam does catch (26 m ahead, 2 degrees off the axis, lit as the reach passes it at about 4.9 s) is another one, too far for a photograph to be seen. The reveal's "catches a mailbox" is that one; the photograph is for whoever turns left or walks up to the box.

**Sound** (all synthesised; nothing downloaded; no music, no sting):
* **Cloth** (`cloth`): the player's clothes, three times in NEW GAME at 1.3 s (the jacket as the eye lowers), 2.05 s (the sleeve sliding as the arm lifts) and 3.2 s (settling into the grip), clear of the click and the flicker at 3.5 - 4.0 s. A brush of filtered noise, a duller body under it, a smaller second brush, three fibre ticks; peak -22.4 dBFS, 0.4 s.
* **The faint distant noises** (`src/audio/Distant.ts`): a car on another street, a door shut, a metal gate, a porch wind chime. One at a time, the first 11 s after the sound starts and then every 16 - 42 s, never the same kind twice running, 70 - 180 m away at a random bearing that is never within 25 degrees of straight ahead (so nothing is "there"), through a spatial panner (the distance takes about 11 - 19 dB, a low-pass takes the highs), seeded so the same street always sounds the same. Quiet for the first 9 s of NEW GAME. Source peaks -26 to -17 dBFS before the distance, so about -33 dBFS or less in the street; the street bed is about -27.6 dB RMS.
* **A fix to Stage 1:** after NEW GAME's hand-over the director stopped updating the audio, so in play the listener stayed where the menu was and the wind stopped gusting. The audio frame now runs in play too (checked: 250+ listener updates in 3 s, at the camera).
* **A shader catch, and its price.** The first full run showed 2 programs compiled at the first light of NEW GAME (149 to 151): the photograph is lit by the real lights, which makes it one shader with the torch off and another with it on, and unlike the city's own materials it had not been through `LabApp.warmUp`. Drawing it once each way under the black cover fixed that but cost a 2.2 s stall at the start, so: the paper is a Lambert material (paper has no shine, a much cheaper shader), its two faces are two meshes with opposite winding that share one shader, and the two light states are built by `Renderer.precompile` (new, 8 lines in `core/Renderer.ts`: a private scene holding only the details' meshes, compiled in the scene pass's own render-target and tone-mapping state against the real scene's lights, no drawing). Compiling in the wrong state (outside the scene pass's target) built shaders that were never used and left 1 compile at the first light: the program count check is what caught it. Now: priming takes about 10 ms, the program count is the same before NEW GAME and at its end, and the start-up stall is 0.6 s with the details against 0.27 s without (`?nodetails` switches them off for such A/B runs, like `?nowarm`).

**Found while testing, not caused by this stage (for the session that builds the hunt):** `src/hunt/HuntHost.ts` now switches the chainsaw hunt on by default whenever `?menu` is used (`huntRequested`), and its `wake()` builds its own `AudioEngine`: the page then has **two AudioContexts** running (checked with a stack trace at construction: one from `HuntHost.createHunt`, one from `MenuDirector.startAudio`). That breaks the brief's "ambience once, no restarts" guard (menu-e2e's checks for one AudioContext fail with the hunt on), doubles the sound work, and the hunt's sounds would not share the menu's buses or listener. `MenuDirector` now has a getter `audioEngine` so the hunt can use the menu's engine instead (`engine = app.menu?.audioEngine ?? new AudioEngine(...)`, once the sound has started). My menu and details tools therefore run with `&hunt=0`.

**Measured** (`node tools/menu/details-e2e.mjs`, 4 scenarios, 27 checks, pictures `captures/menu/stage5/`: `details_closeups.jpg`, `reveal_strip.jpg`, `curtain_calm_gust_none.png`): both found with one search (curtain 34.1 m at 5.0 m height, photograph 9.1 m at 1.1 m), children of the city's own meshes; no shader added after the street settles; **0.105 ms of script per frame** for everything; the rod does not move in a full gust and the hem moves 30 cm; in the picture at 35 m the curtain changes 92 pixels of a 128 px crop (against none), a gust changes 44 pixels against 8 between two calm moments; the photograph changes 1159 pixels of its crop and the torch does not blow it out (brightest 91 of 255, 0 % at white). Life: 2 distant noises in 45 s (a clank 152 m behind-right, a thud 150 m behind-left, 17 s apart), the wind model's 4 gusts are the ambience's 4, the three cloth sounds at 1.35 / 2.09 / 3.25 s, none of the distant noises in NEW GAME's first 9 s, one AudioContext, no shader compiled in NEW GAME, the listener kept at the camera in play, the curtain and the photograph still there. Unit tests: `DetailsPure` (16: the wind, the cloth, the paper, the finders on the real mailbox and house generators), `DistantAudio` (5: planning, placement, the cloth schedule).
* **Whole suite at the end of Stage 5** (2026-12-23, headless Edge on the dGPU): `npx tsc --noEmit` clean; `npx vitest run` 41 files, **429 tests** pass; `npm run build` ok; `audio-measure.mjs` all pass (5 new sounds); `play-e2e` 37/37; `handover-e2e` 51/51; `reveal-e2e` 23/23; `torch-e2e` 41/41; `details-e2e` 27/27; `menu-e2e` 78/78 (torch, menu and details with `&hunt=0`). With the hunt on, `torch-e2e` fails 2 of 41 (one more shader program at the first light, 162 to 163, and the old-vs-new halo comparison): the hunt's own shaders and the other session's torch-haze change are in the working tree, so this is not attributable to Stage 5 (details-e2e's own program-count check passes), but it is not fixed either. The torch's fog look now also includes another session's uncommitted change (`glsl.ts`, `Volumetrics.ts`, accepted by you there), which is why the Stage 4 stills read differently from the pictures in 6d.
* **Not verified:** how any of it sounds or looks to a person (the curtain and the photograph especially: they were judged from stills); a real mouse; the integrated GPU; AC power. The three distant-noise levels are set by calculation and measurement, not by ear: say if they are too faint or too present.
* **Decisions for you:** (1) the photograph's picture: a night street with a lone figure under a lamp, an orange stamp reading '98 9 14 and illegible pencil: it foreshadows without naming anyone (Stage 6 is yours to direct), but it is a content decision; (2) whether the photograph should be in a mailbox the beam does cross in the reveal (a different box, which the player would see more closely only by walking to it), or stay in the one by the left sidewalk; (3) reduced motion at 45 % for the cloth; (4) the set of distant noises.

### 6f. The pause menu in the main menu's look, with the menu's sounds (2026-12-24; owner: "do work on pause menu too", then "restyle + sounds")

* **What it was.** A near-black boxed card (one column, system type, square outlined buttons, browser-default sliders and selects), silent.
* **What it is now** (`src/ui/PauseMenu.ts`, `tools/menu/pause-e2e.mjs`). The street stays visible behind a soft dark scrim (the main menu's one exception to Q16 "no gradients" is reused). Left column: a small eyebrow, the serif title (PAUSED, or THE NEVERENDING on the very first card, as before), one line of help, a notice box when the browser refuses the mouse, **RESUME / BACK TO THE LAB** as the main menu's list items (the text slides right and the red line draws in on hover and focus), and the keys. Right column (scrolls when it does not fit): TIME OF DAY (the light: Dusk / Night / Blackout; the day / night cycle: Off / Fast / Normal / Slow), CAMERA LOOK (Documentary / Bodycam, effect strength, lens mask, letterbox), CAMERA COMFORT (the six sliders, Reduce motion). Same fonts, same dull red (#a8433a), the same thin sliders and pill switches. It fades in over 0.3 s (instantly with Reduce motion, and with the system's reduced-motion setting); below 820 px wide or in a portrait window the two columns stack.
* **Nothing moved or was removed.** Every control keeps its `pm-*` id and its behaviour (the time of day, the cycle, the camera look and the sliders write the same settings and call the same hooks). The three-way choices are now segmented buttons that drive the original `<select>` (kept in the page, visually hidden), so one code path serves a click and `page.selectOption` from `tools/city/timeofday-e2e.mjs`. `display` is still `flex` / `none` (`PauseMenu.visible`, the play-e2e and handover-e2e checks). Esc, the mouse capture and Resume work as before.
* **Sound.** `PauseMenu.sound` is a hook; `PlayMode` points it at the menu's interface sounds on the menu's one sound engine (`MenuDirector.audioEngine`), so there is no second AudioContext. The card opening is `open`; a tick (`hover`) when the pointer reaches an item, a choice, a switch or a select (once per control, not while moving inside it) and when the arrow keys move between Resume and Back to the lab; `select` for a choice; `toggleOn` / `toggleOff` for the switches; a `detent` per slider notch, pitched by position; `confirm` for Resume and `back` for Back to the lab. Without `?menu` (the plain lab) there is no engine and the card is silent.
* **The street dips while paused (added 2026-12-24, owner: "Yes, add it").** While the card is up the whole ambience bus (the wind, room tone, mains hum, camera rumble, the lamp voices, the distant noises, and the hunt's sounds, which share that bus) falls to 0.3 of its level, about -10 dB (first built at half, -6 dB; the owner then asked for it deeper): time constant 0.12 s down, 0.3 s back up on resume (`PAUSE_STREET_DUCK` in `src/audio/AudioEngine.ts`). It is `AudioEngine.setBusDuck('ambience', k, tc)`, which scales that bus's dry gain and its reverb send together (so the tail does not hang on); the interface bus is not touched, so the card's own sounds stay as loud as they were (`setDuck`, the master duck the exit screen uses, would have dimmed them too). `PlayMode.syncMenu` is the one place the card is shown or hidden, so every way in and out (Esc, Resume, Back to the lab, leaving play mode) ducks and un-ducks with it. `setLevels` multiplies the bus duck in, so a loudness change made while paused does not undo it. Without a sound engine nothing happens.
* **Keys.** Up / Down move between Resume and Back to the lab (while no slider or select has the focus); Tab reaches everything.
* **Measured** (`node tools/menu/pause-e2e.mjs`, 36 checks, headless Edge on the dGPU, pictures in `captures/menu/pause`): nothing missing (15 ids, 6 sliders); the same type and accent as the main menu; faded in with focus on Resume; the street still visible behind it (mean luma 12.5 of 255 on the right side, detail present); hide is immediate and the next show fades in from nothing; the notice shows; every control changes its setting (Night, Blackout via the select, cycle Fast and Slow, Bodycam raises the strength to 60 and turns the round lens on, Letterbox, a slider with its fill and number, Reduce motion calms the card); the arrow keys move between Resume and Back to the lab and leave sliders alone; Resume asks for the mouse; all sounds listed above fire (and only once per hover); with no engine nothing throws; 1600x900, 1280x720 and a 390x844 phone window: no sideways scrolling, Resume on screen, everything reachable by scrolling.
* **Suites after the pause work** (2026-12-24): `tsc` clean; `vitest` 41 files / 430 tests; `npm run build` ok; `play-e2e` 37/37; `handover-e2e` 51/51; `menu-e2e` 80/80; `timeofday-e2e` all pass (after the fix below); `pause-e2e` 36/36; `torch-e2e` 41/41 on the second run (the first run failed its old-vs-new "halo is dimmer" check by 0.7 grey levels, 34.0 against 34.7: that check sits at its limit with the torch-haze change another session made, as that session warned).
* **Measured for the street dip** (`pause-e2e`, now 40 checks): at 0.3 (first built at 0.5; the numbers below are from the 0.3 run), paused, the street bus gain is 0.192 against 0.64 resumed (dry and reverb send alike) while the interface bus stays at 0.7225; resumed, it is back within 0.5 % of full. The real loudness at the master (an analyser before the compressor, resumed / paused / resumed / paused) falls to 0.31 of the resumed level: the check accepts 0.18 to 0.45 because the wind's gusts and the distant noises move the resumed level by itself (0.022 against 0.040 between the two resumed readings), so the gains are the exact proof and the loudness is the sanity check. Suites after it: `tsc` clean; `vitest` 44 files / 457 tests; `npm run build` ok; `pause-e2e` 40/40; `menu-e2e` 80/80 (after the Protagonists item shifted its arrow-key positions, a change another session made); `play-e2e` 37/37; `handover-e2e` 51/51. Not heard by a person.
* **Found by an older tool while testing this (a Stage 4 regression, fixed):** `tools/city/timeofday-e2e.mjs` failed "the blackout widens the torch and turns it down" (power read 150, not 65). Stage 4 moved the torch's strength to `Flashlight.power * gain`, written to the light once per frame in `Flashlight.update`, so with a frozen app (that tool sets `app.paused`) the light kept the old strength after the time of day changed. `Lab.applyPreset` now also writes the light's intensity at once (one line in `world/Lab.ts`); in normal play the next frame did the same, so nothing looked wrong in play. I had not run that tool at Stage 4.
* **Not verified:** how it sounds and looks to a person (judged from stills and the sound log, not by ear); a real mouse and real Esc / pointer-lock round trip (the built-in browser cannot capture the mouse: the tool lets go of the lock with `exitPointerLock`); the integrated GPU; touch.
* **Decisions for you:** (1) how far the street should dip while paused: it is 0.3 now, about -10 dB (`PAUSE_STREET_DUCK.k`; lower is a deeper dip, 1 is none; nobody has listened to it yet, so it may want to move either way), and whether it should dip at all is yours; (2) the first card says READY WHEN YOU ARE above THE NEVERENDING (only seen when the page is opened without going through NEW GAME); (3) a "Back to the main menu" item is not offered: gameplay has no way back to the menu yet (it would need a path from play to MENU_IDLE and the street to be left as it is).

## 7. Sound

All synthesised (`src/audio/`), nothing recorded. Each sound is a function of a `BaseAudioContext`, so the same code renders offline for measurement. Because nobody can listen in this environment, correctness is by numbers (`tools/menu/audio-measure.mjs`): peak, A-weighted loudness (SEL), A-weighted band shares, tail, centroid, DC, NaN, clipping, loop seams, variation between repeats, per-layer bed levels, per-second loudness of the whole opening. **All pass.** Findings that changed the code: the first mix clipped (+3 dB) and was fixed by gain staging; a Hann window silenced clicks in the analysis (fixed with a 20 ms-taper window); ticks made from noise bursts varied by 4–9 dB between plays, so they are now one impulse into a bandpass resonator and vary by 0.1–1 dB.

| Sound | Where | Peak (dBFS, before the bus) |
|---|---|---|
| hover (relay tick) | item hover, opening ticks | −20 |
| select / confirm (tape-deck key + spring, then a swell) | NEW GAME | −3.8 / −3.4 |
| back (thud + exhale) | Back button | −11.5 |
| toggleOn / toggleOff (two-stage rocker) | switches | −10.1 / −8.7 |
| torchClick (rubber thock, metal contact 34 ms later, two small ticks on the flicker) | NEW GAME, 3.5 s (Stage 4) | −12.5 (tail 0.35 s, 62 % of the A-weighted energy above 2.5 kHz) |
| detent (pitch rises with the value) | sliders | −21.5 |
| open / close (air whoosh + sub thud) | panels | −10.2 / −10.7 |
| denied (two wood knocks) | CONTINUE | −9.2 |
| letterTick, lampTick, lampStrike, riser, boom, breath | opening | −21 / −11 / −7 / −12 / −4 / −21 |
| cloth (a brush of filtered noise, a duller body, a second smaller brush, three fibre ticks; `value` = how much cloth moves) | NEW GAME at 1.3 / 2.05 / 3.2 s (Stage 5) | −22.4 (0.4 s, 86 % of the A-weighted energy 0.4 - 2.5 kHz) |
| farCar, farThud, farClank, farChime (a swell of road noise; a door or boot shut; two knocks of loose metal; a porch wind chime) | the faint distant noises, played 70 - 180 m away (Stage 5) | −18.8 / −16.7 / −18.0 / −25.7 at the source; about 16 dB lower again once placed (see 6e) |

The street bed (wind, room tone, mains hum, a gust LFO, the glide's rumble) sits at about −27.6 dB RMS at rest; the whole opening about −25.4 dB RMS, peak −3.3 dB, no dead air. Each street lamp is a real positional voice (HRTF for the nearest six); the listener follows the camera. Default volumes were raised to master 90 / interface 85 / ambience 80 (`src/core/Settings.ts`).
The browser only starts sound after a click or key: the gate's click starts it inside the gesture; with `?gate=0` the first input does, and the sound then catches up to where the opening is.

## 8. Code map

| Area | Files |
|---|---|
| pure and tested | `src/menu/timeline.ts`, `flow.ts`, `IntroShots.ts`, `IntroScript.ts`, `NewGameSequence.ts`, `HeroPlace.ts`, `entry.ts` |
| the glue (the only one) | `src/menu/MenuDirector.ts` (per frame: clock, camera layer, exposure, lamps, screen, sound) |
| the screen | `src/menu/MenuUI.ts` (all DOM and CSS, separate from the 3D); the pause card `src/ui/PauseMenu.ts` (same look, §6f) |
| sound | `src/audio/AudioEngine.ts`, `synth.ts`, `UiSounds.ts`, `Ambience.ts`, `Distant.ts` (Stage 5), `analyze.ts`, `offline.ts`; `src/menu/scheduleScript.ts`, `introOffline.ts` |
| the street's hidden details (Stage 5) | `src/details/wind.ts`, `curtainSim.ts`, `photoPath.ts`, `find.ts` (pure, tested), `Curtain.ts`, `MailPhoto.ts`, `photoTexture.ts`, `HeroDetails.ts`; `core/Renderer.ts` `precompile` |
| tools | `tools/menu/` (`menu-e2e.mjs`, `details-e2e.mjs`, `pause-e2e.mjs`, `audio-measure.mjs`, `audiolab.html/.js`, `scout.mjs`, `framing.mjs`, `heropoint.mjs`, `sheet.mjs`) |

Edits in files that existed before (all small and anchored; other sessions' uncommitted work in the same files was left alone):

* `src/lab/PlayMode.ts`: an `intro` layer (offsets for position and rotation, a breathing gain, a hand-over gain, a movement gain) that `applyCamera` adds; while it is on, keys and mouse are ignored and canvas pointer lock is off. With the layer off the result is identical to before (differences ≤ 1e-15).
* `src/lab/PlayMode.ts` (again, 2026-12-24): `menu.sound` points the pause card at the menu's interface sounds (a `UiSounds` on `app.menu.audioEngine`, made when first needed); `syncMenu` also calls `duckStreet`, which dips the ambience bus while the card is up (§6f).
* `src/lab/LabApp.ts`: a `menu` field, the spawn override before `lab.build`, `menu.update(dt)` before the play layer, `play.overlay` in the two render calls.
* `src/main.ts`: builds the gate before the load and the director after it; no editor UI or HUD when `?menu`.
* `src/world/Lab.ts`: `spawnOverride` (use the start place, one preload) and `onLampsLoaded` (a lamp that streams in is held dark in the same frame).
* `src/core/Settings.ts`: audio defaults. `tools/perf/browser.mjs`: an optional `prepare(page)` hook.

## 9. Verification (2026-12-22)

See §12 for the measured results of the last full run.

## 10. Findings, decisions for the owner

1. **The road looks dry.** Wet asphalt with the lamp reflections would add a great deal at night, but it would also change the look of the whole game (and dry again at NEW GAME), so it is left alone. Your call.
2. **The scariest ingredient is missing on purpose:** a figure. The only person model in the repo is the Huntress (terms unconfirmed; reserved for Stage 6). If you want a silhouette under a lamp in the intro, tell me which model to use. The outage beat (§4) is built so a figure can stand in the dark gap it leaves.
3. **CONTINUE** is a stub until saving exists.
4. **Default entry** is still off (§2).
5. **The opening can be skipped** by any key after 1 s: a first-time player should probably see it once; an option to always skip is a one-line setting if wanted.

## 11. Next stages

2 the hand-over polish, 3 the hand and torch raised into view (needs ViewModel support), 4 the flashlight's flicker via `Flashlight`, a real click, the beam settling, near road first, 5 sound and details (a curtain moving in an upstairs window, a mailbox with a damaged photo or letter: **done, §6e**), 6 the hidden Evelyn appearance (later).

## 12. Measured results (last full run, 2026-12-22/23, headless Edge on the dGPU, 1920x1080)

All run by `PERF_PORT=5234 PERF_NO_HMR=1 node tools/menu/menu-e2e.mjs` (6 scenarios, **78 checks, all pass**); pictures and `report.json` in `captures/menu/stage1/` (git-ignored).

| Area | Result |
|---|---|
| Whole suite | `npx vitest run`: 31 files, **359 tests pass**. `npx tsc --noEmit`: clean. `npm run build`: ok (one chunk is over 500 kB; the game's bundle was already large). Regression: `tools/city/city-e2e.mjs` 6/6, `tools/perf/play-e2e.mjs` 37/37. `tools/menu/audio-measure.mjs`: all audio checks pass (levels, peaks, no clipping; opening peak -3.3 dB, calm -3.9 dB). |
| Start place | `lamp-street` accepted by the live city; 25 lamps within 170 m managed. |
| Look | At night; mean luma 0 (black) -> 0.7 (6.5 s) -> 1.6 (9.5 s) -> 6.6 (12.5 s) -> 10 (15.5 s) -> 19.5 (menu). The dusk version of the menu was about 75. |
| Camera | Glide: largest step 3.39 cm per 1/60 s, largest turn 0.038 deg per frame. After 21 s: 0.002 mm and 0.0019 deg per frame. Menu pose is the player's own aim, height +6.5 cm (off by 0 cm sideways, 0.02 cm in height, 0 deg heading, 0.006 deg pitch). Exposure returns to base. |
| Lamps | None lit before the first ignites; the three lamps ahead are out together around 14.8 s and all back by 19 s; every lamp is restored after the opening; a dead lamp shows a dark lens (brightest pixel 32 of 255, lit 255). |
| Menu | Hover, arrow keys, open/close/back/denied sounds, sliders change the live audio level and click 10 detents, toggles, presets, credits (lists the licensed work), CONTINUE "No saved game", EXIT fades the sound to 0.0097 and Return brings it back to 0.623. Console clean throughout. |
| Real time | The opening takes 22.85 s of wall clock for its 22 s script. Frame intervals over the opening and NEW GAME: p50 12.1 ms, p95 18.2, intro p99 18.3. Two single frames of 145 ms (at 4.45 s and 10.25 s) and one 855 ms frame in the first 0.1 s (screen black); none is a shader compile, the cover or the streamer, and the cause is **not identified**. |
| NEW GAME | States in order, once each, at 1.22 / 3.50 / 5.51 s (spec 1.2 / 3.5 / 5.5 +-0.12). Double click starts it once; a held W and a mouse swing do nothing until the hand-over; the torch switches on once; the eye lowers 6.3 cm to 1.45 m. |
| Sound | Strict autoplay (simulated: sound refused until a key): the opening still plays without a stall, the first key starts the sound and skips. The gate starts one AudioContext on the click. |
| Reduced motion | Calm 11.5 s opening, camera stays within 1.3 mm, calm styling on. `?intro=0` opens the menu at the final pose; `?env=dusk` gives the dusk. |

**Not verified:** how it sounds to a person; a real mouse with pointer lock; real play in Edge or Chrome; frame times on the Radeon 780M; the `tools/menu/audiolab.html` page itself (its code is the same engine the measurement uses). The browser pane cannot capture the mouse, so input was simulated.
