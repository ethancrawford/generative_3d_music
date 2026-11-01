import './nodeShims.js'; // keep ahead of the three.js loader import below
import fs from 'node:fs';
import path from 'node:path';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractMeshGeometries } from './gltfGeometry.js';

/**
 * Load a .glb/.gltf from disk (Node only) into geometry descriptors, one per
 * part, with multi-material primitives merged - see extractMeshGeometries.
 * Shared by the CLI and the diagnostic scripts so they all see exactly the
 * same geometry; a script that analysed the unmerged primitives would
 * quietly disagree with what the CLI reports.
 *
 * @param {string} filePath
 * @returns {Promise<Array<{ name: string, positions: number[], indices: number[] }>>}
 */
async function loadGltfGeometries(filePath) {
  const buffer = fs.readFileSync(filePath);
  const isBinary = path.extname(filePath).toLowerCase() === '.glb';
  const data = isBinary
    ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    : buffer.toString('utf8');

  const gltf = await new Promise((resolve, reject) => {
    new GLTFLoader().parse(data, path.dirname(filePath) + path.sep, resolve, reject);
  });

  return extractMeshGeometries(gltf.scene, { associations: gltf.parser.associations });
}

export { loadGltfGeometries };
