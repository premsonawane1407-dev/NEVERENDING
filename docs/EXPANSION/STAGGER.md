# Her stagger when something hits her (built 2026-12-26)

A door thrown shut into her, or a round from the revolver, now moves her the way balance moves a person: she is pushed, her knees give, her
trunk is thrown and then bent against the fall, and when her weight would carry her past her feet she takes a step to catch it. Then she
squares her feet up and goes on. Before this the stagger was a pose (Hunt.ts: the lean, twist and drop of the saw), with her feet where they
were; that pose is kept and laid over the new movement.

## Why physics and not a clip

Ram's rule for this game is real motion. A clip was searched for first (Dec 26), and none could be used in this public repository:

| Source | What it has | Why not |
| --- | --- | --- |
| CMU Graphics Lab (already used here) | stumbles on a turn (91_59), a walk into someone (22_12 / 23_12), playground and ladder climbs | no blow reaction: checked frame by frame |
| ACCAD Open Motion Project (CC BY 3.0) | martial arts strikes, blocks, dodges | nobody is hit |
| SFU Motion Capture | vaults, parkour | "cannot be used for commercial products" |
| Bandai Namco Research Motiondataset | damage reactions among its 17 contents | CC BY-NC 4.0 |
| Ubisoft LAFAN1 | fights and falls | CC BY-NC-ND |
| KIT Whole-Body Human Motion Database | 266 push-recovery recordings | no licence is stated |
| Quaternius / KinemIQ CC0 packs | hit reactions | hand-keyed and stylised, not real motion |

So the stagger is worked out from how people keep their balance, the way NaturalMotion's Euphoria does it in Grand Theft Auto IV (2008) and
Red Dead Redemption (2010): the reaction comes from the body's own balance, not from a canned clip, so no two are the same.

## How it works (`src/hunt/Stagger.ts`, `src/hunt/staggerPose.ts`)

* **Her centre of mass** is an inverted pendulum 1 m up over her feet. A blow changes its speed by the momentum it carries over her 95 kg.
* **Standing her ground:** she pushes from the point under her feet nearest the capture point, the extrapolated centre of mass
  XCoM = CoM + v / omega (Hof, Gazendam & Sinke 2005, J. Biomech. 38; Pratt et al. 2006, the capture point). Inside her feet that brings her to
  rest without a step (the ankle strategy).
* **Stepping:** when the XCoM is outside her feet, or close to their edge and still going, she steps. People step early, often while still
  inside their feet (Maki & McIlroy 1997, the change-in-support strategy). The step starts 0.2 s after the blow and swings for 0.36 s
  (older adults: 0.29 to 0.41 s to start and 0.47 s for a side step, Borrelli et al. 2019, so a strong woman a little quicker). The foot lands
  just past where the XCoM will be when it lands (Hof 2008), within 0.55 m (about a quarter of her height) and never across the other foot. A
  push to the side is caught with the foot on that side; a push back or forward with the foot that bears less weight.
* **Her trunk** is a damped spring on the hips: thrown the way it was pushed (about 6 degrees for a hard door), then bent against the fall,
  forward when she falls back (the hip strategy, Horak and Nashner 1986). Her head moves less than her chest, as people hold their gaze.
* **Her knees** give at the blow: 3 to 8 cm for a door, 12 cm for a shot, held a moment and let up over 0.7 s.
* **Settling:** once still, her weight drifts over the middle of her feet and they step back into her stance one at a time; then the legs go
  back to her own standing pose. If she runs on before that, the gait takes her legs back over a fifth of a second.
* **Walls:** her root follows her centre of mass through the hunt's collide-and-slide; a wall stops it and takes the speed into it away.

## What hits her

* **A door thrown shut** (stage 4b): the leaf is a rod on its hinge, so at r metres from the hinge it strikes like m L^2 / (3 r^2) (a hollow
  interior door is about 11 kg, a solid outside door about 27 kg), at the speed that point of the leaf moves, in a soft, nearly dead
  collision. A door thrown shut at her pushes her 0.1 to 0.75 m/s, harder near the latch edge and from a heavy outside door: from no
  step at all to two steps back.
