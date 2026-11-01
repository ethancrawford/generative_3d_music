import { loadGltfGeometries as loadGeometries } from '../src/loadGltfFile.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { traceBoundaryLoops } from '../src/geometry/boundaryLoops.js';
import { fitCircleToLoop, newellNormal } from '../src/geometry/circleFit.js';

const path = process.argv[2];
const meshes = await loadGeometries(path);

for (const mesh of meshes) {
  const adjacency = buildFaceAdjacency(mesh);
  const { loops } = traceBoundaryLoops(adjacency.getBoundaryEdges(), adjacency.canonicalPosition);
  console.log(`\n=== mesh "${mesh.name}": ${loops.length} loop(s) ===`);

  loops.forEach((loop, i) => {
    const fit = fitCircleToLoop(loop.points);
    const centroid = loop.points.reduce((acc, p) => [acc[0]+p[0], acc[1]+p[1], acc[2]+p[2]], [0,0,0]).map(x => x / loop.points.length);
    const radiiFromCentroid = loop.points.map(p => Math.hypot(p[0]-centroid[0], p[1]-centroid[1], p[2]-centroid[2]));
    const minR = Math.min(...radiiFromCentroid), maxR = Math.max(...radiiFromCentroid);
    console.log(`\nloop[${i}]: ${loop.points.length} pts, fit radius=${fit?.radius.toFixed(4)}, residualRatio=${fit?.residualRatio.toFixed(4)}`);
    console.log(`  centroid: [${centroid.map(n=>n.toFixed(3))}]`);
    console.log(`  radius-from-centroid min/max: ${minR.toFixed(4)} / ${maxR.toFixed(4)} (spread ${((maxR-minR)/minR*100).toFixed(1)}%)`);
    console.log(`  points:`, loop.points.map(p => `[${p.map(n=>n.toFixed(3)).join(',')}]`).join(' '));
  });
}
