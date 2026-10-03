/**
 * Prints mesh count, triangle count, and bounding-box size for one or more
 * models - useful before tuning thresholds, to sanity-check a pack's actual
 * scale (this is what ruled out a units/scale mismatch as the explanation
 * for real-data noise during the first dogfooding pass - see the top-level
 * README's "Findings from real kitbash data").
 *
 * Usage: node scripts/inspect-model.mjs path/to/part.glb [more files...]
 */
import '../src/nodeShims.js';
import fs from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box3, Vector3 } from 'three';

async function inspect(path) {
  const loader = new GLTFLoader();
  const buffer = fs.readFileSync(path);
  const isBinary = path.endsWith('.glb');
  const data = isBinary
    ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    : buffer.toString('utf8');

  const scene = await new Promise((resolve, reject) => {
    loader.parse(data, '', (gltf) => resolve(gltf.scene), reject);
  });

  scene.updateWorldMatrix(true, true);
  let meshCount = 0, triCount = 0;
  const box = new Box3();
  const perMesh = [];
  scene.traverse((node) => {
    if (node.isMesh) {
      meshCount++;
      const geo = node.geometry;
      const idx = geo.index;
      const tris = idx ? idx.count / 3 : geo.attributes.position.count / 3;
      triCount += tris;
      geo.computeBoundingBox();
      const b = geo.boundingBox.clone().applyMatrix4(node.matrixWorld);
      box.union(b);
      const size = new Vector3();
      b.getSize(size);
      perMesh.push({ name: node.name, tris, size: size.toArray().map(n => +n.toFixed(4)) });
    }
  });
  const size = new Vector3();
  box.getSize(size);
  console.log(`\n${path}`);
  console.log(`  meshes: ${meshCount}, triangles: ${Math.round(triCount)}`);
  console.log(`  overall bbox size: ${size.toArray().map(n => n.toFixed(4))}`);
  perMesh.forEach(m => console.log(`  - mesh "${m.name}": ${m.tris} tris, bbox ${m.size}`));
}

for (const path of process.argv.slice(2)) {
  await inspect(path);
}
