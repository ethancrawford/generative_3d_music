/**
 * Stress-tests the review matching rule against real parts: makes a decision
 * on every candidate from a baseline detection, retunes the detector, and
 * checks that each decision follows its feature.
 *
 * For retunings that don't change a feature's geometry (a stricter minArea,
 * a longer exposure range, a different sharp-angle threshold) the right answer
 * is known - a candidate that survives must be matched to its own twin - so
 * this reports wrong matches as well as lost ones. For retunings that do
 * change geometry (a tighter clustering angle) there is no ground truth, so it
 * just reports how many decisions follow and how many are orphaned.
 *
 * Usage: node scripts/match-check.mjs path/to/part.glb [more files...]
 */
import { loadGltfGeometries } from '../src/loadGltfFile.js';
import { detectCandidates } from '../src/detect.js';
import { decisionFor, matchDecisions, candidateSignature } from '../src/review.js';

const VARIANTS = [
  { name: 'exposure.maxDistance 0.5 -> 1.0   (geometry unchanged)', config: { exposure: { maxDistance: 1.0 } }, geometryChanges: false },
  { name: 'flatFace.minArea 0.02 -> 0.05     (drops small faces)', config: { flatFace: { minArea: 0.05 } }, geometryChanges: false },
  { name: 'rim.sharpAngleDeg 35 -> 45        (rims only)', config: { rim: { sharpAngleDeg: 45 } }, geometryChanges: false },
  { name: 'flatFace.angleToleranceDeg 8 -> 5 (reclusters faces)', config: { flatFace: { angleToleranceDeg: 5 } }, geometryChanges: true },
];

// Tolerance, not equality: re-tracing a loop from a different starting vertex
// changes the last bits of a circle fit without changing the feature.
const EPSILON = 1e-6;
const close = (x, y) => Math.abs(x - y) < EPSILON;
const same = (a, b) =>
  a.class === b.class && a.feature === b.feature && close(a.size, b.size) &&
  a.position.every((v, i) => close(v, b.position[i])) && a.normal.every((v, i) => close(v, b.normal[i]));

for (const file of process.argv.slice(2)) {
  const [part] = await loadGltfGeometries(file);
  const baseline = detectCandidates(part).candidates;
  const decisions = baseline.map((c) => decisionFor(c, { status: 'accepted' }));
  console.log(`\n=== ${file.split('/').pop()}: ${baseline.length} baseline candidates, all given a decision ===`);

  for (const variant of VARIANTS) {
    const candidates = detectCandidates(part, variant.config).candidates;
    const { byCandidateId, orphaned } = matchDecisions(candidates, decisions);
    const byId = new Map(candidates.map((c) => [c.id, c]));

    let wrong = 0;
    for (const [candidateId, decision] of byCandidateId) {
      if (!variant.geometryChanges && !same(candidateSignature(byId.get(candidateId)), decision.signature)) wrong++;
    }
    let survivors = '';
    if (!variant.geometryChanges) {
      // Candidates present in both runs with identical geometry should all have matched.
      const baselineSigs = baseline.map(candidateSignature);
      const lost = candidates.filter((c) => !baselineSigs.some((s) => same(candidateSignature(c), s))).length;
      survivors = `, new-in-variant ${lost}`;
    }
    console.log(
      `  ${variant.name}\n    variant has ${candidates.length}; decisions followed ${byCandidateId.size}, orphaned ${orphaned.length}` +
      (variant.geometryChanges ? '' : `, matched to the WRONG candidate: ${wrong}`) + survivors
    );
  }
}
