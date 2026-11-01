/**
 * Diagnostic tool: shows the raw numbers behind detection for one model,
 * before minArea filtering and before confidence scoring - the flat-face
 * cluster area distribution, and every boundary loop's point count, fitted
 * radius, and residual ratio.
 *
 * Use this before adjusting config/default.json for a new pack: it answers
 * "where's the actual gap between noise and real surfaces on this part?"
 * with real numbers rather than guessing from the viewer alone.
 *
 * Usage: node scripts/diagnose.mjs path/to/part.glb
 */
import { loadGltfGeometries as loadGeometries } from '../src/loadGltfFile.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { clusterFlatFaces } from '../src/geometry/flatFaceClustering.js';
import { traceBoundaryLoops } from '../src/geometry/boundaryLoops.js';
import { fitCircleToLoop } from '../src/geometry/circleFit.js';

const path = process.argv[2];
const meshes = await loadGeometries(path);

for (const mesh of meshes) {
  console.log(`\n=== mesh "${mesh.name}" ===`);
  const adjacency = buildFaceAdjacency(mesh);

  // Flat face cluster area distribution, pre-minArea-filter
  const allClusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), {
    angleToleranceDeg: 8, planeDistanceTolerance: 0.01, minArea: 0, // no filtering, see everything
  });
  console.log(`flat clusters (unfiltered by minArea): ${allClusters.length}`);
  const areas = allClusters.map(c => c.area).sort((a,b)=>a-b);
  console.log('  area deciles:', [0,0.1,0.25,0.5,0.75,0.9,1].map(p => areas[Math.min(areas.length-1,Math.floor(p*(areas.length-1)))].toFixed(4)));

  // Boundary loops + circle fit diagnostics
  const { loops, skippedVertexIds } = traceBoundaryLoops(adjacency.getBoundaryEdges(), adjacency.canonicalPosition);
  console.log(`boundary loops found: ${loops.length}, skipped boundary vertices: ${skippedVertexIds.length}`);
  loops.forEach((loop, i) => {
    const fit = fitCircleToLoop(loop.points);
    if (!fit) {
      console.log(`  loop[${i}]: ${loop.points.length} pts -> fit REJECTED (degenerate)`);
    } else {
      console.log(`  loop[${i}]: ${loop.points.length} pts, radius=${fit.radius.toFixed(4)}, residualRatio=${fit.residualRatio.toFixed(4)}`);
    }
  });
}
