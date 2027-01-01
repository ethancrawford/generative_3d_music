const MOST_FACETS = 8

/**
 * Give a round-sided shape with only a few sides flat ones, with hard edges
 * between them, so that a 4-sided cone is shaded as a pyramid rather than as
 * a badly drawn cone. Shapes with more sides are returned as they are.
 * @param {THREE.BufferGeometry} geometry
 * @param {number} sides
 * @returns {THREE.BufferGeometry}
 */
export function facetIfFewSided (geometry, sides) {
  if (sides > MOST_FACETS) return geometry

  const faceted = geometry.toNonIndexed()
  faceted.computeVertexNormals()
  faceted.type = geometry.type // what OSC messages describe the object as
  geometry.dispose()
  return faceted
}
