# Snap-Point Detector

Offline geometry analysis + read-only visual highlighting of auto-detected
snap-point candidates on kitbash/imported models.

This began as Phase 1 of `docs/snap-point-detector-phase-1-plan.md` from the
main repo — detection and viewing. Phase 2, interactive review and editing,
is under way: the review data model and the server that saves it exist (see
"Reviewing candidates" below); the viewer UI that uses them does not yet.

## What's here

```
bin/snap-detect.js     CLI: run detection against a model or directory
bin/snap-export.js     CLI: export approved snap points into the main app
src/libraryEntry.js    reviewed part -> object library entry, and merging into an existing file
src/exportLibrary.js   reads the library folder, writes the app's files (Node)
src/geometry/          pure, framework-free detection algorithms + tests
src/review.js          review decisions (status, role, hand edits, hand-added candidates)
                       and how they re-attach to candidates after re-detection
src/geometry/faceBasis.js  the axes a face's width/height are measured along (shared)
src/libraryApi.js      serves a library folder to the viewer and saves reviews (Node)
src/libraryConfig.js   works out which folder is the library (config/local.json / env var)
src/detect.js          wires the geometry algorithms into candidate output
src/schema.js          candidate/sidecar schema + validator
src/gltfGeometry.js    extracts geometry from a loaded GLTF scene, merging the
                       primitives of multi-material meshes (CLI-only)
src/loadGltfFile.js    Node loader shared by the CLI and the diagnostic scripts
src/nodeShims.js       browser globals three.js's loaders expect under Node
config/default.json    detection thresholds - edit this, not the code
viewer/                standalone Vite app for reviewing candidates: picker, selection,
                       accept/reject/role, autosave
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

## Circular rims: holes and bosses in closed meshes

Found after real data showed the detector missing every through-hole on two
parts (see the second dogfooding findings). The original circular detector
traces *open boundary loops* - gaps in the surface - and a through-hole in a
watertight solid has no gap: it's a tunnel, and its rim is an ordinary edge
with a face on each side, set apart only by the sharp angle between them. So
`src/geometry/rimLoops.js` finds them differently: it collects edges whose
two faces meet at more than `sharpAngleDeg`, traces closed loops of them,
and keeps those that fit a circle. The two methods can't overlap - a
boundary edge has one face and a sharp edge needs two.

Every circular candidate now has a `type.feature`:

| feature   | meaning                                                          | found by            |
|-----------|------------------------------------------------------------------|---------------------|
| `hole`    | a bore or hole rim: the surrounding faces point toward the axis  | rim loops           |
| `boss`    | a stud/peg rim: the surrounding faces point away from the axis   | rim loops           |
| `opening` | a gap in an open surface                                         | boundary loops      |

Both holes and bosses are reported because a peg's rim is just as snappable
as the hole it mates with.

- **One candidate per rim**, ids `rim_000`... A through-hole yields one at
  each end, and a counterbored hole one per step (Mechanical_part1's four bolt
  holes give 16 rims plus the bore's 2). Grouping a hole's rims into a single
  feature is left for later.
- **`normal` points out of the material**, the way the opening faces, rather
  than following the loop's arbitrary winding.
- **Confidence includes size relative to the part's largest rim**, like flat
  faces include relative size. A fitted rim is nearly always a near-perfect
  circle, so without this a dense part scores hundreds of tiny rims at ~1.0
  and the confidence slider can't thin them out (Cube_015 has 236, 74 of them
  under r = 0.03). It's a ratio (radius / largest radius), not a rank: ranking
  was tried first and turned a 20% size difference between two perfect rims on
  Cube_001 into a drop to the bottom of the scale. One very large rim on a part
  compresses every other rim toward the floor - acceptable, since the largest
  rim is usually the most significant, but worth knowing.
- **Primitives are merged.** glTF stores a multi-material mesh as several
  primitives, which the loader hands back as separate meshes. Analysed apart,
  the seam between them looks like an open boundary (a fake hole), faces
  never cluster across it, and exposure rays only see their own half.
  `extractMeshGeometries` now merges primitives that three's loader records
  as belonging to the same glTF mesh, and leaves separate objects separate.

Tune via the `rim` section of `config/default.json`: `sharpAngleDeg` (35),
`maxResidualRatio` (0.05), `minLoopPoints` (8), and `minRadius` (0, in model
units - raise it to drop screw-head-sized rims outright).

Limitations:

- **Very low-poly circles aren't found** - roughly 10 segments or fewer. Their
  wall facets are themselves sharper than the threshold, so rim vertices pick
  up a third sharp edge and the loop is skipped.
- **Through and blind holes look the same**; both are `hole`.
- **A boss's base rim, where it meets the plate, is reported as a `boss`
  too.** It isn't a useful attachment point; its exposure is usually low.
- **Exposure can't see a hole's depth**, for the same reason described under
  "axial recession" below.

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
pnpm topology path/to/part.glb       # open edges, separate pieces, and genus (= through-holes, if closed)
```

