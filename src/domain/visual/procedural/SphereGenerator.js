import { SphereGeometry, Vector3 } from "three"
import { getConfig } from "../../../../config/default.js"
import { PartGenerator } from "./PartGenerator.js"

/** The sphere primitive, with a snap point at each pole. */
export class SphereGenerator extends PartGenerator {
  get parameters () {
    const { radius, widthSegments, heightSegments } = getConfig("primitives.sphere")
    return {
      radius: { default: radius, min: 0.01, max: 20 },
      widthSegments: { default: widthSegments, min: 3, max: 128, integer: true },
      heightSegments: { default: heightSegments, min: 2, max: 64, integer: true }
    }
  }

  get points () {
    return ["top", "bottom"]
  }

  build ({ radius, widthSegments, heightSegments }) {
    const pole = y => ({
      position: new Vector3(0, y * radius, 0),
      normal: new Vector3(0, y, 0),
      up: new Vector3(0, 0, 1),
      type: "surface"
    })
    return {
      geometry: new SphereGeometry(radius, widthSegments, heightSegments),
      points: { top: pole(1), bottom: pole(-1) }
    }
  }
}
