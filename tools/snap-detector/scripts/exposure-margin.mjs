import { loadGltfGeometries as loadGeometries } from '../src/loadGltfFile.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { clusterFlatFaces } from '../src/geometry/flatFaceClustering.js';
import { computeAreaPercentiles, scoreFlatFace } from '../src/geometry/confidenceScoring.js';
import { intersectRayTriangle, coneSampleDirections } from '../src/geometry/exposure.js';
import { getVertex } from '../src/geometry/geometryUtils.js';

// For each flat-face candidate (post minArea, as the CLI would produce), report
// the TRUE nearest-hit distance along its exact normal (uncapped by maxDistance)
// so we can see how close "exposed" candidates actually are to being blocked.
const path = process.argv[2];
const meshes = await loadGeometries(path);

for (const mesh of meshes) {
  const adjacency = buildFaceAdjacency(mesh);
  const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), { angleToleranceDeg: 8, planeDistanceTolerance: 0.01, minArea: 0.02 });
  const percentiles = computeAreaPercentiles(clusters.map(c => c.area));

  const results = clusters.map((cluster, i) => {
    const confidence = scoreFlatFace({ angleSpreadDeg: cluster.angleSpreadDeg, angleToleranceDeg: 8, sizePercentile: percentiles[i] });
    const origin = cluster.centroid.map((p, k) => p + cluster.normal[k] * 1e-4);
    const exclude = new Set(cluster.faceIndices);
    let nearestT = Infinity;
    for (const face of adjacency.faces) {
      if (exclude.has(face.index)) continue;
      const v0 = getVertex(mesh.positions, face.a), v1 = getVertex(mesh.positions, face.b), v2 = getVertex(mesh.positions, face.c);
      const t = intersectRayTriangle(origin, cluster.normal, v0, v1, v2);
      if (t !== null && t < nearestT) nearestT = t;
    }
    return { id: i, confidence, position: cluster.centroid, normal: cluster.normal, nearestT };
  });

  const highConfidence = results.filter(r => r.confidence >= 0.9).sort((a, b) => a.nearestT - b.nearestT);
  console.log(`\n=== mesh "${mesh.name}": high-confidence (>=0.9) candidates, sorted by nearest-hit distance ===`);
  for (const r of highConfidence.slice(0, 20)) {
    const flag = r.nearestT < 0.5 ? 'BLOCKED <0.5' : r.nearestT < 2 ? `hit at ${r.nearestT.toFixed(3)} (beyond default 0.5 cutoff)` : r.nearestT === Infinity ? 'no hit ever' : `hit at ${r.nearestT.toFixed(2)}`;
    console.log(`  flat_${String(r.id).padStart(3,'0')}: conf=${r.confidence.toFixed(2)} pos=[${r.position.map(n=>n.toFixed(2))}] normal=[${r.normal.map(n=>n.toFixed(2))}] -> ${flag}`);
  }
}
