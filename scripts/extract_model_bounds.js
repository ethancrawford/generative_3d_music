/**
 * Offline tool: scans object-library.json for model entries, reads each
 * referenced model's embedded POSITION accessor bounds directly from
 * the file, and writes a computed `boundingSize` back into the entry.
 *
 * Usage: node scripts/extract_model_bounds.js
 *
 * NOTE: computes the union of every POSITION accessor's min/max across
 * the whole file in local mesh space, ignoring individual node
 * transforms. Correct for the common case of one mesh/node per file;
 * can over/underestimate for models built from multiple offset
 * sub-meshes. Fine for placeholder-sizing; revisit if a placeholder
 * looks noticeably mis-scaled.
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LIBRARY_PATH = join(__dirname, '../src/domain/visual/object-library.json');

function readGltfJson(modelPath) {
  const buffer = readFileSync(modelPath);
  const magic = buffer.readUInt32LE(0);

  if (magic === 0x46546c67) { // 'glTF' binary container
    const chunkLength = buffer.readUInt32LE(12);
    const chunkType = buffer.readUInt32LE(16);
    if (chunkType !== 0x4e4f534a) throw new Error('expected JSON chunk first'); // 'JSON'
    return JSON.parse(buffer.toString('utf8', 20, 20 + chunkLength));
  }

  // Otherwise assume a plain-text .gltf JSON file
  return JSON.parse(buffer.toString('utf8'));
}

function computeBoundingSize(gltfJson) {
  const positionAccessorIndices = new Set();

  (gltfJson.meshes || []).forEach(mesh => {
    (mesh.primitives || []).forEach(prim => {
      if (prim.attributes?.POSITION !== undefined) {
        positionAccessorIndices.add(prim.attributes.POSITION);
      }
    });
  });

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  positionAccessorIndices.forEach(index => {
    const accessor = gltfJson.accessors[index];
    // glTF spec requires min/max on POSITION accessors, but guard anyway
    // rather than crash the whole batch on one malformed file.
    if (!accessor?.min || !accessor?.max) return;

    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], accessor.min[axis]);
      max[axis] = Math.max(max[axis], accessor.max[axis]);
    }
  });

  return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}

function main() {
  const library = JSON.parse(readFileSync(LIBRARY_PATH, 'utf8'));
  let updated = 0;

  library.forEach(entry => {
    if (entry.type !== 'model' || !entry.model?.path) return;

    // model.path is a public URL path (e.g. /assets/models/x.glb) -
    // resolve it against the app's public directory on disk.
    const diskPath = join(__dirname, '../public', entry.model.path);

    try {
      entry.boundingSize = computeBoundingSize(readGltfJson(diskPath));
      updated++;
      console.log(`[extract_model_bounds] ${entry.id}: ${entry.boundingSize.map(n => n.toFixed(2))}`);
    } catch (err) {
      console.warn(`[extract_model_bounds] Skipping ${entry.id}: ${err.message}`);
    }
  });

  writeFileSync(LIBRARY_PATH, JSON.stringify(library, null, 2) + '\n');
  console.log(`[extract_model_bounds] Updated ${updated} entr${updated === 1 ? 'y' : 'ies'}`);
}

main();
