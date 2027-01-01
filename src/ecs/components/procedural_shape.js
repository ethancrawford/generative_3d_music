import { Component } from "../core/component.js"

/**
 * Records how a procedural part's geometry was made, which is enough to make
 * the same one again.
 */
class ProceduralShape extends Component {
  /**
   * @param {string} generator - name in PartGeneratorRegistry
   * @param {number} seed
   * @param {Object<string, number>} params - the values actually used
   */
  constructor (generator, seed, params) {
    super()
    this.generator = generator
    this.seed = seed
    this.params = params
  }
}

export { ProceduralShape }
