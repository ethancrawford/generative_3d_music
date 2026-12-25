// The in-plane axes a face candidate's width (w) and height (h) are measured
// along. One rule, shared by the detector (which measures along it), the
// viewer (which draws and resizes along it) and anything that exports sizes,
// so they can't drift apart.
//
// The rule depends on the normal alone: u = helper x normal, v = normal x u,
// where the helper is world X unless the normal is nearly parallel to it, in
// which case world Y. (u, v, normal) is right-handed. A twist of a face about
// its own normal is therefore not representable - it isn't stored anywhere.

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalise(a) {
  const len = Math.hypot(a[0], a[1], a[2]);
  return len > 1e-12 ? [a[0] / len, a[1] / len, a[2] / len] : [0, 0, 0];
}

/**
 * @param {number[]} normal - need not be unit length
 * @returns {{ u: number[], v: number[], normal: number[] }} unit vectors
 */
function faceBasis(normal) {
  const n = normalise(normal);
  const helper = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalise(cross(helper, n));
  const v = normalise(cross(n, u));
  return { u, v, normal: n };
}

export { faceBasis };
