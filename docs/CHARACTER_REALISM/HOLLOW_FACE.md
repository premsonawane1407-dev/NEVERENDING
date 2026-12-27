# The Hollow: a face picture chosen by the player

> The owner's ask (2026-12-27): *"Allow holloman's face to edit (add custom image on his face. By the user)."*

## 1. What the player does
In the **Antagonists studio**, on the Hollow's card (bottom right, above **Choose**):
* **Give him a face** opens the device's file picker. Any JPEG, PNG, WebP, GIF (its first frame), BMP or AVIF up to 40 MB.
* Once he has one: **Another face** (swap it) and **His own face** (take it off; the kept copy is deleted).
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

## 4. How it becomes his skin, not a sticker
Engines put decals on surfaces without replacing the surface: Unreal's receiving material can take a decal's **colour only** ("Decal Response: Color ...
applies color DBuffer channel"), so its own normals and roughness stay ([Unreal, decal materials](https://dev.epicgames.com/documentation/en-us/unreal-engine/decal-materials-in-unreal-engine));
Source's **DecalModulate** lightens and darkens what is under it instead of covering it ([Valve Developer Community, Decals](https://developer.valvesoftware.com/wiki/Decals)).
The face picture does both:
* **Only his base colour changes.** His baked normal map (the bone under the skin, the faint recess where a mouth would be) and his dry roughness are
  untouched, so the torch, the street lamps, the fog and the studio lamp light it exactly as they light the rest of him.
* **Drawn through his own shading**: each pixel of the picture is multiplied by how much darker or lighter his baked skin is there than his face's average
  (his folds, the recess and the dust darken it as they darken him).
* **His brightness**: the picture is brought most of the way to his ash-grey (`faceGain`: a bright selfie would glow in the dark street, a dark photo would
  vanish), and a fifth of its colour is taken out.
* **An oval, not a rectangle**: it fades out over the last fifth of the way to its edge (and with the picture's own transparency, so a cut-out face on a clear
  background shows only the face).
* **Wrapped round the skull**, not projected flat: a cylinder about his skull's own upright axis (rolled 8 degrees and 3 cm off the neck, as the skull is
  built), 118 degrees round and 0.245 m from chin to brow. Face texture templates are unwrapped round the head the same way, so a flat projection would smear
  at the sides. Each vertex gets its place on the picture once, from the bind pose (`hollowFace` attribute), so the picture moves with his head as skin
  does: it rolls with the pause, tilts with the head, and nothing reaches the back of the skull.

## 5. Checks
* `tests/unit/HollowFace.test.ts`: file checks, the 3:4 cut, the size limit, the brightness measure and gain, where the picture lies on the skull (middle,
  up the roll, the sides, nothing at the back), the oval.
* `tools/hunt/hollow-face-check.mjs` (browser, `E2E_SOFTWARE=1` without a GPU): the studio's own file button with refused files (text, empty, broken, 40 x 30),
  a 6000 x 4000 picture cut and scaled, the picture on him and kept (still on him after a reload), **His own face** takes it off and deletes it, and the
  picture on him in the street at night under the torch. Stills in `captures/hunt/hollow-face/` (the picture used is a studio still of the Huntress's own
  face, so no outside photo is needed).

## 6. Limits
* One picture for him at a time, cut from the middle; no moving or zooming it on his face yet (WWE 2K lets the face be dragged and sculpted after).
* The picture's own light (a flash, a window) stays in it: a photo taken in soft, even light sits best on him, as WWE 2K's guide also warns.
