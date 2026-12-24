# The Huntress: model validation (2026-12-22)

Source: `assets from user/horror character/the Huntress/` (the owner's three GLBs, reference images and written brief `0.txt` - `3.txt`). The owner generated the models from
their own reference images with a service they call **"Miora"** and downloaded the results; the service's terms for outputs are **not yet confirmed** (manifest status
`blocked-pending-owner-decision`, outputs git-ignored). **Since 2026-12-24** the owner has confirmed the terms allow publishing, and the built models are in the repository. Originals are never modified. Tools: `tools/city/glbinfo.mjs` (inspect), `tools/characters/splat.mjs` (point render),
`tools/characters/retopo.mjs` (retopology + bake).

## What the three files are
| | calm | hunter | chainsaw |
|---|---|---|---|
| Appearance (brief 1.txt) | Stage 1-2: natural woman, clean burgundy floral dress, ponytail, barefoot | Stage 3: bloodied, torn dress, scars | Stage 3 holding the chainsaw (merged into the mesh) |
| Pose | T-pose (arms out, slightly down) | T-pose | standing, both hands on the saw |
| File size | 51.2 MB | 52.4 MB | 55.8 MB |
| Geometry | 1 mesh, 909,671 vertices, **1,496,616 triangles** | 1,490,216 triangles | 1,493,998 triangles |
| Material | 1 material, 3 textures 4096x4096 JPEG (base colour, normal, metal-rough), metallic factor 1 / roughness factor 1 (the map drives both) | same | same |
| Skeleton / skin weights / animations | **none** | **none** | **none** |
| Attributes | POSITION, NORMAL, TEXCOORD_0 (no tangents, no second UV set, no vertex colours) | same | same |
| Size / orientation | 1.17 units tall (x1.43 for 1.68 m), feet on y = 0, front faces +z, 0.83 wide | 1.17 / 0.79 wide | 1.06 / 0.50 wide, 0.59 deep |
| Face, eyes, hair, dress, shoes | **all one mesh and one material** (no separate eye / hair / dress meshes) | same | same |

## Findings (against the checks of the brief, section 4)
- **Anatomy and face:** recognisable and consistent from all angles; proportions natural; hands have five separate fingers (verified on the sculpt and in the 24 k-triangle bake);
  no malformed limbs. The face of the calm model is stern rather than neutral (the reference sheet is calmer): an expression issue, not geometry.
- **Not game-ready as delivered:** 1.5 M triangles and ~900 k vertices per character, 51-56 MB per file. The budget for a hero character is ~25 k triangles (LOD0).
- **UVs are unusable for decimation:** the automatic atlas is thousands of tiny islands, so a normal decimation (which keeps UVs) stalls at ~300 k triangles and cannot be textured.
  Solution used: weld by position, decimate **geometry only** (meshoptimizer, `Permissive`), make new UVs, bake colour / normal / metal-rough from the sculpt.
- **No rig:** nothing can be animated yet. The brief's route (AccuRIG + Mixamo) needs the owner's own accounts and downloads; an in-repo alternative is possible (see below).
- **No separate materials:** skin / dress / hair cannot be treated differently by material assignment. Region masks are derived from the baked colour (`*_masks.png`, a first
  classification: skin / dress / hair) and will drive the skin, sweat, blood and fabric shaders. Blood on the hunter model vs the burgundy dress needs a better classifier than colour alone.
- **Three separate meshes, not one master character with three skins:** the hunter and chainsaw models differ in geometry (torn hem, hair, face, pose). They are baked independently;
  the encounter system will swap models while she is out of sight. Sharing one rig definition (same bone names / proportions) keeps animation reusable.

## Result of the retopology + bake (`retopo.mjs`)
| | calm | hunter | chainsaw |
|---|---|---|---|
| LOD0 / LOD1 / LOD2 triangles | 23,862 / 5,976 / 1,490 | 23,950 / 5,990 / 1,474 | 23,782 / 5,980 / 1,456 |
| Vertices (LOD0) | 31,321 | 32,804 | 33,856 |
| UV charts, texel size | 4,895, 1.8 mm | 5,393, 1.6 mm | 5,941, 1.9 mm |
| Distance to the sculpt: median / 99th percentile / max | 1.0 / 2.4 / 9.2 mm | 1.0 / 2.4 / 10.5 mm | 1.2 / 3.5 / 11.2 mm |
| Textures | 2048x2048: base (JPEG q92), normal (PNG), metal-rough (JPEG) | same | same |
| File (3 LODs + textures) | 5.4 MB | 5.9 MB | 6.6 MB |
Pixel-level check by eye against the sculpt: face, hair strands, dress folds, fingers and the hunter's wounds / the chainsaw survive. The three states render in the street
(`captures/char/sheet_street_states.png`, look-dev: `?char=huntress_hunter`, keys 1 / 2 / 3).

## Known limits
- 4.9 - 5.9 k small UV charts: seams are padded (8 px) but a UV-aware simplifier / a better chart merge would reduce them; the owner can see seams only under extreme close-ups.
- The T-pose files must be rigged and re-posed before they can stand naturally; until then she appears in a T-pose placeholder.
- Skin, dress and hair currently use the baked maps as they are (no extra realism shader yet): they look pale and a little washed out in the torch beam.
