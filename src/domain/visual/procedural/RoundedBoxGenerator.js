import { BoxGeometry, Vector3 } from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import { PartGenerator } from "./PartGenerator.js"

const CORNER_SEGMENTS = 4

/**
 * A box with rounded edges and corners (or sharp ones, at a radius of 0), and
 * a snap point in the middle of each face.
 */
export class RoundedBoxGenerator extends PartGenerator {
  get parameters () {
    return {
      width: { default: 0.5, min: 0.01, max: 20 },
      height: { default: 0.5, min: 0.01, max: 20 },
      depth: { default: 0.5, min: 0.01, max: 20 },
      cornerRadius: { default: 0.05, min: 0, max: 10 }
    }
  }

  get points () {
    return ["top", "bottom", "left", "right", "front", "back"]
  }

  /** Leave some of every face flat, for other parts to sit on. */
  constrain (params) {
    const shortest = Math.min(params.width, params.height, params.depth)
    return { ...params, cornerRadius: Math.min(params.cornerRadius, shortest * 0.45) }
  }

  build ({ width, height, depth, cornerRadius }) {
    const size = new Vector3(width, height, depth)
    const flat = length => length - 2 * cornerRadius
    const face = (normal, up, w, h) => ({
      position: new Vector3(...normal).multiply(size).divideScalar(2),
      normal: new Vector3(...normal),
      up: new Vector3(...up),
      type: "face",
      size: { w: flat(w), h: flat(h) }
    })
    return {
      geometry: cornerRadius > 0
        ? new RoundedBoxGeometry(width, height, depth, CORNER_SEGMENTS, cornerRadius)
        : new BoxGeometry(width, height, depth),
      points: {
        top: face([0, 1, 0], [0, 0, 1], width, depth),
        bottom: face([0, -1, 0], [0, 0, 1], width, depth),
        left: face([-1, 0, 0], [0, 1, 0], depth, height),
        right: face([1, 0, 0], [0, 1, 0], depth, height),
        front: face([0, 0, 1], [0, 1, 0], width, height),
        back: face([0, 0, -1], [0, 1, 0], width, height)
      }
    }
  }
}
