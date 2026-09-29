# Snap-Point Detector

Offline geometry analysis + read-only visual highlighting of auto-detected
snap-point candidates on kitbash/imported models.

This is Phase 1 of `docs/snap-point-detector-phase-1-plan.md` from the main
repo — detection and viewing only. Interactive editing (selecting a
candidate, adjusting it, promoting it into `object-library.json`) is Phase 2
and hasn't been built yet.

## What's here

```
bin/snap-detect.js     CLI: run detection against a model or directory
src/geometry/          pure, framework-free detection algorithms + tests
src/detect.js          wires the geometry algorithms into candidate output
src/schema.js          candidate/sidecar schema + validator
src/gltfGeometry.js    extracts geometry from a loaded GLTF scene (CLI-only)
src/nodeShims.js       browser globals three.js's loaders expect under Node
config/default.json    detection thresholds - edit this, not the code
viewer/                standalone Vite app for reviewing candidates visually
fixtures/               a small synthetic .gltf + its .detected.json, used
                        as the viewer's default sample and as a manual
                        smoke-test fixture
main-app-changes/      the one file (and doc) meant for the *main* repo,
                        not this package - see main-app-changes/README.md
```

## Setup

This package expects to live at `tools/snap-detector/` inside the main
project's checkout (not as a standalone clone) — see
`main-app-changes/README.md` for why, and the two small edits the main repo
needs first.

```bash
cd tools/snap-detector
pnpm install
pnpm test
```

## Detecting candidates

```bash
# Single file
pnpm detect path/to/part.glb

# Directory (recurses)
pnpm detect path/to/kitbash-pack/

# Custom thresholds, output location
pnpm detect path/to/part.glb --config my-thresholds.json --out out/
```

Each `<name>.<ext>` gets a `<name>.detected.json` sidecar next to it (or in
`--out` if given). Nothing is written into `object-library.json` — that's
deliberate, see the plan doc.

The CLI prints a summary at the end: candidate counts, confidence range, and
a flagged list of any file that produced zero candidates (check those
first — it usually means the mesh has no genuinely flat or circular
surfaces at the current thresholds, which is itself useful information).

### A known, expected noisy case

A finely-tessellated curved surface (e.g. a cylindrical tube wall) will
produce one small flat-face candidate per segment, in addition to any true
circular openings. This isn't a bug — each segment genuinely is flat — it's
exactly the kind of thing `minArea` in `config/default.json` and the
confidence score are there to help you triage in the viewer, rather than
something the detector should try to silently merge away.

## Viewing candidates

```bash
pnpm viewer
```

Opens a small Vite app. By default it loads the bundled sample
(`viewer/public/sample.gltf` + `sample.detected.json` — the same synthetic
box + open-ended tube used in the test suite).

**Drag a folder onto the window** to load a real batch: it recurses through
whatever's dropped, pairs models with their `.detected.json` sidecars by
matching filename stem (regardless of which subfolder each ended up in),
and loads the first pair alphabetically. If a `pnpm detect` batch produced
several pairs, the rest are listed in the console rather than loaded — there's
no in-viewer switcher yet, re-drop (or narrow what you drop) to look at a
different one.

Only self-contained models work via drag-drop for now: a binary `.glb`, or
a `.gltf` with embedded (`data:` URI) buffers/images — which is what
`pnpm detect`'s own fixtures and most single-file kitbash exports look
like. A `.gltf` that references a separate `.bin` or external textures will
give you a clear error explaining why (there's no server for the browser to
fetch siblings from in a drag-drop context, and resolving them against
`blob:` URLs needs a `LoadingManager` URL-modifier that hasn't been built —
worth adding if this turns out to matter once real kitbash data is tried).

Alternatively, point it at files served from the dev server's own root via
query params:

```
http://localhost:5183/?model=/my-part.glb&candidates=/my-part.detected.json
```

Whatever you pass has to be reachable from the dev server's own root — the
simplest approach is to copy or symlink the model and its sidecar into
`viewer/public/`, or add another folder to `server.fs.allow` in
`viewer/vite.config.js` if you'd rather point at files elsewhere on disk.

Markers are coloured red→green by confidence; circular candidates get a
ring at the fitted radius, flat candidates get a translucent panel at the
detected size — both oriented to the detected normal, so a bad orientation
is as visible as a bad size or position.

## Retuning thresholds

Edit `config/default.json` (or pass `--config` with your own copy) rather
than touching the algorithm code. Expect to do this iteratively as you run
the detector across a real batch of parts — see Section 6 ("Dogfooding
pass") of the plan doc.

## Known limitations (Phase 1, by design)

- **No editing.** Candidates are read-only in the viewer. Phase 2 adds
  selection, `TransformControls`-based adjustment, and a promote/reject
  workflow with a save path back into `object-library.json`.
- **DRACO-compressed or texture-heavy glTFs**: the CLI loads geometry only
  (via `GLTFLoader.parse()` against a raw buffer, no DOM); DRACO decoding
  isn't wired up, so a DRACO-compressed source will fail to load. Most
  kitbash exports aren't DRACO-compressed, but if yours are, decompress
  first or shout and this can be added.
- **Circle fitting is algebraic (Kasa), not geometric least-squares.** Fine
  for the near-circular loops real sockets produce; a loop that's only
  vaguely circular will get a poor (and correctly low-confidence) fit
  rather than a wrong one.
- **Multi-file glTF (separate `.bin`/textures) isn't supported via
  drag-drop.** Only self-contained files (`.glb`, or `.gltf` with embedded
  buffers) work — see the drag-drop section above for why, and what
  properly supporting it would need (a `LoadingManager` URL-modifier keyed
  to the dropped file set).
- **No pair-switching UI.** If a dropped folder contains several
  model+sidecar pairs, only the alphabetically-first loads; the rest are
  listed in the console. Worth adding once reviewing one-at-a-time proves
  annoying in practice, not before.
- **In-plane "size" for flat-face candidates is an axis-aligned extent in
  the cluster's own plane, not a true oriented bounding box.** Good enough
  for a first-pass label; revisit if reviewers find the numbers misleading
  once real data comes in.
