# Viewer

Read-only candidate viewer. Run from the package root with `pnpm viewer`
(not from inside this folder directly — the config resolves paths relative
to itself either way, but `pnpm viewer` is the tested path).

## Pointing it at real output

```
http://localhost:5183/?model=<path>&candidates=<path>
```

Both paths are resolved by the browser against the dev server's own root
(`viewer/`, plus whatever's in `viewer/public/`), not your filesystem
directly. Two ways to make a real batch reachable:

1. **Copy/symlink into `viewer/public/`** — simplest for a one-off look:
   ```bash
   cp path/to/part.glb path/to/part.detected.json viewer/public/
   ```
   then `?model=/part.glb&candidates=/part.detected.json`.

2. **Serve another directory too** — edit `viewer/vite.config.js` and add
   the kitbash pack's directory to `server.fs.allow`, or add a second
   `publicDir`-style static mount if you're reviewing the same batch
   repeatedly. Not set up yet since it's a one-line addition once you know
   where your assets actually live.

## What you're looking at

- **Sphere markers** (shared `createSnapPointMarker` factory from the main
  app) mark every candidate's position, sized and coloured by confidence
  (small/red = low, large/green = high).
- **Rings** (circular candidates) sit at the fitted radius and orientation —
  compare against the mesh to sanity-check the fit.
- **Panels** (flat-face candidates) sit at the detected in-plane size and
  orientation — a panel that looks obviously wrong-sized or mis-oriented
  against the mesh is worth lowering `minArea`/tightening
  `angleToleranceDeg` for, or just ignoring if it's an isolated case.
- The sidebar lists every candidate, sorted by confidence, for
  cross-referencing an id back to the plan doc's schema when you're deciding
  what's worth promoting later.

Nothing here is clickable yet — that's Phase 2.
