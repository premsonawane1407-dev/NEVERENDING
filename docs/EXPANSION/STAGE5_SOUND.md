# Stage 5: the sound system

The owner's audio brief of 2026-12-26 ("cinematic horror game audio design": player Foley, breathing and body, interactions, the torch, the town's
atmosphere, psychological sounds, her sounds, stingers, the chase and hiding, plus four ideas of his own: sounds from inside houses, a breath behind a
window, hiding audio, and a rare silence) is built in parts, one pull request each:

* **5a (this part): your own body.** Recorded footsteps by ground and gait, clothes, jumps and landings, a skid when you stop short, walking into a
  wall, breathing that follows effort, fear and hiding, a heart that is heard only when it pounds, and the room's reverb indoors.
* **5b: the town and the houses** (built 2026-12-26, "The town" below): the street heard through the walls indoors, a house settling round you,
  something moving inside a house you pass, a breath behind a window, footsteps behind you that stop when you stop, and the rare silence.
* 5c: her: her feet by ground, breath and voice by state, presence sounds, stingers built as the brief asks, hiding and the chase.

Everything the game made before stays: the menu's and the street's synthesised sounds (`src/audio/synth.ts`, `Ambience.ts`), the saw
(`src/hunt/HuntAudio.ts`), the doors (`DoorAudio.ts`) and the music. Where a recorded sound replaces a built one, the built one still plays until the
recordings have loaded, so a slow connection never leaves the game silent.

## Where the recordings come from

