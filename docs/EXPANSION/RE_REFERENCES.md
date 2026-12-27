# Resident Evil as the reference for interiors, cutscenes, examining things and music (2026-12-25)

Owner's direction: "Refer to Resident Evil games and its environments and interiors. Design accordingly. Same goes for cutscenes and
individual object viewing and exploration. Use suitable background music."

We take **design principles** from Resident Evil 7, Village, and the RE2 / RE3 / RE4 remakes, read from developer interviews and design
write-ups (sources at the end). We copy no art, layout, model, sound or music from those games: everything in THE NEVERENDING is built from
our own code and CC0 / CC BY assets.

## What the references say

| Source | What it shows | What we take |
|---|---|---|
| RE7, PC Gamer essay on the Baker house | Rooms tell the family's story through objects: family photos, a football, a crusty mattress hint at a normal life that went wrong; filth piles up in layers (dishes in the sink, ashtrays, food left out, wallpaper coming away from the laths, bags of rubbish blocking a way through). The house's past grandeur makes the decay worse. | Each house is someone's home that stopped: everyday objects left mid-use, layered neglect, and the evidence of the murder sitting among ordinary things. |
| RE7, director Koshi Nakanishi (Game Developer) | The team scouted rural Louisiana and filmed real "haunted" places; the scariest moments were "when you go around a corner and jump at your own shadow" and a branch cracking behind you. They staged the dinner scene with paper props and a camera at eye height before building it. | Blind corners and half-open doors; sounds from behind; every scripted scene blocked out at eye height first. |
| RE7 item teasers (PC Gamer) | Items are examined in the player's own view, held up and turned in front of the camera, not in a menu. | Examining is in the world: the object comes up into the hands, the room stays dimly behind it. |
| RE2 remake, director Kazunori Kadoi (PC Gamer) | Corridors plunged into darkness so the torch is needed; art key words "darkness" and "wetness", "something glistening in the dark" to hint at a presence; "creating a sense of space you can't see into" replaced the fixed camera; a central hub for a mental map; odd locks made believable by the building's history (a former museum). | Interiors darker than the street, lit by what comes in through windows and by the torch; damp, glossy dirt that catches the beam; rooms you can't see all of from the door; a house layout you can learn; every lock explained by the house. |
| RE2 remake (Game Developer design examination) | Several routes through the station; enemies kept out of save rooms; a pursuer who roughly knows where you are. | Loops through each house (front and back doors, connected rooms); one safe room. |
| RE save room music (Laced Records) | Held synth pads, two or three minor chords, a simple delayed piano line; anxious but soothing; loops; only in the safe rooms. RE7's "Saferoom" uses a tremolo banjo. | Music is rare and means something: near silence and ambience while exploring, a quiet safe-room theme, tension only when she is close. |

## Rules for this game

**Interiors (stage 1b, then stage 2 for the story places)**
1. A room shows who lived there and when they left: a table set for two, a coat on the chair, a radio, a calendar stopped on a date. Story evidence sits among these, not on display.
2. Neglect has layers: dust on everything, stains spreading from wet places, things knocked over, rubbish gathered in corners, curtains torn. Already in: `furnish.ts` neglect (missing, tipped and junk pieces), plaster water stains and mould, dusty floor.
3. Darkness inside, light from the windows (already: baked daylight, `interiors/daylight.ts`) and from the torch. Next: wet, glossy dirt the beam picks out.
4. Hide part of each room from its doorway (wardrobe, half-open door, an L-shaped room). The furniture layout must leave at least one blind corner per house.
5. Each house loops: two ways in and out, so a chase can circle (already: front and back doors).

**Examining things (stage 2)**
1. Look at an item and press the use key: it rises into the hands in front of the camera; the world behind dims and blurs a little (depth of field) but stays visible and keeps running. No menu screen.
2. Turn it with the mouse or stick, zoom by bringing it closer, release to put it back exactly where it was or take it.
3. Some items hide something only seen by turning them: a name on the back of a photo, a date inside a ring, a stain on the underside. Finding it adds to the journal.
4. The torch keeps lighting it, so turning it changes how it catches the light.
5. Sounds keep happening while you look. She can hear you. No pausing.

