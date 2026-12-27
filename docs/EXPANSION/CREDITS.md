# The end credits (2026-12-27)

The owner's ask: "Roll credits when player complete the game with a sad cinematic music."

## What is built

* **When:** after the two endings that finish the game. The **Escape** (YOU GOT INSIDE: the lit house reached before the truth is known) and
  the **Truth** (THE NIGHT ENDS: every major piece found, the light goes off, morning). The **Lost** ending (THE SAME NIGHT AGAIN) gets no
  credits, because the night starts over there: rolling names and then putting the player back in the same street would say the game is
  over when the story says it is not.
* **How it runs** (`src/ui/CreditsRoll.ts`, wired in `src/hunt/HuntHost.ts`):
  1. The ending's last shot plays as before, then its card comes up. The card no longer says "Click or press Enter to play again".
  2. The credits' piece starts with the card, rising over 1.5 s. The card holds for about 7 s, then the screen goes to black over 1.8 s.
  3. The names come up from the bottom of the screen, centred, warm white on black, in the game's serif. The headings are small capitals
     in the menu's dull red. The order runs from the people to the place: the game's title (and the maker's name, once
     `src/ui/creditsPeople.ts` holds one), The Huntress, the people of the street, motion capture, music (the credits' own piece first),
     sound (two columns), what is in your hands, the town, inside the houses (two columns), materials and light, the evidence, built
     with, and one line on the licences.
  4. The speed is worked out from the height of the list so the last line leaves as the music ends (26 to 72 px/s at 1080p, scaled to
     the screen). At today's list that is about 55 px/s, so each name is on screen for about 20 s.
  5. "Thank you for playing." comes up in the middle as the last lines pass, holds, and everything fades to silence over 4.5 s.
  6. Then the game goes **back to the main menu** (the same reload as "Back to main menu" on the pause card, so the opening is not played
     again). The run was already ended when the lit house was reached, so **CONTINUE is not offered**: the next thing is a new game.
     Evidence already found stays found (the story's own storage), as before. Without the main menu (the bare `?hunt` page) the card
     comes back asking for another run.
* **Skipping:** hold Enter, Space or the left mouse button for 1.2 s. A ring fills beside "Hold to skip", which shows only once a key or
  button is touched. A single press does nothing, so a click at the end of an ending can't throw the credits away. The music fades
  over 1.6 s.
* **Pausing:** Escape brings up the pause card as anywhere else. The roll and its music stop where they are and carry on from there.
  "Back to main menu" on the card works too.
* **Sound:** while the credits run, the game's own music layers are held silent (`Music.held`). The street, and the rain if it is
  raining, stays at 30 % under the piece. The piece's composer suggested soft rain under it. The piece plays on the music bus, so the
  music slider in Settings sets it.
* **The names:** every entry in `public/credits.json` (generated from `assets/manifest.json` by `tools/assets/credits.mjs`, which
  now also writes each entry's `group`), plus the CMU motion capture (from `public/assets/clips/CREDITS.md`). Every CC BY entry shows
  its licence. The full attribution with links stays under Credits in the main menu.

## The music

"I Want to go Home" by **Eldritch Grim**, a more sentimental version of "Nostalgic Piano" by **Rafael Krux**. It is a slow piano piece
with cello and one passage of choir. Both pieces are CC0 (the OpenGameArt page, opengameart.org/content/i-want-to-go-home, licence
CC0; the page's tags: nostalgic, sad, emotional, depressing, piano, calming, saddening, cello, choir, sentimental, soft). Fetched by
`tools/assets/music.mjs --only credits_home` from the page's WAV, levelled to -24 LUFS like the rest of the score (it measured
-24.0 already), Opus 96 kb/s, 3:14, 2.5 MB.

It was chosen by measuring, because the build machine can't listen. Ten CC0 or CC BY candidates from OpenGameArt searches ("sad piano",
"sad cinematic", "sad orchestral", "sad strings", "melancholic", "ending theme") were compared:

| Piece | Licence | Length | Loudness | Brightness (spectral centroid) | Notes per second | Shape |
| --- | --- | --- | --- | --- | --- | --- |
| I Want to go Home | CC0 | 3:14 | -24.4 LUFS, range 4.3 LU | 529 Hz | 0.8 | even all the way, soft fade at the end |
| Piano Triste (cesisco) | CC BY 4.0 | 2:04 | -14.9 LUFS, range 10.5 LU | 1005 Hz | 1.3 | swells up to -13 dB |
| Solitudine (cesisco) | CC BY 4.0 | 1:52 | -14.9 LUFS, range 9.6 LU | 1348 Hz | 0.7 | swells, hard stop |
| Sad Piano (Mega Pixel Music Lab) | CC BY 3.0 | 6:22 | -15.3 LUFS, range 12 LU | | | "builds ... somewhat more intense" |
| Death Is Just Another Path | CC BY 3.0 | 1:39 | -16.2 LUFS, range 19 LU | | | "grows into something massive" |

The chosen piece is the lowest and darkest of them, the slowest, and the most even. It has no swell that would jump out over a quiet
room. It is long enough for the whole list at a readable speed, and it ends on its own fade, so the roll can end with it.

## References

* **The games:** Silent Hill 2, the Resident Evil games, Outlast and The Last of Us all end the same way. One held last image or a
  fade, then white names on black over a single slow piece of the score, then the title screen. This is general knowledge of these
  games, not re-checked here. The Silent Hill 2 remake's credits also honour the people who made the original
  (fandomwire.com, "Silent Hill 2 Remake ... hiding details even in the credits"). That is why the roll leads with the people.
* **Skipping:** a hold rather than a press is what current console games use, so a stray press does not skip. Credit screens that
  can't be skipped at all are a known annoyance (Giant Bomb's "Unskippable Credits" concept page lists the games that do it).
* **The music's level and space:** as the rest of the score (RE_REFERENCES.md, "Music"). It sits at the same loudness, with a little
  more of the street's fog reverb because it is the last thing heard.

## For the owner to check

* Listen to the piece (a copy is in the project folder, neverending/audio/music/09_end_credits_i_want_to_go_home.mp3). Swap it in
  `tools/assets/music.json` (item `credits_home`) if you would rather have another, and run `node tools/assets/music.mjs --only credits_home`.
* "A game by Prem Sonawane" under the title (the owner's choice, `src/ui/creditsPeople.ts`).