All three accept multiple file paths. They're what produced the concrete
numbers in the findings below, rather than guesses from the viewer alone.

## Reviewing candidates (Phase 2)

Slices 1 and 2 of the review workflow are built: select a candidate, accept or
reject it, give it a role, edit its geometry, add candidates by hand, and have
all of that saved beside the model automatically. Exporting the result into the
main app is described under "Exporting to the main app" below. Live
re-detection in the browser is not built.

### Pointing the viewer at your library

Create `config/local.json` (git-ignored; `config/local.example.json` shows the shape):

```json
{ "libraryDir": "../../assets/kitbash" }
```

Relative paths are resolved from this tool's folder, not from where you ran
the command. The `SNAP_LIBRARY_DIR` environment variable overrides the file.
With neither set the viewer behaves as it always did: the bundled sample,
`?model=&candidates=` and drag-and-drop, with nothing saved. Run `pnpm detect`
on the library folder first, then `pnpm viewer`.

### Using it

- **Part picker** (top of the sidebar) lists every model under the library
  folder with `decided/total` - decided means accepted or rejected. Parts with
  no `.detected.json` are listed greyed with a hint to run `pnpm detect`.
  - **Refresh** (the ↻ button, and automatically when you return to the
    window) re-scans the folder, so models and sidecars you copy in appear
    without restarting. Only parts whose files changed are re-read; the open
    part and any unsaved change in it are never touched.
  - `]` / `[` open the next / previous detected part, in the order the picker
    shows (so "hide completed" applies). **Next undecided** jumps to the next
    part with candidates still pending, wrapping round. The next part's model
    is fetched in the background so moving on is quick.
  - **Hide completed** hides parts with nothing left pending. The open part
    always stays listed, and undetected parts stay (they are work still to do).
- **Bulk**: "Accept N shown" / "Reject N shown" act only on candidates that are
  pending *and* currently shown by the confidence/exposure filters. A count
  confirmation comes first, and the whole action is one undo step.
- **Select** by clicking a dot (the nearest-to-camera dot within 14px of the
  cursor wins; a drag that orbits is not a click) or a row in the list.
  Keys: `A` accept, `R` reject, `P` back to pending, `J`/`K` next/previous in
  the order shown, `Esc` deselect. Nothing advances on its own.
- **Editing** (needs a library folder; the selected candidate only):
  - `M` move, `T` turn (change which way it faces), `S` size show a transform
    gizmo on the selection; pressing the same key again hides it, and so does
    selecting another candidate. Moving uses the world axes (hold `Shift` for a
    tenth of the pointer movement); turning and sizing use the candidate's own.
    A face resizes its width and height independently; a circle resizes
    uniformly, whichever handle you drag. Twisting a face about its own normal
    does nothing, because that isn't stored. One drag is one undo step.
  - `N` (or *Add candidate*) then a click on the model places a new face at
    the clicked point, facing you, about a tenth of the part across and already
    **accepted** (you placed it on purpose). `Esc` cancels. A hand-added
    candidate can be switched between Face and Circular in the panel (size is
    converted), and deleted. Detected candidates can't be deleted - Reject hides
    them and survives re-detection.
  - Edited detected candidates show a pencil in the list and a *Reset to
    detected* button.
  - `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`) undo and redo every change to the
    open part - status, role, edits, adds, deletes, discarded orphans - for as
    long as it stays open. Typing a role counts as one step.
