/**
 * Round to 2 decimal places - matches the sidebar's displayed precision.
 *
 * Without this, a candidate whose real confidence is e.g. 0.8499337...
 * displays as "0.85" (toFixed rounds it) but fails a raw ">= 0.85" filter
 * comparison, since 0.8499337... is numerically just under 0.85. That reads
 * as a bug - a candidate appears to vanish at the exact threshold its own
 * label matches - even though the raw comparison was technically correct.
 * Rounding both sides to the same precision before comparing keeps what's
 * shown and what's filtered in agreement.
 */
function roundTo2dp(value) {
  return Math.round(value * 100) / 100;
}

/**
 * @param {{ confidence: number, exposure: number }} candidate
 * @param {{ confidenceThreshold: number, exposureThreshold: number }} thresholds
 * @returns {boolean}
 */
function passesFilter(candidate, { confidenceThreshold, exposureThreshold }) {
  return (
    roundTo2dp(candidate.confidence) >= confidenceThreshold &&
    roundTo2dp(candidate.exposure) >= exposureThreshold
  );
}

export { roundTo2dp, passesFilter };
