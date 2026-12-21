# PROJECT FILE INVENTORY — THE NEVERENDING

> Pre-production, Phase 0. Scan date: **2026-12-18**. Planning only — no game code exists or was written.
> Root scanned: `C:\Projects\THE NEVERENDING` (recursive, hidden files included).

## 1. Result in one paragraph

The project folder currently contains **5 text documents** and **29 reference images** (in `image refs/`). That is everything.
There is **no source code, no `package.json`, no 3D model, no texture, no audio file, no font, no `.claude/` folder, no `CLAUDE.md`, no `docs/` folder (before this one) and no git repository.**
All 34 files were opened and read/viewed in full. None failed to open. Originals were not modified (SHA-256 hashes are in the appendix so this can be verified later).

## 2. Inspection status

| Kind | Count | Total size | Inspected how | Problems |
|---|---|---|---|---|
| Text documents (`.txt`) | 5 | 61,865 bytes (≈60 KB) | Read completely, every line | Embedded images/links from the original chat copy were lost (see §3 notes) |
| Images (`.jpg`) | 29 | 6,439,411 bytes (≈6.1 MiB) | Each image was opened and visually inspected; luminance/colour statistics were additionally measured on a 160-px-wide downsample | `W3.jpg` is 3840×2160 and was viewed at reduced size; fine detail (<~1/1.5 scale) was not examined |
| Everything else | 0 | — | — | — |

Nothing was skipped. Nothing was claimed from a filename alone.

## 3. Text documents

