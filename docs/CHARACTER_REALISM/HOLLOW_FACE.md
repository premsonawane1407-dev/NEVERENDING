# The Hollow: a face picture chosen by the player

> The owner's ask (2026-12-27): *"Allow holloman's face to edit (add custom image on his face. By the user)."*
> And after the first version (the picture laid on his skin): *"Ts doesnt look good, Instead when user wants a custom face. Add cartoon box over his head let the user
> place the image on that cartoon box. So it looks good and doesnt crash the vibe."* So: **he wears a cardboard box over his head, with the picture taped on its front.**

## 1. What the player does
In the **Antagonists studio**, on the Hollow's card (bottom right, above **Choose**):
* **Give him a face** opens the device's file picker; the box goes on him with the picture on it. Any JPEG, PNG, WebP, GIF (its first frame), BMP or AVIF up to 40 MB.
* Once he has one: **Another face** (swap the picture) and **His own face** (the box comes off; the kept copy is deleted).
* A line under the buttons says what happened: kept in this browser only, or why a file was refused (not a picture, empty, too small, could not be read).

The picture is on every Hollow in the game at once: the studio, his street sightings, his hunt, his Escape ending. Choose it in the studio, then start a
New game with him as the hunter (**Choose**, then **Hunts you**).

## 2. Where the picture is kept: only in the player's browser
The game has no server. The picture is decoded, cut and re-encoded in the page, and stored in **IndexedDB** (`neverending-player-images`), in this browser
on this device; nothing is uploaded. IndexedDB because it stores binary files (a `Blob`) and has room for them, where localStorage holds text only, ~5 MiB
for the whole site ([MDN, Storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria):
data is kept "on the local disk of the device the user is using to view the website", per origin). If the browser will not keep it (some private windows),
it stays on him until the page is left and the line says so.

This is the difference from the games that do this commercially: WWE 2K's face photos and custom images are "uploaded to the WWE Community Creations
server and then imported into the game" ([Game Informer, WWE 2K15](https://gameinformer.com/games/wwe_2k15/b/xboxone/archive/2014/11/03/import-custom-images-and-your-own-face-into-wwe-2k15)),
which needs an account and moderation. Kept on the device, the picture is the player's alone, and nothing else is needed.

## 3. How a picture is prepared (`src/characters/hollowFace/HollowFace.ts`, `faceImage.ts`)
* **Checked before it is read**: its type and size (`checkFaceFile`). SVG is refused (it can carry scripts and has no fixed size); HEIC (iPhone photos)
  is refused with a clear line because most browsers cannot decode it.
* **Decoded the right way up**: `createImageBitmap(file, { imageOrientation: 'from-image' })` turns a phone photo by its EXIF orientation
  ([MDN, createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/CreateImageBitmap)). A file that will not decode is refused, not shown broken.
* **Cut to 3:4 from the middle**, a head-and-shoulders portrait's shape. WWE 2K's guide works the same way: one fixed shape (a 512 x 512 square), and the
  face is fitted "using the mouth and eyebrows for reference" ([Operation Sports, WWE 2K25 face texture guide](https://www.operationsports.com/wwe-2k25-face-texture-template-guide)).
  Under 64 pixels on its short side it is refused (it would be a blur on him).
* **Scaled down to at most 768 x 1024** in halving steps (one big step aliases), and **re-encoded** (WebP, or PNG / JPEG where the browser cannot write
  WebP), so only pixels are kept: no metadata, nothing of the original file. A 6000 x 4000 photo is kept as a file of a few hundred KB at most.

## 4. The box (`src/characters/hollowFace/HollowFace.ts`, sizes in `faceImage.ts` BOX)
**Why a box.** A crude covering pulled over a killer's head, with a face drawn or stuck on it, is one of horror's oldest pictures: the sack-head killers
([TV Tropes, Sackhead Slasher](https://www.tvtropes.org/pmwiki/pmwiki.php/Main/SackheadSlasher)): the Phantom of *The Town That Dreaded Sundown* (1976),
Jason's sack in *Friday the 13th Part 2*, the man in *The Strangers* whose bag has a marker-drawn smile, *Resident Evil 4*'s sack-headed chainsaw villagers,
*Little Nightmares 2*'s Hunter. The covering "dehumanizes the wearer", and what is under it is left to the player. A photo of someone's face taped to a box
over a 2.65 m faceless body works the same way: it is deliberate, it is wrong, and it does not pretend to be his skin, which is what made the first version
look like a mistake. Cardboard can carry horror if it keeps its flaws: *Paper Cut Mansion* built real cardboard figures and kept the blemishes, because
"it's the blemishes and defects that give Paper Cut Mansion its unique and unsettling atmosphere" ([PC Gamer](https://www.pcgamer.com/cardboard-gets-scary-in-horror-roguelike-paper-cut-mansion)).

**Its shape is a cartoon's**, as the owner asked: a tall carton (0.29 x 0.43 x 0.28 m: his skull is tall) with softly rounded folded edges, its four flaps sprung
open at uneven angles (one stuck out sideways), a dark ink line round each face, and the picture as a print with a white border, set a little crooked and
held by four pieces of brown tape. Seen from below, its bottom is dark card with a hole his neck goes through.

**Its light is the game's**: the street's fog, the torch, the lamps and the moon fall on it and it casts and takes shadows; it is shaded with the same
character look as he is (the torch cut, the highlight shoulder, the cool fill), so it is never brighter or flatter than he is. The cardboard is kraft,
about a fifth of the light back (as his ash skin); the photo is a glossy print, so the torch catches it; the tape is a little shiny. All the textures are
drawn in code (corrugation showing through the liner, scuffs, damp marks, worn edges), so nothing is downloaded and there is no licence.

**It is his**: it hangs from his head bone, placed over the skull in the bind pose (rolled 8 degrees and 3 cm off, as the skull is built), so it goes
wherever his head goes: the pause's roll, the tilts, the reach. His whole skull is inside it with room to spare (checked in the tests). With no picture he
has no box.

## 5. Checks
* `tests/unit/HollowFace.test.ts`: file checks, the 3:4 cut, the size limit; the box: his skull fits inside it, its bottom is below his chin and above his
  shoulders, his neck goes through its hole, it is rolled with the skull, the print fits on its front.
* `tools/hunt/hollow-face-check.mjs` (browser, `E2E_SOFTWARE=1` without a GPU): the studio's own file button with refused files (text, empty, broken, 40 x 30),
  a 6000 x 4000 picture cut and scaled, the box on him and the picture kept (still on him after a reload), **His own face** takes it off and deletes it,
  and the box on him in the street at night and at dusk under the torch (1.6, 3 and 6 m). Stills in `captures/hunt/hollow-face-box/` (the picture used is a studio still of the Huntress's own
  face, so no outside photo is needed).

## 6. Limits
* One picture for him at a time, cut from the middle; it cannot be moved or zoomed on the box yet.
* The box is one shape; no choice of box or bag yet.