- **Dot size** scales with the part's size automatically, with a slider to adjust it.
- **Role** is free text with autocomplete from roles used anywhere in the
  library. While the role field has focus, letters type; `Enter` or `Esc`
  leaves it and the shortcuts work again.
- **How it looks**: accepted candidates get a cyan outline and always show
  their extent (cyan is outside the confidence scale, so it can't be mistaken
  for "high confidence"); the selected one is outlined white; rejected ones
  are hidden unless "show rejected" is ticked, then dimmed at the bottom of
  the list. A rejected candidate stays listed while it is selected, and `J`/`K`
  continue from where it was in the list.
- **Saving** is automatic, half a second after the last change, to
  `<stem>.review.json` beside the model. The indicator shows saving / saved /
  failed. A failed save keeps the change in memory and retries on your next
  change; switching part (or dropping files) is refused while a save is
  failing, and closing the tab prompts.
- **Orphaned decisions** - decisions that no longer match any candidate after
  re-detection - appear in a collapsible section above the list, each with a
  Discard button. They are written back unchanged until you discard them.
- Dropping files still works for a quick look but is read-only: nothing is saved.

### Files

Detection output and human decisions are kept in separate files:

| file | written by | regenerable? |
|---|---|---|
| `<stem>.detected.json` | `pnpm detect` | yes - overwritten on every run |
| `<stem>.review.json` | the viewer, via the library server | no - it's your work |

The detector's candidates deliberately carry no `role`, `reviewed` or
`status` field; those exist only in the review file (older sidecars that
still have them validate fine and the fields are ignored).

A review file holds one decision per candidate you've said something about
(`status`: `pending` / `accepted` / `rejected`, plus an optional `role` and, if
you've moved, turned or resized it, an `override` with the new position, normal
and size). Candidates you added by hand are in a separate `manual` list.
Candidate ids are positional (`flat_017`, `rim_003`) and shift whenever
thresholds change, so a decision can't be keyed by id. Each one stores a
geometric signature of its candidate and is **re-matched by geometry**
(`matchDecisions` in `src/review.js`): same class and feature, normals within
10 degrees, sizes within a factor of 1.5, and centres within half the smaller
size. The closest pairs are assigned first and nothing is used twice. A
decision that finds no candidate is returned as *orphaned* - to be shown, never
dropped silently.

**Edits keep their link to the detector.** A decision's signature is always
the candidate's *detected* geometry; the edit is stored alongside as
`override`. So a moved candidate still re-matches the detector's version of it
after re-detection, and if the detector stops producing it the decision -
override included - is orphaned rather than lost. Hand-added candidates are
unknown to the detector, so they are never matched and never orphaned.

**Face width and height axes.** A face's `w` and `h` are measured along a basis
derived from its normal alone (`src/geometry/faceBasis.js`: `u = helper x
normal`, `v = normal x u`, with the helper world X unless the normal is nearly
parallel to it). The detector measures along it, the viewer draws and resizes
along it, and an exporter should use it too. (Before this was shared the viewer
drew panels with a different twist, so they didn't line up with the measured
extents.)

Tested against real parts (`node scripts/match-check.mjs part.glb`): make a
decision on every candidate, retune the detector, check each decision follows
its own feature. Across Mechanical_part1, Cube_001 and ScifiPlate14 and
three retunings that leave a feature's geometry alone, there were no wrong
matches and every orphan was a candidate the retune had really removed. When
face clustering itself changes (angle tolerance 8 to 5), 95-100% of decisions
still followed.

### The server

