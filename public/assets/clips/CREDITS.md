# Motion-capture clips

The clips in this folder are baked by `tools/characters/bake-bvh.mjs` from the **CMU Graphics Lab Motion Capture Database** (http://mocap.cs.cmu.edu),
in the MotionBuilder-friendly BVH conversion by Bruce Hahne (cgspeed). The database was created with funding from NSF EIA-0196217.

CMU's terms (mocap.cs.cmu.edu/faqs.php): "The motion capture data may be copied, modified, or redistributed without permission."

| File | CMU motion | What it is |
| --- | --- | --- |
| jump-forward.json | 13_11 | forward jump |
| stumble.json | 91_59 | 360 small stumble |
| run-jump-over.json | 127_25 | run, jump over |
| run-over.json | 127_33 | run over |
| duck-under.json | 127_29 | run, duck underneath |
| startle-duck.json | 77_09 | duck to avoid flying object |
| look-around.json | 77_05 | look around with flashlight |

No Mixamo files are kept here: Adobe's Mixamo FAQ allows Mixamo clips inside a game but not sharing the raw files, and this repository is public.
