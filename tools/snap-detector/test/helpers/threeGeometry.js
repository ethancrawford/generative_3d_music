/**
 * Three.js is only ever imported from test code (to generate synthetic
 * BoxGeometry / CylinderGeometry fixtures) and from the CLI's GLTF loading
 * path - never from src/geometry/*, which stays framework-free.
 */
function toGeometryDescriptor(bufferGeometry) {
  const positionAttr = bufferGeometry.getAttribute('position');
  const positions = Array.from(positionAttr.array);

  let indices;
  if (bufferGeometry.index) {
    indices = Array.from(bufferGeometry.index.array);
  } else {
    // Non-indexed geometry: indices are just 0..vertexCount-1
    indices = Array.from({ length: positionAttr.count }, (_, i) => i);
  }

  return { positions, indices };
}

export { toGeometryDescriptor };
