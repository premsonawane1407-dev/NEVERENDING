# Stage 6: look and weather (2026-12-26)

From the owner's plan: "Wet roads reflecting the lights", "Light rain during exploration. Rain intensifying during major encounters. Wet
pavement. Dripping water.", "Window lighting". Her clipping's back has the night's own forecast: "rain expected through the weekend".

Built in parts: 6a the rain that builds; 6b rain on the windows and the wet ground (both built).

## 6a: the rain that builds (built)
* **How hard** (`src/atmosphere/Weather.ts`):
  * A drizzle while the street is quiet (0.22). Heavier while she is out (0.7). Once the final pursuit has begun, 0.5 between her hunts
    and 1.0 while she is out.
  * It does not switch: it rises over about half a minute and eases off over more than a minute, as a shower builds and passes.
  * Rain rates for reference (American Meteorological Society): light under 2.5 mm/h, heavy above 7.6.
* **The ground** follows the rain more slowly. It soaks through within a minute of steady rain and takes many minutes to dry, so the
  road stays wet all night. It drives the roads' and walks' existing wetness (`uWet`), which darkens them and sharpens the lamps'
  reflections.
* **The drops** (`src/atmosphere/Rain.ts`) are short streaks in a box around the camera, world-fixed so they do not swim with it.
  * Each falls at the terminal speed of a 2 to 4 mm drop, 6 to 9 m/s (Gunn & Kinzer, 1949), and is drawn as the quarter metre it moves
    in 1/30 s: the streak the eye takes in (Garg & Nayar, Photorealistic rendering of rain streaks, SIGGRAPH 2006).
  * They are lit by exactly the lights the fog and dust are lit by. So rain shows in the torch beam and a lamp's cone and is all but
    invisible in the dark between, as at night in Red Dead Redemption 2, The Last of Us Part II and Alan Wake 2.
  * A slight wind slants them. None are drawn while the camera is in a house. Up to 5,600 streaks, in one draw call.
* **What it does to her:** the rain's hiss masks quiet sounds. Heavy rain is 50 to 60 dB at the ear, footsteps 40 to 50 dB a metre off.
  So what she hears is quieter by up to 40 % (`Hunt.masking`), while a shot or a slammed door still carries. Thief and Metal Gear Solid
  let rain cover footsteps the same way.
* **Hooks:** `app.lab.weather.rain` and `.wet` (0..1), for the rain's sound (the sound plan's).
* **Try it:** `?rain=0`, `?rain=heavy` or a number holds the rain there.
* **Checked:**
  * Unit tests: `tests/unit/Weather.test.ts`.
  * In a browser (`node tools/atmosphere/rain-shots.mjs`): no rain, a drizzle and heavy rain on the same street at night. The streaks
    show in the torch beam, and the ground's wetness follows the rain. Pictures are in the project folder:
    neverending/screens/expansion/rain.

## 6b: rain on the windows and on the wet ground (built)
* **Window light was already there** (`src/world/WindowGlass.ts`, earlier work):
  * a room behind each lit pane (interior mapping);
  * tungsten lamps and television flicker;
  * curtains and blinds;
  * the haze glow and the pool of light each lit window throws on the ground.
* **Raindrops on the glass:** when it rains, the outside of each pane carries beads, each catching the room's light like a small lens
  with a dark rim. Now and then one runs down and leaves a wet trail.
  * A bead is 2 to 5 mm, so seen from a few metres off it is smaller than a pixel. There the beads add up to a soft scatter of light over
    the pane, as real rain on a window reads from the street.
  * Only close to the glass do single beads show.
  * References: The Last of Us Part II, Alan Wake 2 and Detroit: Become Human, where drops on glass read as points of the light behind.
* **Rings on the wet ground:** in the wet parts of the road and walks, drops land and their rings spread and fade. The rings tilt the
  surface, so a lamp's reflection in the wet breaks up and shivers, and more so the harder it rains. The method is Sébastien Lagarde's
  ("Water drop 3b: physically based wet surfaces", 2013), as used in Remember Me and Assassin's Creed IV.
* **Driven by** `uRain` (shared material uniform, set from `app.lab.weather.rain`).
* **Checked:**
  * In a browser (`node tools/atmosphere/rain-window-shots.mjs`): a lit house in heavy rain and with none, with no shader errors.
  * The wet road's shimmer under the lamps shows in the heavy-rain pictures.
  * Pictures are in the project folder: neverending/screens/expansion/rain.
