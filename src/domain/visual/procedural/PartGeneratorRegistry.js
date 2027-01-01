import { CoilPipeGenerator } from "./CoilPipeGenerator.js"
import { ConeGenerator } from "./ConeGenerator.js"
import { CubeGenerator } from "./CubeGenerator.js"
import { CylinderGenerator } from "./CylinderGenerator.js"
import { RoundedBoxGenerator } from "./RoundedBoxGenerator.js"
import { SphereGenerator } from "./SphereGenerator.js"
import { TorusGenerator } from "./TorusGenerator.js"

/**
 * Registry of procedural part generators, by the name ObjectLibrary entries
 * refer to them by in `generator`. Analogous to PlacementRegistry.
 */
export class PartGeneratorRegistry {
  constructor () {
    this.generators = new Map([
      // The primitives, under the same names as in PRIMITIVE_TYPE_MAP
      ["cube", new CubeGenerator()],
      ["sphere", new SphereGenerator()],
      ["cylinder", new CylinderGenerator()],
      ["cone", new ConeGenerator()],
      ["torus", new TorusGenerator()],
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