| File | Bytes | Lines | What it actually is | Authority (proposed) | Notes |
|---|---|---|---|---|---|
| `early idea beginnings.txt` | 25,023 | 935 | **Original master specification** ("Complete Game Design, Technical Architecture & Development Specification"), 19 numbered sections: gameplay, environments A/B/C, creature + upload system, creature AI states, controls, horror visuals, audio, events, death sequence, UI, tech stack, libraries, Claude skills/MCP, asset sources, performance, docs, phases 0–6, acceptance criteria, dev rules | Baseline. Overridden where later docs or the pre-production brief say otherwise | Ends with "implement Phase 1, do not stop after a plan" — **superseded** by the pre-production brief (planning only) |
| `VISUAL REALISM EXPANSION.txt` | 9,323 | 359 | **Second specification**: Bodycam-inspired "NEVERENDING PHYSICAL CAMERA", environment realism, layered materials, atmospheric FX, spatial audio, visual performance, a dedicated visual test environment, art-direction rules | Overrides the original for camera/look/atmosphere | 11 sections |
| `THE HOLLOW.txt` | 4,387 | 159 | **Third specification**: default creature "THE HOLLOW" (2.5–2.8 m, ash-grey, featureless), hybrid LOD 0/1/2 rendering, per-behaviour animation, performance rules, quality presets, "Creature Encounter Director", "THE UNNATURAL PAUSE" | Overrides the original for the default creature and visual-performance rules | Sections A–H |
| `more discussion with ai.txt` | 21,622 | 695 | **Advisory transcript** (an AI's explanation/recommendations), not a spec: five-part visual system, camera effects explained, three lighting scenarios, asset-curation counts, audio techniques, rendering pipeline, build order, visual identity | Rationale and guidance — *not binding*, but it is the source of several adopted ideas (named camera system, curated asset counts, build order) | Contains residue of web copy: stray numerals (`11`, `13`, `15`), citation fragments (`rf-cast.com`, `80.lv`, `mod.io`), and image captions with the images missing (`Normal perspective`, `Wide-angle / fisheye`) |
| `2.txt` | 1,510 | 54 | **Extra resources + 3 "insist on" points**: Three.js, Poly Haven, Kenney, Rapier, Claude skills links (URLs lost; only link text survives) and three priorities (custom monster is a real gameplay system; don't overuse effects; build the street first) | Binding priorities (user's own words) | Link targets are missing; I resolved the canonical URLs myself |

Information lost in the text copies (not recoverable from the folder): the images that accompanied `more discussion with ai.txt`; the URLs in `2.txt`. The `image refs/` folder appears to hold the user's replacement for those images.

## 4. Reference images (`image refs/`)

All 29 were viewed. Detailed interpretation is in [`REFERENCE_IMAGE_ANALYSIS.md`](REFERENCE_IMAGE_ANALYSIS.md).

| File | Pixels | Size (KB) |
|---|---|---|
| Atmospheric perspective.jpg | 1358×905 | 52 |
| Background silhouettes.jpg | 1290×860 | 114 |
| Bodycam ref 1.jpg | 1529×860 | 149 |
| Bodycam ref 2.jpg | 1840×1035 | 191 |
| Bodycam ref 3.jpg | 1920×1080 | 162 |
| Bodycam ref 4.jpg | 1024×576 | 144 |
| Bodycam ref 5.jpg | 1024×640 | 72 |
| Bodycam ref 6.jpg | 1440×810 | 127 |
| Bodycam ref 7.jpg | 1920×1080 | 86 |
| cam exposure.jpg | 2048×1356 | 219 |
| cam sim 1.jpg | 900×508 | 37 |
| cam sim 2.jpg | 499×333 | 41 |
| camera tilts.jpg | 1840×1029 | 116 |
| chromatic abreation.jpg *(sic)* | 700×409 | 27 |
| depth of field.jpg | 1290×860 | 87 |
| dirty glass.jpg | 2048×1536 | 680 |
| environment imperfections 1.jpg | 2560×1080 | 642 |
| environment imperfections 2.jpg | 1920×1080 | 279 |
| environment imperfections 3.jpg | 2048×1536 | 633 |
| environment imperfections 4.jpg | 1200×800 | 138 |
| environment imperfections 5.jpg | 1200×1200 | 454 |
| environment imperfections 6.jpg | 1920×1080 | 313 |
| Rain and moisture.jpg | 1290×860 | 79 |
| Volumetric-style dust.jpg | 1920×1080 | 105 |
| W1.jpg | 1920×1080 | 165 |
| W2.jpg | 1988×1326 | 562 |
| W3.jpg | 3840×2160 | 454 |
| W4.jpg | 1376×768 | 110 |
| W5.jpg | 1200×681 | 51 |

Observation: most references are **low resolution** (many ≤1920 px, several ≤1024 px). They are fine for mood, lighting and composition. They are **not** usable as textures or as sources of assets, and the original spec forbids ripping assets from other games.

## 5. Things looked for and not found

| Searched for | Found |
|---|---|
| Source code / project scaffold / `package.json` / `tsconfig` / `vite.config` | None |
| 3D models (`.glb .gltf .fbx .obj .blend`) | None |
| Textures / HDRIs (`.png .exr .hdr .ktx2` etc.) | None (only the 29 reference JPGs) |
| Audio (`.wav .mp3 .ogg`) | None |
| Fonts | None |
| PDFs / Markdown docs | None (before this folder) |
| `.claude/` (skills, settings), `CLAUDE.md`, `.mcp.json` | None |
| Git repository | **Not a git repo** (no history, no version control) |
| `docs/` folder with the 10 documents the original spec requested | None — to be produced during the phases, not now |

Consequence: **nothing in the project can be reused as an asset.** The asset audit therefore starts from zero ([`ASSET_AUDIT.md`](ASSET_AUDIT.md)).

## 6. Capabilities available in this working environment (for planning)

| Item | Status |
|---|---|
| Node.js / npm on the dev machine | v26.5.1 / 11.17.0 — compatible with Vite 8's Node requirement |
| Dev machine GPUs | **NVIDIA GeForce RTX 4050 Laptop (≈6 GB)** *and* **AMD Radeon 780M iGPU** — both can be used as test tiers by forcing the browser's GPU in Windows Graphics settings |
| CPU / RAM | AMD Ryzen 7 7840HS (8c/16t), ≈15.3 GB RAM, Windows 11 |
| In-app browser pane (`Claude_Browser`) | Available — useful for visual checks, but timings from a hidden/background pane are not representative |
| Claude in Chrome | Available (deferred) |
| Plugin skills | `threejs-*` family (scene, materials, shaders, postprocessing, performance, audio, QA, game-director, …) and `r3f-*` family are installed. They are generic guidance; none is project-specific |
| Context7 MCP / Playwright MCP / Blender MCP (suggested in the original spec §13) | **Not present** in this session. Playwright can instead be used as an npm dev-dependency; Blender is unnecessary (see feasibility doc) |
| Image-generation / ElevenLabs skills | Present as skills but need API keys the project does not have |

The original spec (§13) asked for project skills in `.claude/skills/`. Recommendation: *evaluate and reuse* the installed Three.js skills first; create project-specific skills only for things that are genuinely project-specific (e.g. the creature-appearance contract, asset-manifest rules, perf-budget checklist). Not done now.

## 7. Appendix — SHA-256 of every original file (tamper check)

_Generated at the end of Phase 0 so any later change to the originals can be detected._

| File | Last modified (unchanged by this stage) | SHA-256 |
|---|---|---|
| `2.txt` | 2026-12-16 23:13:31 | `e493f5adb027ec9eaf4427c797756214c93675a3ab7f6565572b5d30aa1308fb` |
| `early idea beginnings.txt` | 2026-12-16 23:12:46 | `1f5caedd164d68c6d09ddd81cde6fcd4cad974c2dd3ed7d20b7947952651fc9c` |
| `image refs\Atmospheric perspective.jpg` | 2026-12-18 17:03:35 | `6ad26c76e6c5099f14096389917fc16002a5dc72ae8fd2b7d5cb1f314d9b6406` |
| `image refs\Background silhouettes.jpg` | 2026-12-18 17:03:50 | `b176d80c85da5a982ae7e1cf905a78a6f83d17202f71f693ba4a7ec22b387414` |
| `image refs\Bodycam ref 1.jpg` | 2026-12-18 16:54:16 | `7bb7297235b402c409698fe6bd92dd65802e760e17fdab3382cb58a01585c0ad` |
| `image refs\Bodycam ref 2.jpg` | 2026-12-18 16:54:29 | `9e5441f75883a330b28745bc0f927a18ec74bdd4c119ffa487b5cfbeec30b4c1` |
| `image refs\Bodycam ref 3.jpg` | 2026-12-18 16:54:45 | `8d6491683abdff9130a129d16e15af5015cf1c2fe8e9ff000f807dc348d93b99` |
| `image refs\Bodycam ref 4.jpg` | 2026-12-18 16:54:59 | `1824f06e12880247125646c1152843241c7c2055bbcd3ff284b6a8930da1a6aa` |
| `image refs\Bodycam ref 5.jpg` | 2026-12-18 16:55:12 | `8c57d93dcf07b112a1814518290f4eda1c28500207437574842d38f5d873248b` |
| `image refs\Bodycam ref 6.jpg` | 2026-12-18 16:55:49 | `f758d8cd37030c4c2abce734d113de4e823fbc27a8cfb20dea7ab547d46493f6` |
| `image refs\Bodycam ref 7.jpg` | 2026-12-18 16:56:02 | `0a40bc6a1cf7cbc3dc5d836607463be48ca78ccaad3ce9e17d117a6a9a1f235f` |
| `image refs\cam exposure.jpg` | 2026-12-18 16:57:26 | `e017542d81817427e7c195477b018052a1b9b5b3d584d75984afb748d8de11ee` |
| `image refs\cam sim 1.jpg` | 2026-12-18 16:56:51 | `dbbc06230f88d6190882449442ba822cdb986cd9e6d81a74bd6f878ae822bd54` |
| `image refs\cam sim 2.jpg` | 2026-12-18 16:57:08 | `aa54fca4edb639cd62fb82de98dea35376b7464d8ce212b2fbb78037fe66f39c` |
| `image refs\camera tilts.jpg` | 2026-12-18 16:58:57 | `e839beb71a409869af4fd1b50e7ca635d86a773b0ca497bcfb7eec326bf54f49` |
| `image refs\chromatic abreation.jpg` | 2026-12-18 16:57:48 | `7e6448ec4c7ac12993384ea8a75a77a7a53d42fa085ba21e764022446f02d763` |
| `image refs\depth of field.jpg` | 2026-12-18 16:58:16 | `f09407b6df70fad685aab5aabb25311dc2d83ca55bf7d1c61ccc218a3894a3cf` |
| `image refs\dirty glass.jpg` | 2026-12-18 17:03:17 | `bac88be15444cb6f20a123570d1f473a5fcb2d20bc2b848cad57468e4e82a443` |
| `image refs\environment imperfections 1.jpg` | 2026-12-18 17:00:30 | `0aa2b8da5f3a1d6f4123c3ee48a2f3dad3d7472ac7a0d51687de49dcb94f5613` |
| `image refs\environment imperfections 2.jpg` | 2026-12-18 17:00:43 | `546c6377f3f3d647028a06a5bf0c2f1db89c022e15b20773ecc33158ef7dea8a` |
| `image refs\environment imperfections 3.jpg` | 2026-12-18 17:00:55 | `4c33da5644eebcd445eb829866ebf189743428d17eb5238384bb3b863eb8689f` |
| `image refs\environment imperfections 4.jpg` | 2026-12-18 17:01:11 | `ec69f3d690012cce2c9858ee26865f816bc8cd0aa13e6d5e8574bcbdd4df44c6` |
| `image refs\environment imperfections 5.jpg` | 2026-12-18 17:01:24 | `0cb843cbc371b38209d6929e192ea906f34aaed139ba99d5f93baa4d2e9803a8` |
| `image refs\environment imperfections 6.jpg` | 2026-12-18 17:01:43 | `55f180bbd5a38197ca5d9fc7fc2577956f87f3537cdd8c90c295f8fd860f7e5a` |
| `image refs\Rain and moisture.jpg` | 2026-12-18 17:02:42 | `bdfdc0e60643acdd9f58eae12f697db264f94daad53fe1f3d61ee839fbc17ade` |
| `image refs\Volumetric-style dust.jpg` | 2026-12-18 17:02:26 | `dc1825b2474ca472595bd60e0573706108537adde6c48bf3d48e28d68d1d6122` |
| `image refs\W1.jpg` | 2026-12-18 17:04:33 | `e04d8e31ce1a5b2f21c88a5c8afdc7acc3ffb7eef7166bd09a0c3eb06d03abcb` |
| `image refs\W2.jpg` | 2026-12-18 17:04:44 | `7a669f2214815df1f9e964d7570b727c50d04b90328c0f704f2e47cb4f70dc1d` |
| `image refs\W3.jpg` | 2026-12-18 17:04:50 | `80cb30e95cfeae2d0f7e1971d66fca81af1154ef927aadd57c0efefb544d6c96` |
| `image refs\W4.jpg` | 2026-12-18 17:05:04 | `605915871d51b189897a51b74b6bcd69aab3780d5038b2d1ecb4d56989a1c8c7` |
| `image refs\W5.jpg` | 2026-12-18 17:05:24 | `4eb4fa3f62d409a8c528ca6d6f740f65776738abaf5e1c9ed52042c6a45167b3` |
| `more discussion with ai.txt` | 2026-12-18 17:10:15 | `634493307a94a2b347ab85ec7d6a3b4bbd3813dd1c40684ababfd274e6e192a5` |
| `THE HOLLOW.txt` | 2026-12-18 16:33:44 | `c8a5e206281837cd87677ef39aa7ffeb9ef00bfdaef4438b172298b399715d0e` |
| `VISUAL REALISM EXPANSION.txt` | 2026-12-18 17:07:56 | `34f4c363cfb8fd8641ec5936a33687e8348fa2547f5458b861355b5d8a851fbf` |


To re-verify later: Get-FileHash -Algorithm SHA256 <file> and compare. Any mismatch means an original was changed after Phase 0.

