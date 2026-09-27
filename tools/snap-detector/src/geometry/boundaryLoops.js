/**
 * Trace closed loops out of a mesh's boundary edges (edges owned by exactly
 * one triangle, per the welded topology from faceAdjacency.js).
 *
 * Assumes a "clean" manifold boundary: every boundary vertex touches exactly
 * two boundary edges. Kitbash geometry occasionally violates this (stray
 * unwelded slivers, non-manifold junk); rather than throw, any vertex that
 * doesn't fit that expectation is skipped and reported separately so the CLI
 * can flag it instead of silently producing a malformed loop.
 *
 * @param {Array<{v1:number, v2:number}>} boundaryEdges - canonical vertex ids
 * @param {Map<number, number[]>} canonicalPosition - canonical id -> [x,y,z]
 * @returns {{
 *   loops: Array<{ vertexIds: number[], points: number[][] }>,
 *   skippedVertexIds: number[],
 * }}
 */
function traceBoundaryLoops(boundaryEdges, canonicalPosition) {
  const adjacency = new Map(); // canonicalId -> [neighbourId, ...]
  for (const { v1, v2 } of boundaryEdges) {
    if (!adjacency.has(v1)) adjacency.set(v1, []);
    if (!adjacency.has(v2)) adjacency.set(v2, []);
    adjacency.get(v1).push(v2);
    adjacency.get(v2).push(v1);
  }

  const skippedVertexIds = [];
  const validVertexIds = new Set();
  for (const [id, neighbours] of adjacency) {
    if (neighbours.length === 2) {
      validVertexIds.add(id);
    } else {
      skippedVertexIds.push(id);
    }
  }

  const visited = new Set();
  const loops = [];

  for (const startId of validVertexIds) {
    if (visited.has(startId)) continue;

    const loopVertexIds = [startId];
    visited.add(startId);

    let previousId = null;
    let currentId = startId;
    let safety = validVertexIds.size + 1; // guards against unexpected cycles

    while (safety-- > 0) {
      const neighbours = adjacency.get(currentId).filter((n) => validVertexIds.has(n));
      const nextId = neighbours.find((n) => n !== previousId);

      if (nextId === undefined || nextId === startId) break;
      if (visited.has(nextId)) break; // ran into another loop's vertex - malformed topology

      loopVertexIds.push(nextId);
      visited.add(nextId);
      previousId = currentId;
      currentId = nextId;
    }

    if (loopVertexIds.length >= 3) {
      loops.push({
        vertexIds: loopVertexIds,
        points: loopVertexIds.map((id) => canonicalPosition.get(id)),
      });
    }
  }

  return { loops, skippedVertexIds };
}

export { traceBoundaryLoops };
