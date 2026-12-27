# Polish and frame rate: the game's flow (2026-12-27)

The owner's ask (27 December): polish and optimise the rest of the game flow without sacrificing quality. The third hunter was dropped.

## How it was measured
`tools/perf/flow-check.mjs` plays the flow by hand: main menu, NEW GAME and its hand-over, walking the street with the torch, the pause card and
back, her hunt, then BACK TO MAIN MENU (the page loads again), CONTINUE, and PLAY AS HER. The frame loop is paused and the game is stepped with
synthetic time (1/60 s), so it runs on a slow software renderer the same as on a real GPU. That is how the menus, pause, New game and Play as her
can now be checked on a machine without a GPU (before, the real-time checks never got past the loading gate there).

It counts what does not depend on the machine:
* **Shaders built while the player is watching.** Each is a stall of tens to hundreds of milliseconds on a real GPU the first time something is
  drawn (the "shader compilation stutter" of PC ports).
* **Textures uploaded while the player is watching** (each a few milliseconds).
* **Bytes downloaded** before the menu and in all.
* The script time of the game's own update per frame (not the drawing).

Timings of the drawing need the owner's laptops (`tools/perf/play-perf.mjs`, STAGE8_POLISH.md); none of the changes here draws anything more.

## What it found, and what was done

| | Before | After |
| --- | --- | --- |
| Shaders built during play (New game, walk, her hunt) | 9 (7 furniture, 2 the saw's smear and smoke) | 0 |
| Textures uploaded in one frame at the first house | 36 | 0 (spread, 3 ms of work a frame, before it shows) |
| Shaders and textures built at the first sight of the one you hunt, playing as her | 10 shaders, 57 textures | built while you become her |
| Downloaded before the menu shows (built game, 287 files) | 77.5 MB | 69.4 MB |
| Model files (all) | | 9.9 MB smaller, every vertex and pixel the same |
| Main script | 1,767 KB (562 KB compressed) | 1,736 KB (553 KB) |

### 1. Furniture shaders and textures, built before the house is seen
The first walk-in house of a new game is furnished when the player comes within 32 m. Its pieces (sofa, coffee table, picture frame, wall clock
glass...) brought 7 new shaders and 36 textures, all built and uploaded in the first frame they were drawn: a stall in the first seconds of play.
Now `Lab.prepareToShow` builds a new house's shaders the way the scene pass will want them, with the torch as it is and the other way (the
number of lights is part of a shader), using three.js `compileAsync` (the driver builds them in the background where it has
`KHR_parallel_shader_compile`, which Chrome and Edge on Windows have), and uploads its textures, spread over frames at about 3 ms of work a
frame. The house stays hidden until then: it is 32 m away, at night, behind dark windows.

### 2. The saw's smear and smoke
These are hidden until she revs the saw, so the warm-up that draws her before the menu never drew them, and their two shaders were built the
first time she did, in the middle of a hunt. They are now built in the same warm-up.

### 3. Smaller model files, nothing changed in them
`tools/assets/shrink-glb.mjs`: PNG textures inside the GLB files are stored as lossless WebP (`EXT_texture_webp`, with `exact` so even the colour
under transparent pixels is kept) and the buffers are packed with meshopt (`EXT_meshopt_compression`) without quantizing. Each new file is read
back and compared with the old: every vertex value and every texture pixel identical, and every triangle the same (meshopt may start a triangle
at another of its corners; the winding is kept). JPEG and KTX2 textures are left alone, because re-encoding them would lose quality. Ten files
were worth it: the five Huntress and Hollow models and the saw (42.2 to 34.6 MB), the street props, two houses and the revolver. Close-ups of her
and of the Hollow drawn from the old and new files differ only as two drawings of the same file do (her soft cloth and hair move a little between
runs). Anything rebuilt by the character tools should go through this script again, and a tool that reads these files needs the meshopt decoder
registered (as `tests/unit/CharacterRigData.test.ts` now does).

### 4. Playing as her
The person you hunt was drawn for the first time when they came into view: 10 shaders and 57 textures in that frame. They are now prepared the
same way while you become her (hidden until it is ready), and so is the lit house at the end of each run, its windows and its glow, which
built 2 more shaders the first time it came into view.

### 5. The developer panel is not downloaded by players
lil-gui and the Lab's control panel are loaded only on the Lab's own addresses.

## References
* Epic Games, "Game engines and shader stuttering: Unreal Engine's solution to the problem" (tech blog) and the PSO precaching documentation:
  build the pipeline states an object will need when it is loaded, before it is drawn, and hide or delay it until they are ready.
  https://www.unrealengine.com/en-US/tech-blog/game-engines-and-shader-stuttering-unreal-engines-solution-to-the-problem
  https://dev.epicgames.com/documentation/en-us/unreal-engine/pso-precaching-for-unreal-engine
* TechSpot, "Shader compilation and why it causes stuttering, explained": the first-sight stall in PC games.
  https://www.techspot.com/article/2629-shader-compilation-explained/
* Khronos, `KHR_parallel_shader_compile` (WebGL extension) and three.js `WebGLRenderer.compileAsync` (PR 19752 and later): shaders built
  without blocking the page. https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile
* Unity, `ShaderVariantCollection.WarmUp`, and texture streaming's per-frame upload budget: the same practice in another engine.
* Khronos glTF registry, `EXT_meshopt_compression` and `EXT_texture_webp`; Google, "WebP Lossless Bitstream Specification".

## Still open
* Whether the integrated Radeon still stutters, and the frame times after these changes, need the owner's laptops.
* Browsers without `KHR_parallel_shader_compile` (software rendering, some others) still finish linking a shader when it is first drawn; there the house
  is a frame later to show, but the stall is the same size as before, not larger.

## Looking at a thing in the hands (the owner's ask, 27 December)
"When viewing an object, blur out hands, light and environment, only the object should be visible clearly", and "object should be at front,
everything behind it". `camera/FocusPass.ts`: while a thing is raised (gameplay/Examine.ts), the world, the hands, the torch beam and the haze are
blurred (half size, two Gaussian passes each way) and faded in with the lift itself, so the blur comes and goes with the object. The object is
drawn again on its own, sharp, with the same lights, and laid over everything, so it can no longer go into a wall or the hands; the haze and the
glow of the street behind are kept off it. Resident Evil 2 and 4 (remakes) and The Last of Us Part I inspect items the same way: the world goes
soft behind the item and the item is held in front of everything. It costs only while something is held.
Pictures: `tools/perf/examine-shots.mjs` (in the street, and right up against a house wall, where the held thing used to go into the wall).

### The game holds still while you look (the owner's ask, 27 December)
"For object viewing u can simply pause the rest of the game." Once the thing is fully raised, the street, her, the hunt and the weather stop
(LabApp.frame skips the world's update), and the blurred picture of the last full frame is kept and laid down again each frame (FocusPass
`drawStill`); the world, the haze and the hands are not drawn at all until it is lowered. Raising and lowering still run the game and draw it
live, so the blur fades in and out as before. Resident Evil 2 and 4 (remakes) stop the game on their item inspection screen in the same way.
Counted with `tools/perf/examine-shots.mjs` in the street at night: a frame with nothing held draws 485 calls and 2.16 M triangles; a frame
while a thing is held drew 499 calls and 2.17 M triangles before (the world, then the thing again) and now draws 14 calls and
3.7 k triangles (the thing itself and the full-screen copies). In the street the picture behind it no longer moves (21,792 pixels changed in a
second before, 760 now: only the film grain).
