# Stage 5: the sound system

The owner's audio brief of 2026-12-26 ("cinematic horror game audio design": player Foley, breathing and body, interactions, the torch, the town's
atmosphere, psychological sounds, her sounds, stingers, the chase and hiding, plus four ideas of his own: sounds from inside houses, a breath behind a
window, hiding audio, and a rare silence) is built in parts, one pull request each:

* **5a (this part): your own body.** Recorded footsteps by ground and gait, clothes, jumps and landings, a skid when you stop short, walking into a
  wall, breathing that follows effort, fear and hiding, a heart that is heard only when it pounds, and the room's reverb indoors.
* **5b: the town and the houses** (built 2026-12-26, "The town" below): the street heard through the walls indoors, a house settling round you,
  something moving inside a house you pass, a breath behind a window, footsteps behind you that stop when you stop, and the rare silence.
* **5c: her** (built 2026-12-26, "Her" below): her bare feet by the ground, her breath and voice for each of her twelve states, the stings built as
  the brief asks, hiding (her steps come, stop and go, and the street falls away as she nears), the chase, and the sounds of stage 4's thrown things and blocked doors.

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
* Rain: see "Rain" below (stage 6).
* Not built: a voice in the town calling or whispering (her own words are hers alone, "Her words" below), sounds from upstairs (the houses have one floor).

## Her (`src/audio/her/`, stage 5c)

* **Heard before she is seen, and what is heard says what she is doing** (`HerVoice.ts`). Her breath and voice follow her state of mind (the hunt's
  twelve words, `Hunt.mind`): wandering or on patrol a slow heavy breath every 3.5 - 5.5 s (an adult at rest breathes 12 - 16 times a minute: Guyton and
  Hall); and only when she has known nothing of you for 45 s and is more than 11 m off, now and then, humming to herself (at most every 80 s);
  suspicious, the breath stops for a moment and she sniffs; investigating, sniffing and breathing; searching, a harder breath and a grunt as she pulls
  things about; stalking, a slow breath with now and then a hiss through the teeth; the charge, a growl and then panting every 0.6 - 0.8 s, in time with
  her running (runners lock breath to stride: Bramble and Carrier 1983); a blow or a shoulder into a blocked door, an effort grunt; struck by a door, a
  groan; lost you, one snarl; giving up, a long breath out, then quiet. References: Alien: Isolation (the alien's sounds tell the player what it is
  doing: PC Gamer, "Seeing with your ears: the audio of Alien: Isolation", 2014); Resident Evil 2 (2019, Mr. X's steps give his place away through the
  walls); Outlast (the pursuers' breathing and grunts); Dead by Daylight (The Huntress hums a lullaby heard further off than her heartbeat radius, so she
  is heard coming before she is near: deadbydaylight.wiki.gg, "Terror Radius" and "The Huntress"). Our humming is an ordinary folk tune of the singer's own.
* **Her bare feet** by the ground under her (`lab.ground` at her feet): wet slaps on the road, concrete and tiles, a heavier thud on boards, soft on grass
  and earth; louder and lower as she runs (about 2 dB per m/s above a walk). On boards her weight sometimes makes a board creak a moment after the foot.
  Heard from her feet and her head (two HRTF panners), muffled by a building between you, as her saw is.
