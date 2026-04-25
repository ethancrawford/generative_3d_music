import { GridPlacement } from './GridPlacement.js';
import { ScatterPlacement } from './ScatterPlacement.js';
import { RadialPlacement } from './RadialPlacement.js';
import { SpiralPlacement } from './SpiralPlacement.js';
import { WavePlacement } from './WavePlacement.js';
import { CompositionPlacement } from './CompositionPlacement.js';

/**
 * Registry of available placement algorithms.
 * Implements the Strategy pattern: algorithms are registered by name and
 * executed on demand by ProceduralGenerationSystem.
 */
export class PlacementRegistry {
  constructor() {
    this.algorithms = new Map([
      ['grid',        new GridPlacement()],
      ['scatter',     new ScatterPlacement()],
      ['radial',      new RadialPlacement()],
      ['spiral',      new SpiralPlacement()],
      ['wave',        new WavePlacement()],
      ['composition', new CompositionPlacement()],
    ]);
  }

  /**
   * Register a placement algorithm under a given name.
   * Replaces any existing algorithm registered under that name.
   * @param {string} name
   * @param {PlacementAlgorithm} algorithm
   */
  register(name, algorithm) {
    this.algorithms.set(name, algorithm);
    console.log(`[PlacementRegistry] Registered algorithm: ${name}`);
  }

  /**
   * Execute a named placement algorithm and return an array of positions.
   * Falls back to 'scatter' if the named algorithm is not registered.
   * @param {string} name - Algorithm name
   * @param {Object} params - Algorithm parameters
   * @returns {THREE.Vector3[]} Array of positions
   */
  execute(name, params) {
    const algorithm = this.algorithms.get(name);

    if (!algorithm) {
      console.warn(`[PlacementRegistry] Unknown algorithm: ${name}, falling back to 'scatter'`);
      return this.algorithms.get('scatter').generate(params);
    }

    return algorithm.generate(params);
  }

  /**
   * Return the names of all registered algorithms.
   * @returns {string[]}
   */
  getAvailableAlgorithms() {
    return Array.from(this.algorithms.keys());
  }
}