`src/libraryApi.js` is mounted on the viewer's dev server under `/api` (see
`viewer/libraryPlugin.js`). Given the library folder, it lists the models in
it (each with its sidecar and review if present), serves model and JSON files,
and saves review files. It reads and writes disk on behalf of a browser, so
it's narrow on purpose - nothing outside the folder is reachable (`..`,
absolute paths and symlinks are all refused), only `.glb`/`.gltf`/`.json` are
served, the only thing it will write is a `<stem>.review.json` beside an
existing model, saves go through a temp file and rename, and request bodies
are capped at 1 MB. It exists only on the dev server; a static `vite build`
has no saving.

`GET /parts` includes each sidecar's and review file's last-modified time
(`sidecarModified`, `reviewModified`; null when absent) so a re-scan can tell
what to reload.

The picker reads every part's sidecar and review file up front (for the
progress counts and role autocomplete). That's instant for a kit of dozens of
parts; a library of hundreds would want that moved server-side.

### Testing

`pnpm test` covers the logic (review matching, state with edits and undo,
autosave, picking, ordering, marker frames and gizmo maths, the server).
`pnpm browser-check` drives the real viewer in Chromium against a throwaway
library: clicking, every key, the role field, autosave, reload, a failing save,
orphans, read-only mode, adding a candidate on the surface, moving, resizing,
undo/redo, reset and delete. The gizmo handles themselves aren't dragged by the
script; a hook commits a transform exactly as releasing a handle does. It needs
Playwright installed separately and isn't part of `pnpm test`.

## Exporting to the main app

```bash
pnpm export-library --dry-run          # report only, writes nothing
pnpm export-library                    # the library folder from config/local.json
pnpm export-library path/to/kitbash    # or a specific folder
```

For every reviewed part this writes, in the main app:

- an entry in `src/domain/visual/kitbash-library.json`, which the app loads
  alongside `object-library.json`
- a copy of the model in `public/assets/models/kitbash/`

Only **accepted** candidates are exported, with hand edits applied, plus
accepted hand-added ones. Accepted points without a role are exported with
`role: null` and counted in the report.

**Re-exporting is safe.** The exporter owns `type`, `model.path`, `boundingSize`
and `snapPoints` and overwrites them every time. Everything else in an entry
(name, category, tags, affinities, `model.scale`...) is filled in once, when the
entry is created, and is yours to edit. Nothing is ever deleted from the file:
entries this run didn't update are listed in the report.

An entry's id comes from the model's path (`set_a/Cube_001.glb` becomes
`kitbash_set_a_cube_001`), so renaming or moving a model creates a new entry and
leaves the old one behind for you to remove.

Snap points are in the model file's own space, unscaled. Refer to them by
`role`: `sourceId` is only for tracing one back to the review, and changes when
detection is re-run. `up` is derived from the normal (the axis a face's height is
measured along), so it makes a part's roll repeatable but not yet something you
can choose. When the app attaches two parts, it turns the new one so the two `up`
directions point the same way.

The report warns about accepted points that no longer match the current
detection; open the part in the viewer to redo or discard them.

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

## Findings from real kitbash data (second dogfooding pass)

Six more real parts, from two more kitbash sets. Fixed one real bug and
surfaced two genuine, distinct detection limitations - worth separating
clearly since they call for different responses.

**Fixed: a display/filter rounding mismatch.** A candidate on Cylinder_006
had real confidence `0.8499337991912504` - displayed as "0.85" (`toFixed`
rounds up) but numerically below 0.85, so the "min confidence" slider's raw
`>=` comparison correctly excluded it at threshold 0.85 while its own label
said it should be included. `viewer/candidateFilter.js` now rounds both
sides to the same 2dp precision the sidebar displays before comparing, so
what you see and what gets filtered can't disagree. Covered by a test using
the exact real value that exposed it.

