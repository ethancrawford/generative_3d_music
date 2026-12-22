const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * Rank each area within its own list as a 0-1 percentile (0 = smallest,
 * 1 = largest). Used so a flat-face candidate's size score reflects how
 * significant it is *relative to the other surfaces found on the same
 * part*, rather than an absolute multiple of a fixed threshold.
 *
 * Why this matters (found via real kitbash data, not synthetic tests):
 * with a single absolute threshold, a tiny facet on a faceted/greebly
 * surface and the part's one genuinely large flat panel both score close
 * to the maximum once they're individually flat - the size term saturated
 * at 9x minArea, which a great many small-but-valid facets cleared just as
 * easily as the large panel did. Percentile ranking spreads that back out.
 *
 * Known trade-off, worth remembering when reading scores: this is relative
 * to what else survived on *this* part, not an absolute size guarantee. A
 * part whose only candidates are all junk will still show one of them at
 * the top of the range. This is a companion to tuning `minArea` sensibly
 * (so the candidate pool itself is reasonable), not a replacement for it.
 *
 * Values within `relativeTolerance` of each other count as tied. Exact
 * equality isn't enough: identical features on a real part (eight matching
 * bolt holes, mirrored panels) differ in the far decimal places from
 * floating-point noise, and ranking them as distinct sizes would scatter
 * them across the whole range for no real reason.
 *
 * @param {number[]} areas - despite the name, any positive sizes (radii work too)
 * @param {number} [relativeTolerance]
 * @returns {number[]} same length and order as `areas`
 */
function computeAreaPercentiles(areas, relativeTolerance = 1e-3) {
  const n = areas.length;
  if (n === 0) return [];
  if (n === 1) return [1]; // the only option is, by definition, the most significant available

  const sorted = areas
    .map((area, index) => ({ area, index }))
    .sort((a, b) => a.area - b.area);

  // Equal areas must get equal percentiles - otherwise identically-sized
  // candidates (e.g. a box's six equal faces) would be arbitrarily spread
  // across the whole range purely by sort order, which would be a strictly
  // worse signal than not scoring by size at all. Tied groups get the
  // average rank across their span (the standard "fractional ranking"
  // approach), so a tie of 6 out of 6 lands at the middle of the range
  // rather than at one arbitrary end of it.
  const percentiles = new Array(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1].area - sorted[i].area <= relativeTolerance * Math.abs(sorted[i].area)) j++;

    const averageRank = (i + j) / 2;
    const percentile = averageRank / (n - 1);
    for (let k = i; k <= j; k++) {
      percentiles[sorted[k].index] = percentile;
    }
    i = j + 1;
  }

  return percentiles;
}

/**
 * Confidence for a flat-face cluster candidate.
 *
 * @param {{ angleSpreadDeg: number, angleToleranceDeg: number, sizePercentile: number }} input
 *   `sizePercentile` - from computeAreaPercentiles() across this mesh's own
 *   surviving clusters.
 * @returns {number} 0-1
 */
function scoreFlatFace({ angleSpreadDeg, angleToleranceDeg, sizePercentile }) {
  // A perfectly flat cluster (angleSpreadDeg === 0) scores 1 on planarity;
  // a cluster that only barely passed the merge tolerance scores close to 0.
  const planarity = clamp01(1 - angleSpreadDeg / Math.max(angleToleranceDeg, 1e-6));

  return clamp01(0.85 * planarity + 0.15 * clamp01(sizePercentile));
}

/**
 * Confidence for a circular-loop candidate.
 *
 * @param {{ residualRatio: number, maxResidualRatio: number }} input
 * @returns {number} 0-1
 */
function scoreCircular({ residualRatio, maxResidualRatio }) {
  return clamp01(1 - residualRatio / Math.max(maxResidualRatio, 1e-6));
}

/**
 * Confidence for a circular rim found in a closed mesh.
 *
 * A fitted rim is almost always an excellent circle (a 36-gon fits its
 * circle exactly), so circularity alone can't separate a bore from a screw
 * head - on a dense part it would score hundreds of rims at ~1.0 and leave
 * the confidence slider unable to thin them out. Size carries the rest, the
 * same idea as scoreFlatFace, but measured as radius relative to the part's
 * largest rim rather than as a rank.
 *
 * Rank was the first attempt and it misled: ranking turns any size
 * difference, however small, into a full step of score, so on Cube_001 a
 * perfect rim only 20% smaller than its neighbours (r = 0.17 vs 0.20) sank to
 * the floor of the range. A ratio keeps near-equal rims near-equal, while
 * still pushing a rivet-sized rim far below a bore. Trade-off: one very large
 * rim compresses everything else toward the floor, which is acceptable here
 * because the largest rim on a part is usually its most significant.
 *
 * @param {{ residualRatio: number, maxResidualRatio: number, sizeRatio: number }} input
 *   `sizeRatio` - this rim's radius divided by the largest rim radius on the
 *   same part, so 0-1.
 * @returns {number} 0-1
 */
function scoreRim({ residualRatio, maxResidualRatio, sizeRatio }) {
  const circularity = scoreCircular({ residualRatio, maxResidualRatio });
  return clamp01(0.85 * circularity + 0.15 * clamp01(sizeRatio));
}

export { scoreFlatFace, scoreCircular, scoreRim, computeAreaPercentiles };
