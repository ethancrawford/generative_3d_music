import { ConeGeometry, Vector3 } from "three"
import { getConfig } from "../../../../config/default.js"
import { PartGenerator } from "./PartGenerator.js"
import { facetIfFewSided } from "./facets.js"

/** The cone primitive, with a snap point under its base. With few segments, a pyramid. */
export class ConeGenerator extends PartGenerator {
  get parameters () {
    const { radius, height, segments } = getConfig("primitives.cone")
    return {
      radius: { default: radius, min: 0.01, max: 20 },
      height: { default: height, min: 0.01, max: 20 },
      segments: { default: segments, min: 3, max: 128, integer: true }
    }
  }

  get points () {
    return ["base"]
  }

  build ({ radius, height, segments }) {
    return {
      geometry: facetIfFewSided(new ConeGeometry(radius, height, segments), segments),
      points: {
        base: {
          position: new Vector3(0, -height / 2, 0),
          normal: new Vector3(0, -1, 0),
          up: new Vector3(0, 0, 1),
          type: "circular",
          size: radius
        }
      }
    }
  }
}