* **The revolver:** a .38 Special round (10.2 g at about 250 m/s) gives her under 3 cm/s. A bullet does not throw a body back (MythBusters
  busted it twice: "even a .50 caliber bullet does not have the momentum to knock a person backwards"). What shows is her own reaction: she
  folds over the wound (the existing shot pose), her knees buckle and the fold carries her weight forward over her toes, which she may catch
  with a step forward.
* **Thrown things** never hit her in this game (they are thrown to draw her away: stage 4c), so they do not stagger her.

## Checked

* `tests/unit/Stagger.test.ts`: a light push taken on the ankles with no step; a door from the front, a step or two back, stopped within a
  metre and square again; the trunk thrown back then forward; a push to her left caught with her left foot; the feet never cross; a bullet
  barely pushes but a shot buckles her; a wall takes the speed; released, the legs go back.
* `node tools/hunt/stagger-shots.mjs` (E2E_SOFTWARE=1 here): a real door thrown shut into her pushes her about 0.36 m with a step; side on in
  the street a hard blow from the front makes her step back with her trunk thrown back 6 degrees first; a shot buckles her knees 12 cm.
  Stills in the project folder, `neverending/screens/mocap/stagger`.

## Not yet

* **The player's own stagger** when she wounds them is still the camera's jolt (LOCOMOTION.md 2h); the same simulation could drive the
  survivor's body in third person.
* **Climbing a tall fence** has no licensed clip either, and Mixamo's editor will not run in the cloud browser (it needs WebGL), so it is built in
  code: see "Climbing a tall fence" below.

# Climbing a tall fence (built 2026-12-26)

A privacy fence (1.88 m) is too tall to vault. Facing one within a metre, the use key ("Climb over") or Space from behind the shoulder climbs it:
`src/gameplay/FenceClimb.ts`, a context action with the view kept in the head, like the window climb and the squeeze through a gap. No clip could
be used (the table above; Mixamo's editor needs WebGL, which the cloud browser lacks), so the climb is one table of keys (`CLIMB.keys`) and one pure
function (`climbPose`), easy to replace with a clip later.

* **The path** (about 3.6 s): a step in and a dip; the jump, a foot on the boards and both hands on the top, the eye just under it; the pull, chest
  to the top, the eye 0.2 m over it; the press, arms straight, leaning out over the top and looking down the far side (eye 0.32 m over); a knee up
  and over, crouched on the top boards a moment; the push off and a fall of about a metre (half a second, as a metre's fall takes), landing with
  the knees deep; up again 0.6 m past the fence.
* **References:** the parkour climb-up and wall run (Breaking Muscle, "How to Do a Parkour Wall Run": a foot on the wall between thigh and waist
  height, both hands to the edge at once, the lats pull the chest above the edge, then push down through the hands); how people hop a high fence
  (the knee brought to the chest, head and shoulders low, down with the knees bent); first-person climbs that show the hands on the ledge (Mirror's
  Edge 2008, Outlast 2013, Dying Light 2015); the context climbs of The Last of Us (2013, 2020).
* **The hands:** the hands, torch and all, come up from below the frame to the top boards and stay on them through the pull and the press, put
  where the top really is in the view, then go back down as she goes over.
* **Noise:** the boards as she catches the top, and the landing, both in the sound record. She does not follow: her paths are planned on the floor,
  where the fence is a wall, so she goes round.
* **Checked:** `tests/unit/FenceClimb.test.ts` (the eye over the top and down again, the hands on the top while she is low, the fall's time, which
  fences can be climbed and from where) and `node tools/city/fence-climb-shots.mjs` in the city (the nearest privacy fence climbed: the eye from 1.72
  to 2.45 m and down, ending 1.4 m past the fence). Stills in the project folder, `neverending/screens/mocap/climb`.
