// Imported from its specific submodule, not the `Addons.js` barrel: that
// barrel re-exports every addon, and at least one of them contains a literal
// `import('https://...')` for a lazily-loaded decoder. Bundlers (Vite, used
// by the main app) tolerate that; plain Node's ESM loader rejects it
// outright, so this CLI must import only the specific pieces it needs.
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Walk a loaded GLTF scene and return one geometry descriptor per mesh
 * found, in world space (so a mesh nested under transformed parent nodes
 * still lines up correctly for adjacency/clustering purposes).
 *
 * @param {import('three').Object3D} sceneRoot
 * @returns {Array<{ name: string, positions: number[], indices: number[] }>}
 */
function extractMeshGeometries(sceneRoot) {
  sceneRoot.updateWorldMatrix(true, true);
  const results = [];

  sceneRoot.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;

    // Work on a clone so we don't mutate the loaded scene, and so multiple
    // meshes sharing a geometry instance don't fight over the same buffers.
    let geometry = node.geometry.clone();
    geometry.applyMatrix4(node.matrixWorld);

    // Kitbash exports are frequently non-indexed or have loose vertex
    // welding; re-indexing on load keeps the topology our algorithms expect
    // as clean as the source mesh actually is (it can't invent missing
    // welds, but it does remove `three`-side duplication that isn't there
    // in the source data).
    if (!geometry.index) {
      geometry = BufferGeometryUtils.mergeVertices(geometry);
    }

    const positionAttr = geometry.getAttribute('position');
    results.push({
      name: node.name || `mesh_${results.length}`,
      positions: Array.from(positionAttr.array),
      indices: geometry.index
        ? Array.from(geometry.index.array)
        : Array.from({ length: positionAttr.count }, (_, i) => i),
    });
  });

  return results;
}

export { extractMeshGeometries };