* **Hiding** (the owner's idea): her steps are her real ones, so they come, stop where she stops and go. Through a cupboard's doors they lose their
  top (a 1.6 kHz low-pass, 5 dB down: thin boards and the gap between the doors, after the mass law for 15 - 20 mm of wood, Long, "Architectural
  Acoustics", ch. 9); under a bed nothing is between you. As she comes within 9 m of where you hide the street and the music fall away (to 15 % at 2.5 m),
  so what is left is her, the boards and your held breath (5a), and they come back as she goes. Alien: Isolation's lockers do the same. Measured:
  the street bed at -40 dB falls to -58 dB as she stands by the cupboard.
* **Stings** (`Stinger.ts`), built each time from parts so no two are the same: the street and the music go in the same instant (20 ms) and come back
  over 3.5 s; her own sound (a hiss when she is close, a growl when she finds you); a recorded low boom with a hard front; a texture, never the same
  kind twice running (a dissonant stab, scraped metal, or the game's own unresolved string cluster); the reverb tail. The silence comes with the hit,
  not as a short gap before it: a gap of 30 - 300 ms in the background just before a startling sound weakens the startle (gap prepulse inhibition: Ison
  and Hoffman 1983; Turner et al. 2006); a startle grows with level and a rise under 10 ms (Blumenthal et al. 2005, "Committee report: guidelines for
  human startle eyeblink EMG studies"). Found in hiding, the silence before is long (the street has been going as she came), which is safe. Loudness:
  peaks about 16 dB over the street bed and under the engine's limiter (measured -2.4 dBFS at the loudest); each sting within two minutes of the last is 3 dB
  quieter, to 9 dB down (a startle habituates: Davis 1970; repeated loud stings only tire: Sony ASWG-R001), and a second within 6 s is the small one,
  with no boom. Kinds: seen, close (seen within 6 m), found, again. Cat People (1942, the bus), Psycho (1960, the strings), RE2 (2019), Alien: Isolation.
* **Her weeping between hunts** (`WeepSound.ts`; the encounter is `hunt/scares/Weeping.ts`, PR 39): real crying (Freesound 241544, CC0, by
  the singer whose growls and grunts are hers in the hunt, so it stays one voice; and 127005, CC BY 4.0, an actress's sobbing), in six-second stretches
  that follow one another with a crossfade, never the same twice running. It comes from where she stands, at her head, through her hands (a low-pass at
  4.5 kHz: hands over the mouth cut 2 - 8 kHz by 5 - 15 dB, as the face-covering measurements show, Corey et al. 2020, JASA 148(4)), so it is heard down
  the street before she is seen (Left 4 Dead's Witch, Silent Hill's crying in the fog). Disturbed, she cries harder (up to 5 dB, a little quicker).
  When the meter fills, the crying stops dead mid-breath and the street and the music fall away in the same moment (to 15 %): the silence is the
  warning; they come back two seconds after the hunt begins. Checked: `tools/hunt/weeping-check.mjs` in the running game (the crying plays at her, stops,
  the street falls to 0.15 and comes back), and two rendered scenes (`weeping_then_the_silence`, `weeping_alone`). **For the owner's ears:** the crying.
* **Her words** (`HerSpeech.ts`, the owner on 2026-12-26: "Start her speech"). Five short lines, all from one performer, Reitanna on Freesound
  (CC0): the same woman whose growls, grunts and soft crying are hers in the hunt, so her voice stays one voice. They are fragments of her last
  night, as Fatal Frame II's ghosts mutter what they said before they died ("It hurts", one "calling out for a lost loved one": Dread Central,
  "Dissonant Voices: the unsettling sounds of Fatal Frame II"); and a hunter that talks as she searches says where she is, as Marguerite Baker does
  in Resident Evil 7 and Eddie Gluskin in Outlast: Whistleblower.
  * **"Where are you?"** searching for you once she has lost you, called out (a raised voice, heard to 18 m): still looking for the man who never
    came to the table.
  * **"I know you're here."** drawn out, when you are hidden and she searches within 8 m of the place you are in; through a cupboard's doors it loses
    its top like her steps. Hidden, she never asks where you are.
  * **"Don't be afraid."** low, while she stalks you slowly, inside 7 m: his words from that night in her mouth.
  * **"Please."** now and then inside her weeping (one stretch in four, never the first, never within 22 s of the last, through her hands), and once
    in the Escape ending's last shot, 2.4 s in, where the player leaves her on the sidewalk (`WeepSound.plead`).
  * **"Yes?"** in the memory in his house, as she turns to whoever has come in (the 'look' beat, 0.75 s in, as her eyes come round). Heard as the
    memory is seen: close, the top taken off (4.2 kHz) and more of the room in it, as Silent Hill 2's and Resident Evil 7's flashbacks set their
    voices back from the present (`HerSound.remembered`, hooked to `app.story.onMemoryBeat` in HuntHost).
  * **Sparse.** Each line at most once a hunt, any line at most every 70 s, at most two a hunt, never the same line twice running; a line takes the
    place of a breath and the breath waits after it. Never in the charge or the attack: Alien: Isolation's alien and Resident Evil 2's Mr. X say
    nothing, and words in the chase would blunt it. Repetition is what tires players of game voices (Valve's rule-based dialogue remembers what
    was said and does not say it again soon: Ruskin, "Rule databases for contextual dialog and game logic", GDC 2012; PC Gamer, "Which NPC bark
    are you most sick of hearing?").
  * **Levels.** A normal voice is about 60 dB(A) at 1 m and a raised one about 66 (ISO 9921), falling 6 dB per doubling of distance, so a murmur is
    lost in a night street's bed beyond 8 - 10 m and a call carries about twice as far. Measured in the renders: the call stands about 5 dB over
    the street's bed in the speech band (0.5 - 3 kHz) at 11 m, "don't be afraid" about 5 dB over it at 6 m, "I know you're here" well over the
    held-back street at 4 m through the cupboard.
  * **How the takes were chosen** (the build machine cannot listen): by the performer's own titles and descriptions, then checked with an offline
    speech recogniser (PocketSphinx) aligning the expected words, and by pitch and level. The "come to me" takes were left out: they are pitched
    up at 420 - 570 Hz, an excited call, not her. Her speaking pitch in the chosen takes is 190 - 300 Hz, the same voice as her crying.
  * Checked: `tests/unit/HerSpeech.test.ts` (the banks, each line in its state and range, never in the charge, the limits, a new hunt lets her
    speak again); `tools/audio/her-render.mjs` six more scenes (`where_are_you`, `i_know_youre_here`, `dont_be_afraid`, `weeping_please`,
    `escape_ending_please`, `memory_yes`), each line said once where it should be.
  * **For the owner's ears:** whether each line sounds like her and not like someone playing a game (the "where are you" and "I know you're here"
    takes were recorded while the performer played horror games; "don't be afraid" and the pleas are acted), and the "yes?" in the memory.
* **The chase**: her growl, her panting in time, her heavy running steps and the saw (HuntAudio), over your own panic breath (5a); the music steps back
  in the charge as before (MusicPlan, the RE rule).
* **Stage 4's things** (`ThingSounds.ts`): a thrown thing swishes as it leaves your hand and lands by what it is (the picture frame's glass breaks, the
  kettle and pot clatter and ring, the alarm clock's bell jangles, the candlestick knocks and rolls), placed where it lands and through a wall when one is
  between you; a blocked door: the drag of the piece into place, each shoulder into the door (a slam on the wood and the piece scraping), and at the last
  the frame cracking and the piece skidding; a window (4e): the old sash dragged up in its frame, then a body over the sill and down. Farnell, "Designing Sound", ch. 31: the material decides the ring.
* New recordings (Freesound, all CC0 but one CC BY 4.0, "female heavy breathing angry anxious" by jerry.berumen, credited): bare feet on wet tile, on
  hardwood and parquet, on an earth path; her breath, panting, hisses, grunts, growls, groans, a sigh, sniffing, humming (two singers); stings (two
  booms, a piano shock, two orchestral stabs, two scraped metals); rubberduck's CC0 packs on OpenGameArt for glass, metal, wood, pot, bell, door slams
  and cracking, and the swish.
* Checked: `tests/unit/HerSound.test.ts` (every bank exists, each state's sounds, the humming's rarity, the feet by ground, the stings coming down);
  `tools/audio/her-render.mjs` renders thirteen scenes to WAV and measures them; `tools/audio/her-ingame.mjs` in the running game (her steps and breath
  play as she hunts, her states run dormant, stalking, pursuing, attacking, recovering; a sting ducks the street to 0.12 and it comes back; the thrown
  things and blocked doors are hooked).
* **For the owner's ears:** her voice above all (it must sound like one grown woman, not a cartoon: the growls and grunts are from one performer, the
  breaths from two), the humming, and how loud her steps are at 7 m (measured only 4 dB over the street bed).
* Not built: her clothes, the saw dragged on the ground. (Her words: above.)

## The torch (`src/audio/body/TorchSound.ts`, `src/fx/TorchFault.ts`, stage 5d)

* **The switch, recorded.** F in first person; from behind the shoulder T (F there is "use", and before this the torch also went on and off whenever
  you used a door from behind the shoulder). The tail button clicks as it goes down and, 0.1 to 0.2 s later and about 5 dB quieter, as the thumb lets
  it come back up; off and on sound the same, as a real clicky switch does. 40 single clicks from two recordings (Freesound 366897, a torch's clicky
  button pressed a dozen times; 711427, a small torch's rubber button on and off; both CC0), never the same twice running. Heard from the torch itself
  (the right hand in first person, her hand from behind the shoulder), close and almost dry. Measured: the click stands about 10 dB over the street's
  bed in its loudest 5 ms, under the limiter.
* **A loose contact, not a curse.** Fenix's own troubleshooting guide puts a torch that flickers, "shines intermittently or fails to turn on" down
  to dirty or loose contacts and a loose tail switch, and dimming (not flicker) down to the batteries. So a fault starts only from a jolt: a heavy
  landing (35 %), any landing (15 %), walking into a wall (25 %), a blow from her (60 %), now and then a footfall at a sprint (0.6 %); never in the
  first two and a half minutes, never twice within a minute and a half, never on a calm walk. It flickers for 0.35 to 1.1 s, the contact open and shut
  (held levels, never half: a contact is made or it is not), each break a tiny tick inside the barrel (the first 18 ms of a click, far quieter).
  A third of the time it ends dark. Then, after 1.3 to 2.4 s, the hand slaps the torch (two knocks of a metal torch in the hand, Freesound 473984,
  CC0, film Foley, and the arm's cloth), which brings it back most of the time; a second slap always does. A click of the switch seats the contact
  at once (off and on, two clicks). The light, its haze and the halo round the lens all follow (Flashlight.gain, ViewModel.setBeam).
* **Reduced flashing** (Settings, accessibility): one smooth dip instead of the strobe, and going dark is a fade, with no ticks.
* **No hum.** A torch makes no sound while it shines (an LED or a bulb on a battery is silent at arm's length), and the brief asks that it never
  sound "artificially electronic all the time". The electrical buzzing belongs to the street's lamps (already in `Ambience.ts`).
* Checked: `tests/unit/TorchFault.test.ts` (only jolts start a fault, the waits, ticks at breaks, ending lit or dark, the slap and the click bring it
  back, reduced flashing has no strobe, switching off clears it, the banks); `tools/audio/torch-render.mjs` renders four scenes and checks them.
* **For the owner's ears:** the clicks (whether they sound like a big metal torch: the recordings are of small ones) and the slap.
* Not built: dropping and picking up the torch, and changing its batteries (the game has no batteries and the torch is never dropped yet).

## Doors (`src/audio/DoorAudio.ts`, stage 5e)

* **Recorded, and one house's doors.** The doors were built from noise until now; they are now real house doors, most from one field recordist's
  set of interior residential doors (Freesound, kyles, all CC0: 637490 a knob and spring latch opened and closed gently with the hinges creaking,
  637492 a solid interior door opened and shut, 637484 a door's hinges creaking as it is opened slowly, 637489 a stuck knob rattled, 407308 an old
  squeaky handle turned, 407309 a deadbolt locked and unlocked with an old key), with a locked knob tried in a studio (216875) and in a hallway
  (235473), and two slams (136537, a theatre's internal door; 138084, a door slammed in a small room). Recorded close, so the room the game puts
  round them is the house's own.
* **Layered the way a door works** (Farnell, "Designing Sound", the door chapter; the same order as a Foley artist performs it): open is the
  handle (half the time), the latch drawn back, and the hinges creaking as the leaf swings (70 %); an inside door is the latch and the creak; a door
  drifting open on its own is one long slow creak (4 s takes: the stick-slip of a hinge comes slower when the leaf moves slowly); shutting is the
  leaf on the frame and the latch going home; a slam the same done hard, with the latch rattling; locked is the knob turned against the lock and the
  leaf knocking in its frame; unlocked is the bolt thrown back. Each layer varies in time (15 %), pitch (5 %) and level (1.5 dB), and no take plays
  twice running. A front or back door is played 10 % lower in pitch and its shut 4 dB lower (a heavier, thicker leaf rings lower: Farnell, ch. 26).
* **Level** kept where the game was balanced with the built doors: each sound is trimmed so its loudest 50 ms is within 2.5 dB of the built one
  (`DOOR_TRIM`, measured by `tools/audio/door-render.mjs`). Until the recordings have loaded, the built doors still play.
* Checked: `tools/audio/door-render.mjs` (five scenes, recordings against the built ones, no clipping, the slam the loudest); the banks in
  `tests/unit/TorchFault.test.ts`.
* **For the owner's ears:** the creaks (whether they are too much: a door that creaks every time can get old), and the slam.

## Drawers (`src/gameplay/Drawers.ts`, `Furnisher.splitDrawers`, stage 5f)

* **The chests of drawers open.** The brief asks for opening drawers and searching cabinets, and until now nothing in a house opened. The chest
  of drawers' scan (Poly Haven `drawer_cabinet`) keeps each of its four drawers as a closed box of its own inside the merged mesh, so the mesh is
  cut at load into the carcass and the drawers (connected pieces that reach the front, span the width and are a slice of the height), sharing
  the model's vertices. E (F behind the shoulder) on a drawer: "Open the drawer" pulls it two thirds of its depth (28 cm) in 0.6 s, fast and then
  slowed by the hand at the end of its runners; "Close the drawer" pushes it home in 0.5 s, gathering speed into the knock. An open drawer is
  solid. The bedside tables' drawers are part of their meshes, so they stay shut.
* **Heard, and by her.** An old, heavy, deep wooden drawer, opened and shut four times (Freesound 452614, kyles, CC0): the open is the slide on
  wooden runners, the close the slide and the knock home, timed to the push. Each is a small noise in the sound record (0.16), enough to be heard
  from the next room.
* **Empty.** An abandoned house has been gone through before you. Resident Evil 7 and Village open drawers and cabinets that are mostly empty;
  Outlast 2, Visage and Amnesia: The Bunker make you listen while you search.
* Checked: `tools/city/drawer-shots.mjs` in the running game (a furnished house, the prompt, out and back, the collider, the sound record, the
  recordings played; pictures shut, half way, open and shut again).

## Carpet, broken glass and iron (`Footsteps.ts`, `src/gameplay/BrokenGlass.ts`, stage 5g)

* **Bedrooms are carpeted.** Most American houses of the kind on this street carpet the bedrooms and keep tile in the kitchen and bathroom
  and boards elsewhere; `shell.ts` FLOOR_OF gives bedrooms a carpet floor patch, drawn as an 8 mm pile over the boards (ambientCG
  Carpet016, CC0) with worn traffic lanes and faded stains in the shader. A step there is a recorded carpet walk (Freesound 234855 mlsulli,
  761118 izzylikesnoise, both CC0; 24 takes), low-passed at 2.2 kHz and 5 dB under the boards: the pile takes the click of the heel.
  Carpet is the quiet floor in Thief, Splinter Cell and Hitman too.
* **Broken glass is a layer, not a floor.** Glass lies on a floor, so a step on it is that floor's own step with the crunch over it, every
  step, louder at a run and still heard creeping (the shards break under the weight, which slow feet still do). That is how Resident Evil 2
  (2019) and The Last of Us Part II layer debris over the surface step, and how Splinter Cell made glass a trap for a careful player.
  Recordings: walks over broken glass (Freesound 708199 RileyB711, 757830 LukaCafuka, 376459 Mystikuum, all CC0; 42 takes). Her steps
  crunch on it too, so you can hear where she is.
* **Where the glass is.** In a neglected house a picture frame has fallen off the wall and its glass lies broken a hand's width out from it;
  a thrown picture frame breaks where it lands. The shards are thin slivers, mostly small with a few large, a little transparent and
  catching the torch.
* **Iron underfoot: the storm-inlet grates.** The road's drain grates (`Grading.ts` GRATE, at the gutter's sags) read as metal: the sole's
  own step with the ring of the iron, and now and then a loose lid that clanks a second time (Freesound 365411 RutgerMuller, a loose
  manhole lid stepped on at night, CC0; 30 takes). A walk on iron plating (one continuous take) was tried and dropped: no single steps
  could be cut from it.
* Checked: `tools/audio/floors-ingame.mjs` in the running game (a bedroom walked across plays the carpet takes; glass scattered and walked
  over plays the crunch over the carpet; a grate on the street reads as metal and plays the clank; pictures in `captures/floors/`).
  Unit tests: `tests/unit/FloorSounds.test.ts`.

## Rain (`src/audio/town/RainSound.ts`, stage 6)

The rain itself is stage 6a (`docs/EXPANSION/STAGE6_LOOK.md`): a drizzle while the street is quiet, heavier while she is out, heavier still in
the final pursuit, building and easing over tens of seconds. Its sound follows `app.lab.weather.rain` (how hard) and `.wet` (how wet the road is).

* **Three recordings, not one turned up.** Light rain is separate drops; heavy rain is drops running together into a roar. A quiet recording
  of a downpour does not sound like a drizzle, so each strength has its own recording, crossfaded by how hard it rains: a drizzle in a courtyard
  (Freesound 171980 conleec), steady rain on a street (454143 kyles) and a downpour on concrete and trees (717843 TRP), all CC0. Red Dead
  Redemption 2 and The Last of Us Part II layer their rain by intensity the same way. Levels follow the real ones: light rain is about 40 dB at
  the ear and heavy rain 50 to 60 dB, against footsteps at 40 to 50 dB a metre off, so in a drizzle your steps stand clear and in a downpour they
  are only just heard (measured in `tools/audio/rain-render.mjs`).
* **No loop is heard.** Each bed is two takes of the same recording from different places in it, panned apart (a wide, steady bed from one mono
  file, as the street's wind is made), and each take restarts at a random place with a 2.5 s crossfade before it ends.
* **Through the walls.** The street's rain goes through the street's path, so in a house it is muffled and lower (the mass law, as for the rest
  of the street), and the town's silence takes it away with everything else.
* **The roof over you.** In a one-storey house the roof is on the other side of the ceiling, and rain on a light roof is one of the loudest
  sounds indoors (building acoustics measures it as "rain noise", ISO 10140-1 Annex K and ISO 10140-5). Indoors you hear the rain on the
  roof from the room under it: the soft patter of light rain (466241 richwise, from a loft) and the drumming of heavy rain (428603
  Erbsland-Music, from a room directly under the roof), both CC0.
* **The pane.** Indoors within 3 m of a window, the drops on its glass (872569 Anya_Media, heavy rain on a roof window recorded under it, CC0,
  lowered and filtered, since a wall's window takes fewer drops than a roof's), placed at the window and louder as you near it.
* **The downspout.** Outside, within 14 m of a house, its downspout pours into a puddle at the corner nearest you (124976 alienistcog, CC0).
  The gutter fills over about 25 s of rain and drains over about a minute and a half, so it keeps running after a shower eases.
* **Wet steps.** Once the road is wet (`wet` above 0.45), each of your steps on asphalt, concrete or a grate gets a short splash of the sole on
  the film of water, louder at a run (walking on wet asphalt, 539556 Federico_Casazza, CC0; 30 takes). Her bare feet already slap.
* **What it does to her** is the rain's own (`Hunt.masking`, stage 6a): the hiss masks quiet sounds.
* Checked: `tests/unit/RainSound.test.ts` (banks, levels by strength and place, the gutter, wet steps); `tools/audio/rain-render.mjs` renders
  seven scenes (a drizzle and a downpour walking in the street, the rain building, going indoors in a downpour, a drizzle indoors, a downpour
  indoors by a window, by a downspout) and measures them: the rain grows by about 12 dB from a drizzle to a downpour, a drizzle is about as loud
  as the street's wind, steps stand 8 dB out of a drizzle and 4 dB out of a downpour, a house's walls take 11 dB off the street's rain, a
  downpour on the roof is 10 dB over a drizzle on it, a downspout 5 m off is 3 dB over the rain. `tools/audio/rain-ingame.mjs` checks it in the
  running game (the street's beds and wet steps, a downspout by a house, the roof inside it).
* Not built: thunder (the weather has no lightning), rain on a car or an umbrella (none in the game), dripping from eaves as single drops.

## Listening and checking

* `npm run dev`, then open `/tools/audio/bodylab.html`: a button per scene renders it and plays it.
* `PERF_PORT=5233 PERF_NO_HMR=1 node tools/audio/body-render.mjs` renders seventeen scenes (a walk on each ground, carpet, broken glass and a drain grate, creeping indoors, running, a sprint and
  getting your breath back, a jump, a fright, hiding while she passes, a man out of breath), saves each as a WAV in `captures/audio/body/`, and checks:
  no clipping, steps above the wind but not loud, creeping much quieter than walking, the breath after a sprint heard and calming, held while she is near,
  a fright's gap then gasp.
* Unit tests: `tests/unit/BodySound.test.ts` (banks exist and are large enough, no repeats, gaits, feet, landings, the clip moments, breath rates,
  oxygen debt, the fright, hiding, the heart).

**For the owner's ears** (the machine could not listen): the breath recordings (whether any sounds wrong for the Survivor), the creeping take on wood,
the asphalt steps (soft sneakers), and the landings.

## Not yet possible

* Surfaces the game does not have yet: mud.
* Swallowing, throat and pain sounds after a fall; brushing against walls and pushing through bushes; stairs (the houses have one floor).
