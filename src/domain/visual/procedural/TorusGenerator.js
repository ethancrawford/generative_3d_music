import { TorusGeometry, Vector3 } from "three"
import { getConfig } from "../../../../config/default.js"
import { PartGenerator } from "./PartGenerator.js"

const RIM_POINTS = 8

/** The torus primitive, around the Z axis, with snap points evenly spaced along its outer rim. */
export class TorusGenerator extends PartGenerator {
  get parameters () {
    const { radius, tube, radialSegments, tubularSegments } = getConfig("primitives.torus")
    return {
      radius: { default: radius, min: 0.01, max: 20 }, // to the middle of the tube
      tube: { default: tube, min: 0.001, max: 10 },
      radialSegments: { default: radialSegments, min: 3, max: 64, integer: true },
      tubularSegments: { default: tubularSegments, min: 3, max: 256, integer: true }
    }
  }

  /** "rim_1" is on the X axis, and the rest follow anticlockwise. */
  get points () {
    return Array.from({ length: RIM_POINTS }, (_, i) => `rim_${i + 1}`)
  }

  /** Keep a hole in the middle. */
  constrain (params) {
    return { ...params, tube: Math.min(params.tube, params.radius * 0.95) }
  }

  build ({ radius, tube, radialSegments, tubularSegments }) {
    const rimPoint = angle => {
      const normal = new Vector3(Math.cos(angle), Math.sin(angle), 0)
      return {
        position: normal.clone().multiplyScalar(radius + tube),
        normal,
        up: new Vector3(0, 0, 1),
        type: "radial"
      }
    }
    return {
      geometry: new TorusGeometry(radius, tube, radialSegments, tubularSegments),
      points: Object.fromEntries(
        this.points.map((name, i) => [name, rimPoint(i / RIM_POINTS * 2 * Math.PI)])
      )
    }
  }
}
