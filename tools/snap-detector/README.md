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

Markers are coloured red→green by confidence, and desaturated toward grey
by exposure (see below) — a confidently-flat but buried candidate reads as
dull/grey rather than vivid green. Circular candidates get a ring at the
fitted radius, flat candidates get a translucent panel at the detected
size — both oriented to the detected normal, so a bad orientation is as
visible as a bad size or position. Two sliders filter what's shown at all
(by confidence, by exposure); extent geometry additionally only shows by
default above confidence 0.7, with the rest revealed on hover — see
`viewer/README.md` for the reasoning.

## Exposure: flagging candidates that face into the mesh itself

Added after the first dogfooding pass surfaced a problem confidence can't
see: a candidate can be a perfectly flat, appropriately-sized surface
(high `confidence`) while also being physically unreachable - facing
directly into solid material, or into a gap too tight for anything to ever
mate with it. Confidence measures flatness and relative significance; it
says nothing about whether anything could actually approach the candidate
from outside the part.

Each candidate now also carries an `exposure` score (0–1), computed in
`src/geometry/exposure.js`: cast a ray from the candidate's position along
its normal (plus a few jittered neighbours within a narrow cone, for
robustness against single-ray edge cases) and check whether it escapes
without hitting the mesh again within `maxDistance`. 1 means every sampled
ray escaped cleanly; 0 means every one was immediately blocked.

**This is a score, not a filter** — nothing in `detect.js` drops a
candidate based on exposure, the same way nothing drops one based on
confidence beyond `minArea`/`maxResidualRatio`. Two reasons:

- It depends on the mesh being reasonably watertight, which real kitbash
  parts aren't guaranteed to be.
- A low score doesn't necessarily mean "unusable" - kitbash parts are
  often *designed* to interpenetrate on assembly (a pipe meant to insert
  partway into a socket). A human, or eventually the assembly resolver,
  needs to see and override that judgement, not have it silently discarded.

Confirmed against the real Cylinder/ScifiPlate12 data from the first
dogfooding pass: several candidates there score `confidence: 1.00,
exposure: 0.00` — exactly the "looks like a great surface, but it's buried"
case this was built to catch. Ray-casting cost was negligible at these
triangle counts (ScifiPlate12, ~2,700 triangles, 178 candidates × 7 samples
each: well under half a second end to end, including everything else the
CLI does).

Tune via `config/default.json`'s `exposure` section
(`sampleCount`, `coneAngleDeg`, `maxDistance`, `rayOriginEpsilon`) the same
way as the other thresholds. `maxDistance` is in the model's own units, like
`minArea` and `planeDistanceTolerance` — the same per-pack retuning
expectations apply.

**Known simplification**: flat-face candidates exclude their own source
triangles from the ray test (so a ray starting exactly on a candidate's own
surface can't immediately graze it); circular candidates don't have an
equivalent exclusion set wired up yet. The practical risk is lower there,
since a circular candidate's position sits at the centre of an opening
rather than embedded in a source triangle - but a visual check in the
viewer is worth doing if a circular candidate's exposure looks implausibly
low.

## Retuning thresholds

Edit `config/default.json` (or pass `--config` with your own copy) rather
than touching the algorithm code. Expect to do this iteratively as you run
the detector across a real batch of parts — see Section 6 ("Dogfooding
pass") of the plan doc.

Three small scripts exist to make that iteration evidence-based rather than
trial-and-error:

```bash
pnpm inspect path/to/part.glb        # mesh/triangle count, bbox size - rules scale in or out
pnpm diagnose path/to/part.glb       # raw cluster areas + circle-fit residuals, before any filtering
pnpm sensitivity path/to/part.glb    # candidate count at several minArea values, from real data
```

All three accept multiple file paths. They're what produced the concrete
numbers in the findings below, rather than guesses from the viewer alone.

## Findings from real kitbash data (first dogfooding pass)

Ran the detector against two real assets (a faceted/threaded cylinder, a
dense greeble plate) rather than only synthetic primitives. Two outcomes
worth recording:

**Confidence scoring for flat faces is now relative, not absolute.**
`scoreFlatFace` used to weight size as `area / (9 × minArea)`, capped at 1 -
which meant a tiny facet on a greebly surface and the one genuinely large
panel on the same part both saturated that term once each was individually
flat, since "9× minArea" is a very low bar once `minArea` is small. In
practice this meant confidence mostly measured *flatness*, not
*significance*: everything from a stray facet to the whole base plate
landed around 0.85–0.93. It's now `computeAreaPercentiles()` in
`confidenceScoring.js` — each flat-face candidate's size score is its
percentile rank among the *other candidates found on that same part*, so
the part's most significant surfaces separate from its noise regardless of
the part's absolute scale. Trade-off worth remembering: this is relative to
what survived on this part, not an absolute size guarantee — pair it with a
sensible `minArea` (see the config section above) so the candidate pool
itself is reasonable before relative ranking kicks in.

**Discovered, not yet fixed: transitive clustering drift.** While verifying
the rework above against real data, the cylinder's *largest* clusters
turned out to score low (~0.14) despite being the biggest thing on the
part. That's not a scoring bug — those clusters really do have a high
`angleSpreadDeg` (the merge tolerance is checked between each *adjacent*
pair of faces, not against the cluster's own running average normal, so a
long chain of faces each within tolerance of its immediate neighbour can
still accumulate more total curvature than the tolerance would ever allow
in one step - a "boiling frog" effect). This was invisible before the
percentile rework because the old scoring's absolute size term inflated
exactly these large-but-drifted clusters enough to mask the planarity
penalty. It's a real, pre-existing property of `clusterFlatFaces`, most
likely to show up on any part with a subtle continuous curve (a barrel
profile, a draft angle) approximated by many small facets. Worth fixing by
checking a candidate face's angle against the cluster's running average
normal during the union-find merge (rejecting the merge if it would push
`angleSpreadDeg` past tolerance), rather than only checking the immediate
neighbour — not done in this pass since it wasn't part of what was asked
for; flag if you'd like it addressed.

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
- **Transitive clustering drift** — see "Findings from real kitbash data"
  above. A large, subtly-curved surface can score lower than its own small,
  perfectly-flat facets; this is the scoring correctly reporting a real
  property of the cluster, not a bug in the scoring itself, but the
  clustering step that produced such a cluster in the first place could be
  tightened.
