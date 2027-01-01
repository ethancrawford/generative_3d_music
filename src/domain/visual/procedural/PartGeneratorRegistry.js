import { CoilPipeGenerator } from "./CoilPipeGenerator.js"
import { RoundedBoxGenerator } from "./RoundedBoxGenerator.js"

/**
 * Registry of procedural part generators, by the name ObjectLibrary entries
 * refer to them by in `generator`. Analogous to PlacementRegistry.
 */
export class PartGeneratorRegistry {
  constructor () {
    this.generators = new Map([
      ["coil_pipe", new CoilPipeGenerator()],
      ["rounded_box", new RoundedBoxGenerator()]
    ])
  }

  /**
   * Register a generator, replacing any already using that name.
   * @param {string} name
   * @param {PartGenerator} generator
   */
  register (name, generator) {
    this.generators.set(name, generator)
  }

  /** @returns {PartGenerator|null} */
  get (name) {
    return this.generators.get(name) ?? null
  }

  /** @returns {string[]} */
  getAvailableGenerators () {
    return Array.from(this.generators.keys())
  }

  /**
   * Check the parts of an ObjectLibrary entry that depend on its generator.
   * @param {Object} objectMetadata - entry with `type: "procedural"`
   * @returns {string[]} Errors
   */
  validate ({ generator: name, params = {}, snapPoints = [] }) {
    const generator = this.get(name)
    if (!generator) {
      return [`Unknown generator "${name}" (available: ${this.getAvailableGenerators().join(", ")})`]
    }
    const unknownPoints = snapPoints
      .map(({ point, role }) => point ?? role)
      .filter(point => !generator.points.includes(point))
      .map(point => `unknown snap point "${point}" (has: ${generator.points.join(", ")})`)
    return [...Object.values(generator.findProblems(params)), ...unknownPoints]
  }
}
