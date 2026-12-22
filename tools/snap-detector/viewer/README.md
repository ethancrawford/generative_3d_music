# Viewer

Candidate viewer and (when a library folder is configured) reviewer. Run from the package root with `pnpm viewer`
(not from inside this folder directly — the config resolves paths relative
to itself either way, but `pnpm viewer` is the tested path).

## Reviewing: the library folder

Set `libraryDir` in `config/local.json` (or `SNAP_LIBRARY_DIR`) and the viewer
opens with a part picker, selection, accept/reject/role and autosave. See
"Reviewing candidates" in the top-level README for how it works. Without a
library folder the viewer is read-only, as below.

## Loading a real batch: drag and drop (read-only)

Drag a folder (or a model + its `.detected.json` sidecar directly) onto the
window. It recurses through whatever's dropped, pairs files by matching
filename stem regardless of subfolder, and loads the alphabetically-first
pair found. See the top-level README's "Viewing candidates" section for the
self-contained-file caveat (binary `.glb`, or `.gltf` with embedded
buffers only — no separate `.bin`/textures yet).

Listeners are on the whole window, not a specific drop box — there's
nothing to aim at, and the browser's default "navigate to the dropped file"
behaviour has to be pre-empted for the whole window regardless (a narrower
target wouldn't stop that default firing on drops elsewhere in it), so a
window-wide target is both the simpler and the more correct choice here.

## Alternative: query params

```
http://localhost:5183/?model=<path>&candidates=<path>
```

Both paths are resolved by the browser against the dev server's own root
(`viewer/`, plus whatever's in `viewer/public/`), not your filesystem
directly. Two ways to make a real batch reachable this way instead of
dragging it in:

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
  app) mark every visible candidate's position, sized and coloured by
  confidence (small/red = low, large/green = high). A dot always means "a
  candidate exists here" — see below for why its ring/panel might not be
  showing.
- **Rings** (circular candidates) sit at the fitted radius and orientation;
  **panels** (flat-face candidates) sit at the detected in-plane size and
  orientation. Compare either against the mesh to sanity-check the fit — a
  panel that looks obviously wrong-sized or mis-oriented is worth lowering
  `minArea`/tightening `angleToleranceDeg` for, or just ignoring if it's an
  isolated case.
- Circular candidates are labelled `hole`, `boss` or `opening` in the
  sidebar - see "Circular rims" in the top-level README for what each means
  and why there can be several per hole.
- The sidebar lists every visible candidate, sorted by confidence, for
  cross-referencing an id back to the plan doc's schema when you're deciding
  what's worth promoting later. Each entry's right-hand number is
  `confidence / exposure`.
- **Dot colour encodes both confidence and exposure at once**: hue runs
  red→green with confidence, and saturation scales with exposure. A
  confidently-flat candidate that's also poorly exposed (buried, facing
  into nearby geometry) reads as dull grey-green rather than vivid green —
  worth knowing when a part looks like it has fewer good candidates than
  its raw confidence numbers would suggest; some of the "green" ones are
  actually desaturated.

### Taming the overlap on a real part

On a dense greeble part with 100+ candidates, showing every ring and panel
at once is unreadable regardless of how good the detection is — this is
the "things get lost when they're all overlapping" problem. Three controls
address it, independently:

- **The "min confidence to show" and "min exposure to show" sliders**
  filter which candidates appear at all — both their dot and their sidebar
  entry — and combine (a candidate must clear both to show). Push either up
  to narrow what's visible; the count below the sliders tracks how many of
  the total are currently shown.
- **Rings/panels only show by default above confidence 0.7** (a fixed
  threshold in `main.js`, `EXTENT_ALWAYS_VISIBLE_CONFIDENCE` — not yet
  exposed as its own control; exposure doesn't currently affect this,
  colour desaturation is exposure's visual channel instead). Below that,
  only the dot shows, keeping the view legible even with the filter sliders
  set low. **Hover a candidate in the sidebar list to reveal its ring/panel
  regardless of confidence** — this is how to inspect a specific
  low-confidence candidate without turning every other one on at the same
  time.

Nothing here is clickable yet, and dropping a folder with several pairs in
it only loads one (the rest are named in the console) — both are Phase 2 /
follow-up territory, not this pass.