Only CC0 and CC BY recordings (the repository and the site are public). `tools/assets/sfx.json` lists every source and every bank;
`node tools/assets/sfx.mjs` reads each source's own page and refuses it unless the page states CC0 or CC BY 3.0 / 4.0, downloads it (Freesound: the
public high-quality preview, which needs no account), cuts long takes into single events where the level rises out of the floor, starts each event at its
onset (so a step lands on the frame it is played), rejects cut-outs that are two events run together or whose hit comes late, limits each event's first
peak by 6 dB with a look-ahead limiter (Foley is limited in a mix: a footstep's first millisecond is 20 dB above its body), levels it, and puts each
bank's events end to end in one Opus file (`public/assets/audio/sfx/<bank>.ogg`, 20 to 300 KB each). The places of the events go in
`src/audio/sfx.data.ts`, the sources in `assets/manifest.json`, and `tools/assets/credits.mjs` turns those into the credits.

Sources for 5a: 29 Freesound recordings (all CC0: walks on concrete, asphalt, grass, gravel, wood, hollow boards, tiles and dry leaves, two
runs on concrete, a run on tiles and one on gravel, quiet rubber soles indoors, and twelve breathing recordings, female and male, calm, out of breath,
frightened and gasping) and 9 OpenGameArt packs (CC0, CC BY 3.0 and 4.0: single footsteps, cloth and leather, landings, a heartbeat). Not used:
Pixabay, Mixkit and Sonniss (their licences forbid sharing the files themselves, which a public repository does), and anything CC BY-NC or with no
readable licence.

The build machine cannot listen. Each source was chosen by its description and tags, and checked by its waveform and spectrum (a contact sheet of every
take and every cut-out, looked at before it went in); `tools/audio/body-render.mjs` then renders scenes and checks the numbers.

## Footsteps (`src/audio/body/Footsteps.ts`)

* **One recording set per ground and gait.** The grounds are the game's own (`PlayerController` Surface: asphalt, concrete, grass, dirt, wood, tile).
  Walking uses takes of walking, running and sprinting use takes of running (a heavier heel strike and a shorter roll: walking at 1.2 to 1.6 m/s and
  running from about 2.5 m/s are different movements, Nilsson and Thorstensson, "Ground reaction forces at different speeds of human walking and
  running", Acta Physiologica Scandinavica 1989), and creeping (crouched) uses a take of soft rubber soles set down slowly, 13 dB under a walk and
  low-passed at 2.4 kHz because a foot set down slowly has no click (Thief and Hitman make crouching the quiet way to move; in this game she hears less
  of it too, `SoundEvents.ts`).
* **Never the same take twice running**, and in a bank of five or more none of the last two: the "random container" of Wwise and FMOD, the standard
  answer to the machine-gun effect (Stevens and Raybould, "The Game Audio Tutorial", 2011, ch. 2). Each step also varies by up to 4 % in pitch and 1.5 dB
  in level. Every main bank has at least 18 takes (up to 99).
* **Left and right differ:** the second foot is 1.5 % lower and each foot is its own source a hand's width to its side, so from behind the shoulder the
  left foot is heard on the left.
* **Walking backwards** the toe lands first, then the heel 70 ms later.
* **Sweeteners**, as AAA footstep systems layer them (the body of the step, then grit, debris and cloth: The Last of Us, Resident Evil 2 (2019); Farnell,
  "Designing Sound", MIT Press 2010, the footsteps chapter): grit under the sole on the road now and then, leaves on soft ground, cloth on a third of
  walking steps and on every sprinting one, a hollow board now and then indoors (a house floor is boards over joists).
* **In step with the body.** In first person the steps come from the stride count (`PlayerController.onFootstep`); from behind the shoulder they come
  from the figure's own foot plants (`HumanAnimator.onFootfall`), so the sound lands when the foot you see lands.
* **Jumps and vaults** (the motion-capture clips) make their own sounds at the clip's moments (`clipFoley.ts`): the push-off when the hips rise fastest,
  the landing where their fall is stopped hardest, read from each clip's hips. A heavy landing has the second, lower thud of the knees and trunk taking
  the weight about 0.1 s after the feet (Devita and Skelly, "Effect of landing stiffness on joint kinetics and energetics in the lower extremity",
  Medicine and Science in Sports and Exercise 1992), and is a noise she can hear.
* **Stopping short** from a run skids; **walking into a wall** is the body and its clothes against it.
* Level: measured against the street's wind bed (`tools/audio/body-render.mjs`), the loudest 50 ms of a walking step is 5 to 8 dB above the bed
  (heard, not loud), running 8 dB, creeping 9 dB under walking.

## Breathing and heart (`src/audio/body/Breathing.ts`)

* **Rate:** 12 to 16 breaths a minute at rest, a few more walking, up to 44 sprinting (an adult at rest breathes 12 to 20 times a minute; hard exercise
  40 to 50; Guyton and Hall, "Textbook of Medical Physiology", the respiration chapters).
* **Out of breath after the effort, not only during it:** an oxygen debt builds while sprinting and drains over tens of seconds (the fast part of the
  debt after exercise has a half-time of about 30 s: Gaesser and Brooks, "Metabolic bases of excess post-exercise oxygen consumption", Medicine and Science
  in Sports and Exercise 1984). Measured: the breath after a 12 s sprint stands about 15 dB above where it is 25 s later.
* **Fear** speeds the breath and makes it shallow and uneven (Masaoka and Homma, "The effect of anticipatory anxiety on breathing and metabolism in
  humans", Respiration Physiology 2001). **A fright** (the first sight of her, being found) first stops the breath for one to two seconds, then a gasp,
  then panting (the startle and freeze response).
* **Hiding:** slow, quiet breath through the nose, muffled (a low-pass at 1.4 kHz: a hand or a door in front of the mouth), now and then a deeper one
  slipping out; held completely while she is within 4.5 m, let go fast once she has gone. (Alien: Isolation and Outlast build their hiding on the
  player's own held breath.) The breath is not, for now, a noise she can hear: that would change her hearing, which is stage 4's.
* **Voice:** the breath is a woman's for the Survivor and a man's for Daren and the Man in the Suit (`protagonists.ts` build).
* **The heart:** about 64 beats a minute at rest, up to 168 with fear or exhaustion; heard only when it pounds, and fading to 40 % if it pounds for more
  than about 20 s, so it is never a steady drone (the brief: "must not become an annoying continuous effect"; Dead Space and Outlast keep the heart for
  the peaks). The screen's pulse at the edges follows these beats.
* The breath and the heart are in the head (no panner), the feet in the world.

## Rooms (`AudioEngine.setSpace`)

Every sound's reverb send goes to the street's long fog tail outdoors and to a small room's short, dense one indoors, crossfading as the listener
crosses a doorway (half a second). The room is 0.55 s to -60 dB with early reflections from 3 to 12 ms (furnished living rooms and bedrooms measure 0.4
to 0.6 s: Diaz and Pedrero, "The reverberation time of furnished rooms in dwellings", Applied Acoustics 2005). This is a listener-based reverb zone, the
usual way games switch the space (Wwise's auxiliary sends by environment). A limiter at -2 dBFS now ends the mix, so nothing that plays at once can clip
or spike (the brief: "protect the player's hearing"; a -1 to -2 dB true-peak ceiling is the loudness practice for games, Sony ASWG-R001 and EBU R 128).

## The town (`src/audio/town/TownSounds.ts`, stage 5b)

* **The street through the walls.** The street's own sounds (the wind bed, the wires' hum, the lamps, the far noises) now go through `AudioEngine.street`,
  which closes a low-pass to 650 Hz and drops 12 dB as you go into a house: walls and windows stop the highs far better than the lows (the mass law,
  about 6 dB more loss per octave; an outside wall with windows keeps out 25 to 35 dB at 1 to 2 kHz but only 10 to 15 dB at 125 Hz). Measured: the street is
  9 dB quieter indoors, and darker.
* **A house settling round you** (indoors only, every 9 to 26 s): a floorboard or the frame creaking, the wood ticking, a pipe knocking in the walls,
  placed 2.5 to 5.5 m away, low or up by the ceiling, in the room's reverb. RE7's Baker house creaks round the player all the time, quietly; abandoned
  wooden houses settle as the temperature drops at night.
* **Something inside a house you pass** (the owner's idea): when you are 3.5 to 16 m from a walk-in house, now and then (about once a minute near houses,
  the same house at most every four minutes) something is heard inside it through its walls: a few slow footsteps on boards, a chair pushed back, something
  heavy dragged, a creak, a thud, scratching, or three knocks from inside. All through a 750 Hz low-pass (a wall).
* **A breath behind a window** (the owner's idea): passing within 2.6 m of a window, 30 % of the time (at most every 3.5 minutes), slow breathing from
  just inside it, through a 2.2 kHz low-pass (single glazing). It stops the moment you look at the window, or walk on. No jumpscare.
* **Footsteps behind you that stop when you stop** (the brief, "footsteps that stop when the player stops"): after two and a half minutes of play,
  then every five to nine, once you have walked twelve seconds without stopping: a second set of steps 8 m behind you, a quarter of a second after each of
  yours, on the same ground. When you stop they take one more step, then nothing. When you turn to look they are gone. (Silent Hill's echoing steps;
  P.T.; the doubled footsteps of countless ghost stories.)
* **The silence** (the owner's idea): after four minutes, then every six to twelve: the street, the far noises and the music fall away over a few seconds
  to almost nothing (measured: 28 dB down) and stay there five to eight seconds; then one far sound breaks it, behind you, 25 to 43 m off (a slammed door,
  a metal bang, or a dog), and everything comes back slowly.
* **Pacing.** None of it while she hunts, while a street scare or the first meeting plays, or while you hide; one at a time, at least 28 s apart; each
  kind has its own rarity (`TOWN`). The brief: "rare and unpredictable ... build anticipation through long periods of relative silence".
* New recordings (all CC0, Freesound and OpenGameArt): floor creaks (4 takes), chairs on wooden floors (3), dragged furniture, scratching at wood, a
  knocked pipe, knocks on doors (2), a man's slow breath for the window, wood knocks and far slams (rubberduck's CC0 packs), a big dog barking 30 to 40 m away.
* Checked: `tests/unit/TownSounds.test.ts` (pacing, rarity, indoors and outdoors, banks); `tools/audio/town-ingame.mjs` in the running game (the
  silence falls and comes back, the steps behind follow and stop, a house is heard, indoors the room reverb and the settling); `tools/audio/town-render.mjs`
  renders five scenes to WAV and measures them (in `bodylab.html` too).
* **For the owner's ears:** whether the breath at the window and the steps behind are too loud or too quiet, and the silence's length.
* Not built: rain and storms (stage 6 brings the weather, and its sound with it), the torch's own sounds (the torch has no switch or battery in play yet),
  a voice calling or a whisper (no CC0 recording good enough yet), sounds from upstairs (the houses have one floor).

## Listening and checking

* `npm run dev`, then open `/tools/audio/bodylab.html`: a button per scene renders it and plays it.
* `PERF_PORT=5233 PERF_NO_HMR=1 node tools/audio/body-render.mjs` renders thirteen scenes (a walk on each ground, creeping indoors, running, a sprint and
  getting your breath back, a jump, a fright, hiding while she passes, a man out of breath), saves each as a WAV in `captures/audio/body/`, and checks:
  no clipping, steps above the wind but not loud, creeping much quieter than walking, the breath after a sprint heard and calming, held while she is near,
  a fright's gap then gasp.
* Unit tests: `tests/unit/BodySound.test.ts` (banks exist and are large enough, no repeats, gaits, feet, landings, the clip moments, breath rates,
  oxygen debt, the fright, hiding, the heart).

**For the owner's ears** (the machine could not listen): the breath recordings (whether any sounds wrong for the Survivor), the creeping take on wood,
the asphalt steps (soft sneakers), and the landings.

## Left for 5b and 5c, and not yet possible

* Surfaces the game does not have yet: carpet (a CC0 carpet walk, Freesound 234855, is picked out; rugs first need a floor surface of their own), broken glass, metal, mud, wet
  pavement (stage 6 brings rain and wet roads).
* Swallowing, throat and pain sounds after a fall; brushing against walls and pushing through bushes; stairs (the houses have one floor).
* Everything in 5c above.