**Cutscenes (stages 2 and 7)**
1. In first person the camera never leaves the player's eyes (RE7): scenes play out in front of you; at most the view is steered and briefly held.
2. In third person, short framed shots like the RE remakes, cut back to play on the same frame the scene ended.
3. Every scene is blocked out first at eye height with stand-in boxes (RE7's paper-prop rehearsal), checked in the browser, then dressed.
4. Short: the prologue arrival and the first meeting with her are the only long ones.

**Music (stage 5)**
1. Exploring (changed 2026-12-27 at the owner's ask): a soft, low, mysterious bed under the street's sound the whole time you walk, with a short breath of
   silence between one bed and the next. It used to be no music and the odd low drone; the drones were noisy swells and, with the wind, were heard as
   "windy background music". The wind is now 5 dB lower with softer gusts. References: Silent Hill 2 (Akira Yamaoka: fear has "the same wavelength you
   have when you are relaxed", and "ma", space, between phrases), Alien: Isolation and Dead Space (the calm cross-fades into tension as the threat comes),
   and the AAA habit of a score that leaves room for the sound effects.
2. One safe room (the lit house) with a quiet looping theme: held pads, a slow minor piano line.
3. When she is close: a tension layer that rises with her distance and her state (searching, stalking), cut to silence when she loses you.
4. Stingers only for real events (the first sight of her, finding the body), never for false alarms.
5. Licence: CC0 or CC BY only, credited in `assets/manifest.json` and CREDITS; no CC BY-SA, no NC, no store licences.

## Music in the game (built 2026-12-25, exploring changed 2026-12-27)

`src/audio/MusicPlan.ts` decides what plays (pure, tested in `tests/unit/MusicPlan.test.ts`); `src/audio/Music.ts` streams it on a music bus with its
own slider (Settings > Sound > Music, default 70), and `MenuMusic` (same file) plays the main menu's loop. The tracks are CC0 or CC BY from OpenGameArt,
read by `tools/assets/music.mjs`'s rules (licence on the page must be CC0 or CC BY; CC BY-SA, GPL and unstated licences refused), normalised to
-24 LUFS, Opus 96 kb/s. The explore beds and the menu loop also get a gentle treble cut (`filter` in `tools/assets/music.json`) so they stay low and soft.
Chosen by description, tags and measurement (steady level, low brightness, no clicks or pulses), because the build machine cannot listen:
**the owner should listen and swap any he dislikes** (edit `tools/assets/music.json`, run `node tools/assets/music.mjs`). Test clips against the street:
`tools/audio/music-render.mjs`.

| Role | Track | Author | When |
|---|---|---|---|
| menu | Mysterious Ambience (song21) | cynicmusic (CC0) | under the main menu once the opening is over; fades out on New Game |
| prologue | PS2 horror / mystery ambient theme | Tarush Singhal | once at the start of a new game; gives way at once if she appears |
| explore | Unsolved Investigation | isaiah658 (CC0) | the bed while exploring, about the level of the street; 2.5 to 4.3 minutes, then a 12 to 28 s breath |
| explore | Echoes of the Past | isaiah658 (CC0) | the next bed (Silent Hill-inspired), crossing over after the breath |
| explore | Fading Light | Hitctrl (CC BY 3.0) | the third bed, then round again |
| safe | At the end of hope (loop) | Emma_MA | at the lit house, only when she is not about |
| tension | Insistent: background loop | yd | while she is about, louder as she gets closer; the bed gets out of the way; steps back in the charge |
| hunt | Horror Atmosphere (Post Apocalyptic Wastelands) | Juhani Junkala (SubspaceAudio) | while she searches for you; silence when she gives up, then the bed comes back |
| story | Haunting piano | Emma_MA | finding key evidence (stage 2 cues it) |

Measured with `tools/audio/music-render.mjs` at the default levels: the street alone -34.6 LUFS (it was -31.0 with the old wind), a bed alone about
-35 LUFS, the two together about -32.9 LUFS. Retired on 2026-12-27: *Searching* (yd) and *Dark Ambient Drone* (Tsorthan Grove), the noisy drones.
Not used: *Distant Screams* (CC BY-SA 4.0), *Ambient Horror Track 01* and *Piano room* (no licence stated), *Mysterious Calm* (a ticking sound every
0.7 s, 15 dB over the pads), *Dark Atmosphere 13* and *I swear I saw it* (filtered noise swells: windy again).
Checked in a browser with `tools/perf/music-check.mjs` (each track loads and plays; the layers follow her state).

## Sources
* PC Gamer, "How a dirty house turns Resident Evil 7's Jack Baker into a true monster": https://www.pcgamer.com/how-a-dirty-house-turns-resident-evil-7s-jack-baker-in-a-true-monster
* Game Developer, "How Resident Evil 7's devs cultivated horror from reality": https://gamedeveloper.com/design/how-i-resident-evil-7-i-s-devs-cultivated-horror-from-reality
* PC Gamer, "Resident Evil 7 teasers portray perusal and puzzle solving": https://www.pcgamer.com/resident-evil-7-teasers-portray-perusal-and-puzzle-solving
* PC Gamer, "The making of Resident Evil 2 Remake's Raccoon City Police Department": https://www.pcgamer.com/the-making-of-resident-evil-2-remakes-raccoon-city-police-department/
* Game Developer, "A design examination on Resident Evil 2 Remake": https://www.gamedeveloper.com/design/a-design-examination-on-resident-evil-2-remake
* Laced Records, "VGM Subgenres: the anxious calm of Resident Evil save room music": https://www.lacedrecords.com/blogs/blog/vgm-subgenres-the-anxious-calm-of-resident-evil-save-room-music
* GamesRadar, "The making of Silent Hill 2: the wavelength of fear is actually the same wavelength you have when you are relaxed": https://www.gamesradar.com/the-making-of-silent-hill-2-the-wavelength-of-fear-is-actually-the-same-wavelength-you-have-when-you-are-relaxed
* PC Gamer, "Seeing with your ears: the audio of Alien: Isolation": https://pcgamer.com/the-audio-of-alien-isolation
* OpenGameArt track pages: https://opengameart.org/content/mysterious-ambience-song21, https://opengameart.org/content/unsolved-investigation, https://opengameart.org/content/echoes-of-the-past, https://opengameart.org/content/fading-light, https://opengameart.org/content/ps2-horror-mystery-ambient-theme, https://opengameart.org/content/at-the-end-of-hope, https://opengameart.org/content/insistent-background-loop, https://opengameart.org/content/horror-atmosphere, https://opengameart.org/content/haunting-piano
