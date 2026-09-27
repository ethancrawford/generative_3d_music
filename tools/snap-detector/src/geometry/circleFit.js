import { sub, add, scale, cross, dot, normalize, length } from './geometryUtils.js';

/**
 * Best-fit plane normal for a (possibly not-quite-planar) polygon, via
 * Newell's method - robust even when three consecutive points are near-
 * collinear, which a naive single cross-product normal is not.
 */
function newellNormal(points) {
  const normal = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    normal[0] += (p1[1] - p2[1]) * (p1[2] + p2[2]);
    normal[1] += (p1[2] - p2[2]) * (p1[0] + p2[0]);
    normal[2] += (p1[0] - p2[0]) * (p1[1] + p2[1]);
  }
  return normalize(normal);
}

function centroidOf(points) {
  let c = [0, 0, 0];
  for (const p of points) c = add(c, p);
  return scale(c, 1 / points.length);
}

/**
 * Build an arbitrary orthonormal (u, v) basis perpendicular to `normal`.
 */
function planeBasis(normal) {
  // Pick a helper axis unlikely to be parallel to normal.
  const helper = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize(cross(helper, normal));
  const v = normalize(cross(normal, u));
  return { u, v };
}

/**
 * Kasa least-squares circle fit in 2D.
 * Minimises the algebraic (not geometric) residual, which is fine for the
 * near-circular loops we expect here and is a simple closed-form solve.
 *
 * @param {Array<[number, number]>} points2D
 * @returns {{ cx: number, cy: number, radius: number }}
 */
function fitCircle2D(points2D) {
  const n = points2D.length;
  let sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0, sumXXX = 0, sumYYY = 0, sumXYY = 0, sumXXY = 0;

  for (const [x, y] of points2D) {
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumYY += y * y;
    sumXY += x * y;
    sumXXX += x * x * x;
    sumYYY += y * y * y;
    sumXYY += x * y * y;
    sumXXY += x * x * y;
  }

  // Solve the normal equations for the algebraic circle fit:
  //   [ sumXX sumXY ] [cx]   [ (sumXXX + sumXYY) / 2 ]
  //   [ sumXY sumYY ] [cy] = [ (sumYYY + sumXXY) / 2 ]
  // (after centring on the mean to keep the system well-conditioned)
  const meanX = sumX / n;
  const meanY = sumY / n;

  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const [x, y] of points2D) {
    const u = x - meanX;
    const v = y - meanY;
    suu += u * u;
    svv += v * v;
    suv += u * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }

  const a1 = suu;
  const b1 = suv;
  const c1 = (suuu + suvv) / 2;
  const a2 = suv;
  const b2 = svv;
  const c2 = (svvv + svuu) / 2;

  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-12) {
    // Degenerate (collinear points) - no meaningful circle.
    return { cx: meanX, cy: meanY, radius: 0 };
  }

  const uc = (c1 * b2 - c2 * b1) / det;
  const vc = (a1 * c2 - a2 * c1) / det;

  const cx = uc + meanX;
  const cy = vc + meanY;
  const radius = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);

  return { cx, cy, radius };
}

/**
 * Fit a circle to a (roughly planar, roughly circular) loop of 3D points.
 *
 * @param {number[][]} points - loop points, need not be closed (no repeated
 *   first/last point required)
 * @returns {{
 *   center: number[],
 *   radius: number,
 *   normal: number[],
 *   residualRatio: number,   // rms geometric residual / radius
 * } | null}  null if the loop is degenerate (too few points, zero radius)
 */
function fitCircleToLoop(points) {
  if (points.length < 5) return null;

  const normal = newellNormal(points);
  const centre3D = centroidOf(points);
  const { u, v } = planeBasis(normal);

  const points2D = points.map((p) => {
    const rel = sub(p, centre3D);
    return [dot(rel, u), dot(rel, v)];
  });

  const { cx, cy, radius } = fitCircle2D(points2D);
  if (radius <= 1e-9) return null;

  let sumSq = 0;
  for (const [x, y] of points2D) {
    const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) - radius;
    sumSq += d * d;
  }
  const rms = Math.sqrt(sumSq / points2D.length);
  const residualRatio = rms / radius;

  const centreWorld = add(centre3D, add(scale(u, cx), scale(v, cy)));

  return { center: centreWorld, radius, normal, residualRatio };
}

export { fitCircleToLoop, newellNormal };
