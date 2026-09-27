import { computeFaceData, buildWeldedTopology } from './geometryUtils.js';

/**
 * Build the face-adjacency graph for a geometry descriptor.
 *
 * Vertices are welded by position first (see geometryUtils.weldVertices) so
 * that split-normal hard edges are still recognised as shared edges between
 * faces, and only genuine mesh boundaries (edges owned by exactly one face)
 * are treated as boundaries.
 *
 * @param {{positions:number[], indices:number[]}} geometry
 * @param {{ weldEpsilon?: number }} [options]
 * @returns {{
 *   faces: Array,
 *   edgeToFaces: Map<string, number[]>,
 *   canonicalOf: number[],
 *   canonicalPosition: Map<number, number[]>,
 *   getBoundaryEdges: () => Array<{ v1:number, v2:number }>,
 *   getInteriorEdges: () => Array<{ v1:number, v2:number, faceA:number, faceB:number }>,
 * }}
 */
function buildFaceAdjacency(geometry, options = {}) {
  const { weldEpsilon = 1e-5 } = options;
  const faces = computeFaceData(geometry);
  const { canonicalOf, canonicalPosition, edgeToFaces } = buildWeldedTopology(
    geometry,
    faces,
    weldEpsilon
  );

  function getBoundaryEdges() {
    const result = [];
    for (const [key, owners] of edgeToFaces) {
      if (owners.length === 1) {
        const [v1, v2] = key.split('_').map(Number);
        result.push({ v1, v2, face: owners[0] });
      }
    }
    return result;
  }

  function getInteriorEdges() {
    const result = [];
    for (const [key, owners] of edgeToFaces) {
      if (owners.length === 2) {
        const [v1, v2] = key.split('_').map(Number);
        result.push({ v1, v2, faceA: owners[0], faceB: owners[1] });
      }
      // owners.length > 2 shouldn't happen on a manifold mesh; such meshes
      // are unusual enough (non-manifold kitbash geometry) that callers
      // should treat them neither as clean interior nor clean boundary.
    }
    return result;
  }

  return { faces, edgeToFaces, canonicalOf, canonicalPosition, getBoundaryEdges, getInteriorEdges };
}

export { buildFaceAdjacency };
