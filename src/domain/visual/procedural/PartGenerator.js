import { seededRandom } from "../../../utils/seeded_random.js"

/**
 * Base class for procedural part generators: the "procedural" counterpart of
 * a model file. A generator turns a set of parameters into a geometry, and
 * says where that geometry's snap points ended up.
 *
 * Library entries and blueprint slots give each parameter either a fixed
 * number or a [min, max] range. Ranges are resolved from a seed.
 */
export class PartGenerator {
  /**
   * Every parameter the generator takes. `min` and `max` are the limits of
   * what it can build; `default` is used when nobody specifies a value.
   * `integer` parameters only take whole numbers.
   * @returns {Object<string, { default: number, min: number, max: number, integer?: boolean }>}
   */
  get parameters () {
    return {}
  }

  /** @returns {string[]} names of the places on the part that can be snap points */
  get points () {
    return []
  }

  /**
   * Adjust parameters that are each fine alone but don't work together.
   * @param {Object<string, number>} params
   * @returns {Object<string, number>}
   */
  constrain (params) {
    return params
  }

  /**
   * @param {Object<string, number>} params - resolved and constrained
   * @returns {{ geometry: THREE.BufferGeometry, points: Object<string, Object> }}
   *   `points` has a SnapPoint definition, without a role, for each name in `this.points`
   */
  build (params) {
    throw new Error("PartGenerator.build() must be implemented by subclass")
  }

  /**
   * Build a part from a library entry.
   * @param {Object} objectMetadata - ObjectLibrary entry with `type: "procedural"`
   * @param {Object} options
   * @param {number} options.seed
   * @param {Object} [options.overrides] - replace the entry's own `params`, one by one
   * @returns {{ geometry: THREE.BufferGeometry, snapPoints: Object[], params: Object<string, number> }}
   */
  generate ({ params: ranges = {}, snapPoints = [] }, { seed, overrides = {} }) {
    const params = this.resolve({ ...ranges, ...overrides }, seed)
    const { geometry, points } = this.build(params)
    return {
      geometry,
      params,
      snapPoints: snapPoints.map(({ point, role }) => ({ ...points[point ?? role], role }))
    }
  }

  /**
   * Settle every parameter on one number.
   * @param {Object<string, number|[number, number]>} ranges
   * @param {number} seed
   * @returns {Object<string, number>}
   */
  resolve (ranges, seed) {
    const params = Object.entries(this.parameters).map(([name, { default: fallback, integer }]) => {
      const range = ranges[name] ?? fallback
      if (!Array.isArray(range)) return [name, range]
      const [min, max] = range
      const random = seededRandom(seed, name)
      return [name, integer ? min + Math.floor((max - min + 1) * random) : min + (max - min) * random]
    })
    return this.constrain(Object.fromEntries(params))
  }

  /**
   * What's wrong with a `params` object, by parameter name. Empty if nothing is.
   * @param {Object} ranges
   * @returns {Object<string, string>}
   */
  findProblems (ranges) {
    const problems = {}
    for (const [name, range] of Object.entries(ranges)) {
      const limits = this.parameters[name]
      const values = [range].flat()
      if (!limits) {
        problems[name] = `unknown parameter "${name}" (has: ${Object.keys(this.parameters).join(", ")})`
      } else if (!values.every(Number.isFinite) || (Array.isArray(range) && values.length !== 2)) {
        problems[name] = `"${name}" must be a number or a [min, max] pair`
      } else if (limits.integer && !values.every(Number.isInteger)) {
        problems[name] = `"${name}" must be a whole number, or a [min, max] pair of them`
      } else if (values[0] > values.at(-1)) {
        problems[name] = `"${name}" has its min above its max`
      } else if (values[0] < limits.min || values.at(-1) > limits.max) {
        problems[name] = `"${name}" must be between ${limits.min} and ${limits.max}`
      }
    }
    return problems
  }
}
