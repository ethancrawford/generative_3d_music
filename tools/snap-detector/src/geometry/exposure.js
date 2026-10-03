import { sub, cross, dot, normalize, getVertex } from './geometryUtils.js';

/**
 * Standard Möller-Trumbore ray-triangle intersection.
 *
 * @returns {number|null} hit distance t (strictly ahead of the ray origin),
 *   or null if there's no hit
 */
function intersectRayTriangle(origin, direction, v0, v1, v2) {
  const EPSILON = 1e-9;
  const edge1 = sub(v1, v0);
  const edge2 = sub(v2, v0);
  const h = cross(direction, edge2);
  const a = dot(edge1, h);
  if (Math.abs(a) < EPSILON) return null; // ray (near-)parallel to the triangle's plane

  const f = 1 / a;
  const s = sub(origin, v0);
  const u = f * dot(s, h);
  if (u < 0 || u > 1) return null;

  const q = cross(s, edge1);
  const v = f * dot(direction, q);
  if (v < 0 || u + v > 1) return null;

  const t = f * dot(edge2, q);
  return t > EPSILON ? t : null;
}

/**
 * Deterministic sample directions within a cone around `normal`: index 0 is
 * always the exact normal; the rest are spread evenly around a fixed polar
 * angle using the golden angle, rather than drawn from Math.random(). This
 * tool deliberately avoids non-determinism elsewhere (see CompositionPlacement
 * in the main app for the same reasoning) - re-running detection on an
 * unchanged model should always produce the same exposure scores.
 *
 * @param {number[]} normal - unit vector
 * @param {number} coneAngleDeg - half-angle of the cone for samples 1..N-1
 * @param {number} sampleCount
 * @returns {number[][]} unit direction vectors, length === sampleCount
 */
function coneSampleDirections(normal, coneAngleDeg, sampleCount) {
  const n = normalize(normal);
  if (sampleCount <= 1) return [n];

  const helper = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize(cross(helper, n));
  const v = normalize(cross(n, u));

  const polar = (coneAngleDeg * Math.PI) / 180;
  const sinPolar = Math.sin(polar);
  const cosPolar = Math.cos(polar);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  const directions = [n];
  for (let i = 1; i < sampleCount; i++) {
    const azimuth = i * goldenAngle;
    const x = sinPolar * Math.cos(azimuth);
    const y = sinPolar * Math.sin(azimuth);
    directions.push(normalize([
      x * u[0] + y * v[0] + cosPolar * n[0],
      x * u[1] + y * v[1] + cosPolar * n[1],
      x * u[2] + y * v[2] + cosPolar * n[2],
    ]));
  }
  return directions;
}

/**
 * Fraction of sampled rays, cast from a candidate's position along its
 * normal (plus a few jittered neighbours within a narrow cone), that escape
 * the mesh without hitting it again within `maxDistance`.
 *
 * 1 = fully exposed/reachable from outside in every sampled direction.
 * 0 = immediately blocked in every sampled direction - a strong sign the
 * candidate faces directly into solid material, or into a very tight gap.
 *
 * This is a *score*, not a filter deployed anywhere in detect.js: a
 * genuinely low value doesn't necessarily mean "unusable" (kitbash parts
 * are often designed to interpenetrate on assembly), only "nothing is
 * immediately in front of this, from this part alone" - the main app's
 * eventual assembly resolver, or a human in the viewer, decides what to do
 * with that information.
 *
 * @param {{ position: number[], normal: number[] }} candidate
 * @param {Array} faces - from computeFaceData/buildFaceAdjacency, for the
 *   *whole* mesh, not just this candidate's own cluster
 * @param {{ positions: number[] }} geometry
 * @param {{
 *   sampleCount?: number,
 *   coneAngleDeg?: number,
 *   maxDistance?: number,
 *   rayOriginEpsilon?: number,
 *   excludeFaceIndices?: Set<number>,
 * }} [options]
 * @returns {number} 0-1
 */
function computeExposure(candidate, faces, geometry, options = {}) {
  const {
    sampleCount = 7,
    coneAngleDeg = 12,
    maxDistance = 0.5,
    rayOriginEpsilon = 1e-4,
    excludeFaceIndices = new Set(),
  } = options;

  // Nudge the ray origin off the surface along the normal so it doesn't
  // immediately graze its own source triangle; excludeFaceIndices (the
  // candidate's own source faces, when known) is the more robust guard and
  // should be passed whenever the caller has them.
  const origin = [
    candidate.position[0] + candidate.normal[0] * rayOriginEpsilon,
    candidate.position[1] + candidate.normal[1] * rayOriginEpsilon,
    candidate.position[2] + candidate.normal[2] * rayOriginEpsilon,
  ];

  const directions = coneSampleDirections(candidate.normal, coneAngleDeg, sampleCount);

  let exposedCount = 0;
  for (const direction of directions) {
    let nearestT = Infinity;
    for (const face of faces) {
      if (excludeFaceIndices.has(face.index)) continue;
      const v0 = getVertex(geometry.positions, face.a);
      const v1 = getVertex(geometry.positions, face.b);
      const v2 = getVertex(geometry.positions, face.c);
      const t = intersectRayTriangle(origin, direction, v0, v1, v2);
      if (t !== null && t < nearestT) nearestT = t;
    }
    if (nearestT > maxDistance) exposedCount++;
  }

  return exposedCount / directions.length;
}

export { intersectRayTriangle, coneSampleDirections, computeExposure };
