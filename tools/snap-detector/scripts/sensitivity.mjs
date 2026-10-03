/**
 * Shows how many flat-face candidates would survive at several candidate
 * minArea values, computed from each model's actual (unfiltered) cluster
 * areas - so a new default can be chosen from real numbers rather than
 * trial-and-error re-running the full CLI repeatedly.
 *
 * Usage: node scripts/sensitivity.mjs path/to/part.glb [path/to/another.gltf ...]
 */
import '../src/nodeShims.js';
import fs from 'node:fs';
import path from 'node:path';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractMeshGeometries } from '../src/gltfGeometry.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { clusterFlatFaces } from '../src/geometry/flatFaceClustering.js';

const MIN_AREA_CANDIDATES = [0.02, 0.05, 0.1, 0.2, 0.3, 0.5];

async function loadGeometries(filePath) {
  const loader = new GLTFLoader();
  const buffer = fs.readFileSync(filePath);
  const isBinary = path.extname(filePath).toLowerCase() === '.glb';
  const data = isBinary
    ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    : buffer.toString('utf8');

  const scene = await new Promise((resolve, reject) => {
    loader.parse(data, '', (gltf) => resolve(gltf.scene), reject);
  });
  return extractMeshGeometries(scene);
}

const filePaths = process.argv.slice(2);
if (filePaths.length === 0) {
  console.error('Usage: node scripts/sensitivity.mjs path/to/part.glb [more files...]');
  process.exit(1);
}

for (const filePath of filePaths) {
  console.log(`\n=== ${filePath} ===`);
  const meshes = await loadGeometries(filePath);

  for (const mesh of meshes) {
    const adjacency = buildFaceAdjacency(mesh);
    const allClusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), {
      angleToleranceDeg: 8,
      planeDistanceTolerance: 0.01,
      minArea: 0,
    });
    console.log(`  mesh "${mesh.name}" - ${allClusters.length} raw clusters`);
    for (const minArea of MIN_AREA_CANDIDATES) {
      const kept = allClusters.filter((c) => c.area >= minArea).length;
      console.log(`    minArea=${minArea}: ${kept} candidates survive`);
    }
  }
}
