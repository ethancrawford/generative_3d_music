const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * Confidence for a flat-face cluster candidate.
 *
 * @param {{ angleSpreadDeg: number, angleToleranceDeg: number, area: number, minArea: number }} input
 * @returns {number} 0-1
 */
function scoreFlatFace({ angleSpreadDeg, angleToleranceDeg, area, minArea }) {
  // A perfectly flat cluster (angleSpreadDeg === 0) scores 1 on planarity;
  // a cluster that only barely passed the merge tolerance scores close to 0.
  const planarity = clamp01(1 - angleSpreadDeg / Math.max(angleToleranceDeg, 1e-6));

  // Small slivers that just cleared minArea are less trustworthy as a real
  // mounting surface than a generously-sized one; this saturates quickly so
  // it never dominates the planarity term.
  const sizeFactor = clamp01(Math.sqrt(area / Math.max(minArea, 1e-6)) / 3);

  return clamp01(0.85 * planarity + 0.15 * sizeFactor);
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

export { scoreFlatFace, scoreCircular };