**Root cause found: through-holes in closed meshes are invisible to the
current circular detector.** (An earlier version of this section blamed
texture decals and closed discs; that was wrong, and is corrected here.)
Circular detection traces *open boundary loops* - gaps in the surface. A
through-hole in a watertight solid has no gap: it's a tunnel, and its rim is
a sharp crease between the flat face and the bore wall, with faces on both
sides. So the detector can only ever report a hole if the mesh happens to be
open there. Confirmed two independent ways:

- *Mechanical_part1, inspected live in Blender:* the base mesh has 0
  boundary and 0 non-manifold edges, and an Euler characteristic of -8,
  i.e. genus 5 - exactly the 5 through-holes you see (the large central
  bore plus 4 bolt holes). Sharp-edge loop tracing finds the bore's two
  rims as clean circles (r = 0.1085, 36 segments, 0.07% radial error).
- *Both exported files:* the crease-loop method (now `rimLoops.js`) finds
  the bore rims in Mechanical_part1 and 20 circular rims in Cube_001 (the
  two pairs of facing plates, r = 0.2047 / 0.1968, 32 segments each).

The 8 bolt-hole rings that *were* detected on Mechanical_part1 were found
for the wrong reason. The mesh has one material slot, but 800 faces carry
an out-of-range `material_index` (568). The glTF exporter splits those off
as a second primitive, and the seam between the two primitives looks like an
open boundary to the detector - 160 seam edges, which is exactly 8 loops of
20. They land on real hole rims by coincidence of where the stray index was
painted. Two consequences worth knowing: the CLI treats each glTF primitive
as a separate part, so multi-material meshes are analysed in pieces (seams
become fake boundaries, and exposure rays only see their own piece), and
the exported triangle count equals the unsubdivided base mesh exactly, so
the Subdivision modifier isn't applied on export (harmless for detection -
a clean cage is easier to analyse - but the export isn't the smooth shape the
Blender viewport shows).

Fixed: see "Circular rims" above. Rims in closed meshes are now found as
loops of sharp edges, and a file's primitives are merged back into one part
before analysis - after which Mechanical_part1 has no open boundary loops at
all, as Blender said, and the bore and every bolt-hole step show up as real
rims. `pnpm topology` prints the through-hole count (genus) as a cross-check.

**Discovered, not yet addressed: exposure doesn't see axial recession
depth.** ScifiPlate14 has candidates reading as fully exposed
(`exposure: 1`) that still look "interior" by eye - specifically, circular
openings at the narrow end of tapered dome shapes where they join a hollow
cylinder running back into the main structure. This is a different failure
mode from the "blocked by a nearby wall" case exposure already handles
well (verified against ScifiPlate12/Cylinder in the first pass): a ray cast
straight down a tube's own bore travels the length of that empty channel
without ever hitting the tube's walls, because the walls run roughly
*parallel* to the ray, not across it. The channel is deeply recessed
relative to the part's outer surface, but nothing stands directly in front
of the candidate to register as a block. A narrow sampling cone (the
current `coneAngleDeg: 12`) can't catch this either - the walls are far
outside even a wide forward-facing cone, since they're beside the ray, not
ahead of it. A meaningful fix would need a different kind of test - e.g. a
secondary *radial clearance* check (sampling roughly perpendicular to the
normal, not around it, to detect "am I inside a narrow channel" rather than
"is something in front of me") - not a config tweak, a genuinely new signal
alongside `exposure`. Not implemented in this pass; flag if wanted.

**Observed, likely out of algorithmic scope: "already-functional" interior
surfaces.** Also on ScifiPlate14, a row of small connector pipes joining two
larger structural features each registered high confidence and `exposure: 1`
on their top faces - correctly, geometrically: nothing blocks a ray cast
straight up off the top of a pipe sitting in open air. The sense in which
they're "interior" seems to be about design intent, not occlusion - a
connector that's already doing a structural job between two existing parts,
rather than a surface a human would deliberately mount something new onto.
That's a judgement about what the geometry is *for*, which isn't something
a geometric test can resolve - this reads as squarely Phase 2 manual
role/reject territory, not a gap in the exposure heuristic.

## Known limitations (Phase 1, by design)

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
