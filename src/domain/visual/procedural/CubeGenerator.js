import { getConfig } from "../../../../config/default.js"
import { RoundedBoxGenerator } from "./RoundedBoxGenerator.js"

/** The cube primitive: a rounded box whose corners are sharp unless told otherwise. */
export class CubeGenerator extends RoundedBoxGenerator {
  get parameters () {
    const { width, height, depth } = getConfig("primitives.cube")
    const limits = super.parameters
    return {
      width: { ...limits.width, default: width },
      height: { ...limits.height, default: height },
      depth: { ...limits.depth, default: depth },
      cornerRadius: { ...limits.cornerRadius, default: 0 }
    }
  }
}
