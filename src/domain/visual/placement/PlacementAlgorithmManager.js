import { GridPlacement } from './GridPlacement.js';
import { ScatterPlacement } from './ScatterPlacement.js';
import { RadialPlacement } from './RadialPlacement.js';

/**
 * Manages placement algorithms
 */
export class PlacementAlgorithmManager {
  constructor() {
    this.algorithms = new Map([
      ['grid', new GridPlacement()],
      ['scatter', new ScatterPlacement()],
      ['radial', new RadialPlacement()]
    ]);
  }

  /**
   * Register a custom placement algorithm
   * @param {string} name
   * @param {PlacementAlgorithm} algorithm
   */
  register(name, algorithm) {
    this.algorithms.set(name, algorithm);
    console.log(`[PlacementAlgorithmManager] Registered algorithm: ${name}`);
  }

  /**
   * Execute a placement algorithm
   * @param {string} name - Algorithm name
   * @param {Object} params - Algorithm parameters
   * @returns {THREE.Vector3[]} Array of positions
   */
  execute(name, params) {
    const algorithm = this.algorithms.get(name);

    if (!algorithm) {
      console.warn(`[PlacementAlgorithmManager] Unknown algorithm: ${name}, using 'scatter'`);
      return this.algorithms.get('scatter').generate(params);
    }

    return algorithm.generate(params);
  }

  /**
   * Get list of available algorithms
   * @returns {string[]}
   */
  getAvailableAlgorithms() {
    return Array.from(this.algorithms.keys());
  }
}
