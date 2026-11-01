// Imported from its specific submodule, not the `Addons.js` barrel: that
// barrel re-exports every addon, and at least one of them contains a literal
// `import('https://...')` for a lazily-loaded decoder. Bundlers (Vite, used
// by the main app) tolerate that; plain Node's ESM loader rejects it
// outright, so this CLI must import only the specific pieces it needs.
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Walk a loaded GLTF scene and return one geometry descriptor per *part*, in
 * world space (so a mesh nested under transformed parent nodes still lines up
 * correctly for adjacency/clustering purposes).
 *
 * A part is one glTF mesh, not one glTF primitive. glTF stores a mesh with
 * several materials as several primitives, and three.js loads those as a
 * Group of separate Meshes. Analysed separately, the seam between primitives
 * looks like an open boundary (a fake hole), faces on either side of it are
 * never clustered together, and exposure rays can't see the other half. So
 * primitives that came from the same glTF mesh are merged back into one
 * descriptor here. Separate objects are left separate.
 *
 * @param {import('three').Object3D} sceneRoot
 * @param {{ associations?: Map<object, { meshes?: number, primitives?: number }> }} [options]
 *   `associations` is `gltf.parser.associations` from GLTFLoader, which
 *   records which glTF mesh/primitive every three.js object came from. Without
 *   it every Mesh is treated as its own part (the old behaviour).
 * @returns {Array<{ name: string, positions: number[], indices: number[] }>}
 */
function extractMeshGeometries(sceneRoot, { associations } = {}) {
  sceneRoot.updateWorldMatrix(true, true);

  const parts = []; // { name, pieces: [{ positions, indices }] }
  const partByWrapper = new Map();

  sceneRoot.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;

    const piece = worldSpacePiece(node);
    const wrapper = primitiveWrapper(node, associations);

    if (!wrapper) {
      parts.push({ name: node.name || `mesh_${parts.length}`, pieces: [piece] });
      return;
    }

    let part = partByWrapper.get(wrapper);
    if (!part) {
      part = { name: wrapper.name || node.name || `mesh_${parts.length}`, pieces: [] };
      partByWrapper.set(wrapper, part);
      parts.push(part);
    }
    part.pieces.push(piece);
  });

  return parts.map(({ name, pieces }) => ({ name, ...concatenate(pieces) }));
}

/**
 * If `node` is one primitive of a multi-primitive glTF mesh, return the Group
 * three.js wrapped them in; otherwise null. GLTFLoader tags that Group with
 * `{ meshes: i }` and each child primitive with `{ meshes: i, primitives: j }`,
 * so a matching mesh index on a parent that has no primitive index identifies
 * the wrapper exactly - no guessing from names.
 */
function primitiveWrapper(node, associations) {
  if (!associations) return null;
  const own = associations.get(node);
  const parent = node.parent;
  const parentAssociation = parent && associations.get(parent);
  if (!own || !parentAssociation) return null;

  const isWrapper = own.meshes !== undefined
    && own.meshes === parentAssociation.meshes
    && parentAssociation.primitives === undefined;
  return isWrapper ? parent : null;
}

function worldSpacePiece(node) {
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
  return {
    positions: Array.from(positionAttr.array),
    indices: geometry.index
      ? Array.from(geometry.index.array)
      : Array.from({ length: positionAttr.count }, (_, i) => i),
  };
}

function concatenate(pieces) {
  if (pieces.length === 1) return pieces[0];

  const positions = [];
  const indices = [];
  let vertexOffset = 0;
  for (const piece of pieces) {
    for (const value of piece.positions) positions.push(value);
    for (const index of piece.indices) indices.push(index + vertexOffset);
    vertexOffset += piece.positions.length / 3;
  }
  return { positions, indices };
}

export { extractMeshGeometries };
