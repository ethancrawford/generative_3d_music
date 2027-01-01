import * as THREE from 'three';

/**
 * Base class for placement algorithms
 */
export class PlacementAlgorithm {
  /**
   * Generate positions for objects
   * @param {Object} params
   * @param {number} params.quantity - How many positions to generate
   * @param {Object} [params.region] - Placement region
   * @param {THREE.Vector3} [params.region.center] - Center point
   * @param {number} [params.region.radius] - Radius from center
   * @param {number} [params.seed] - Decides any random choices
   * @returns {THREE.Vector3[]} Array of positions
   */
  generate(params) {
    throw new Error('PlacementAlgorithm.generate() must be implemented by subclass');
  }
}
