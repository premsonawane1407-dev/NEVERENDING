# THE NEVERENDING

First-person psychological-horror game that runs in the browser (Three.js 0.187, TypeScript, Vite, WebGL2, no backend). Desktop Chrome / Edge.

```
npm install
npm run dev          # then open http://localhost:5173/  (main menu). /?play = straight into the street, /?nomenu = the Camera Lab
npm run build        # type-check + production build
npm test             # unit tests (vitest)
```

* Design decisions and plans: `docs/PREPRODUCTION/` (start with `DECISIONS.md`).
* Camera: Documentary (default) and Bodycam preset, selectable in the pause menu (`BODYCAM_MATCH.md`).
* Test and measurement tools: `tools/perf/` (headless browser end-to-end checks and frame-time measurement).

## Assets and licences
Third-party assets are listed in `assets/manifest.json`; attribution is generated into `assets/CREDITS.md` (`npm run assets:credits`).
The raw downloads are **not** in this repository: several are under licences (Fab "Standard", Sketchfab "Free Standard") that do not allow redistribution, and they are about 1 GB.
The first-person **hand model is not included** for the same reason; the game runs without it (torch only). Credit notes supplied with the downloads are kept in `assets/owner-credit-notes/`.
Source code: all rights reserved unless a licence file says otherwise.
