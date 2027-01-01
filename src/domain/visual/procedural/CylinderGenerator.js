import { CylinderGeometry, Vector3 } from "three"
import { getConfig } from "../../../../config/default.js"
import { PartGenerator } from "./PartGenerator.js"
import { facetIfFewSided } from "./facets.js"

/** The cylinder primitive, with a snap point at each end. With few segments, a prism. */
export class CylinderGenerator extends PartGenerator {
  get parameters () {
    const { radiusTop, radiusBottom, height, segments } = getConfig("primitives.cylinder")
    return {
      radiusTop: { default: radiusTop, min: 0.01, max: 20 },
      radiusBottom: { default: radiusBottom, min: 0.01, max: 20 },
      height: { default: height, min: 0.01, max: 20 },
      segments: { default: segments, min: 3, max: 128, integer: true }
    }
  }

  get points () {
    return ["top", "bottom"]
  }

  build ({ radiusTop, radiusBottom, height, segments }) {
    const end = (y, radius) => ({
      position: new Vector3(0, y * height / 2, 0),
      normal: new Vector3(0, y, 0),
      up: new Vector3(0, 0, 1),
      type: "circular",
      size: radius
    })
    return {
      geometry: facetIfFewSided(new CylinderGeometry(radiusTop, radiusBottom, height, segments), segments),
      points: { top: end(1, radiusTop), bottom: end(-1, radiusBottom) }
    }
  }
}
