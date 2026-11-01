import { traceBoundaryLoops } from './boundaryLoops.js';
import { fitCircleToLoop } from './circleFit.js';
import { angleBetweenDeg, dot, sub, scale, length } from './geometryUtils.js';

/**
 * Find circular rims: closed loops of *sharp* (creased) edges that fit a
 * circle - the ring where a bore meets a flat face, the top of a stud, and so
 * on.
 *
 * Why this exists alongside traceBoundaryLoops: that finds gaps in the
 * surface (edges with a single face). A through-hole in a watertight solid
 * has no gap - it's a tunnel, and its rim is an ordinary edge with a face on
 * each side, distinguished only by the sharp angle between them. So circular
 * openings in *closed* meshes (most real parts) are invisible to boundary
 * tracing and need this instead. The two never overlap: a boundary edge has
 * one face and can't be a sharp edge, which needs two.
 *
 * Known limitation: a rim only traces cleanly when each of its vertices has
 * exactly two sharp edges. Very low-poly circles (roughly 10 segments or
 * fewer) have wall facets that are themselves sharper than the threshold, so
 * rim vertices pick up a third sharp edge and the loop is skipped.
 *
 * @param {{
 *   faces: Array,
 *   edgeToFaces: Map<string, number[]>,
 *   canonicalPosition: Map<number, number[]>,
 * }} adjacency - from buildFaceAdjacency()
 * @param {{
 *   sharpAngleDeg?: number,
 *   maxResidualRatio?: number,
 *   minLoopPoints?: number,
 *   minRadius?: number,
 * }} [options]
 * @returns {Array<{
 *   vertexIds: number[],
 *   center: number[],
 *   radius: number,
 *   axis: number[],          // unit vector, pointing out of the material
 *   residualRatio: number,
 *   feature: 'hole' | 'boss',
 * }>}
 */
function findRimLoops(adjacency, options = {}) {
  const {
    sharpAngleDeg = 35,
    maxResidualRatio = 0.05,
    minLoopPoints = 8,
    minRadius = 0,
  } = options;

  const { faces, edgeToFaces, canonicalPosition } = adjacency;

  const sharpEdges = [];
  for (const [key, owners] of edgeToFaces) {
    if (owners.length !== 2) continue;
    const [faceA, faceB] = owners.map((i) => faces[i]);
    if (angleBetweenDeg(faceA.normal, faceB.normal) > sharpAngleDeg) {
      const [v1, v2] = key.split('_').map(Number);
      sharpEdges.push({ v1, v2 });
    }
  }

  const { loops } = traceBoundaryLoops(sharpEdges, canonicalPosition);

  const rims = [];
  for (const loop of loops) {
    if (loop.points.length < minLoopPoints) continue;

    const fit = fitCircleToLoop(loop.points);
    if (!fit || fit.residualRatio > maxResidualRatio || fit.radius < minRadius) continue;

    const adjacentFaces = facesAlongLoop(loop.vertexIds, edgeToFaces, faces);
    rims.push({
      vertexIds: loop.vertexIds,
      center: fit.center,
      radius: fit.radius,
      axis: orientAxisOutward(fit.normal, adjacentFaces),
      residualRatio: fit.residualRatio,
      feature: classifyFeature(fit.center, fit.normal, adjacentFaces),
    });
  }

  return rims;
}

function facesAlongLoop(vertexIds, edgeToFaces, faces) {
  const seen = new Set();
  const result = [];
  const n = vertexIds.length;
  for (let i = 0; i < n; i++) {
    const a = vertexIds[i];
    const b = vertexIds[(i + 1) % n];
    const owners = edgeToFaces.get(a < b ? `${a}_${b}` : `${b}_${a}`) ?? [];
    for (const faceIndex of owners) {
      if (seen.has(faceIndex)) continue;
      seen.add(faceIndex);
      result.push(faces[faceIndex]);
    }
  }
  return result;
}

/**
 * The fitted circle normal's sign is arbitrary (it follows the loop's winding
 * order). Orient it out of the material, i.e. the way the opening faces, by
 * agreeing with whichever adjacent faces lie across the rim's plane - the
 * flat face a bore is cut into, or a chamfer, whose normals point outward.
 * Falls back to the fitted sign if no adjacent face qualifies.
 */
function orientAxisOutward(axis, adjacentFaces) {
  let vote = 0;
  for (const face of adjacentFaces) {
    const alongAxis = dot(face.normal, axis);
    if (Math.abs(alongAxis) > 0.5) vote += alongAxis;
  }
  return vote < 0 ? scale(axis, -1) : axis;
}

/**
 * A hole's wall faces have normals pointing toward the circle's axis (the
 * material is outside); a boss's point away from it. Faces lying flat in the
 * rim's plane have no radial component and don't vote, so this works for
 * plain rims and for chamfered ones alike.
 */
function classifyFeature(center, axis, adjacentFaces) {
  let radialSum = 0;
  for (const face of adjacentFaces) {
    const offset = sub(face.centroid, center);
    const radial = sub(offset, scale(axis, dot(offset, axis)));
    const radialLength = length(radial);
    if (radialLength < 1e-9) continue;

    const radialComponent = dot(face.normal, scale(radial, 1 / radialLength));
    if (Math.abs(radialComponent) < 0.1) continue;
    radialSum += radialComponent;
  }
  return radialSum <= 0 ? 'hole' : 'boss';
}

export { findRimLoops };
