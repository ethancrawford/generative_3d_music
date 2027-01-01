import { Curve, TubeGeometry, Vector3 } from "three"
import { PartGenerator } from "./PartGenerator.js"

const RADIAL_SEGMENTS = 12
const SEGMENTS_PER_TURN = 24
const Y_AXIS = new Vector3(0, 1, 0)

/**
 * A circular arc (or straight line, if `angle` is 0) leaving the coil smoothly: it starts along
 * `direction` and has turned `angle` towards `outward` by its end.
 */
class Lead {
  constructor ({ start, direction, outward, length, angle }) {
    Object.assign(this, { start, direction, outward, length, angle })
    this.segments = Math.max(1, Math.ceil(angle / (2 * Math.PI) * SEGMENTS_PER_TURN))
  }

  /** @param {number} t - 0 at the coil, 1 at the free end */
  pointAt (t) {
    const turned = this.angle * t
    const along = this.length * t
    // Limits of sin(x)/x and (1 - cos(x))/x, for a straight lead
    const forward = turned > 1e-6 ? Math.sin(turned) / turned : 1
    const sideways = turned > 1e-6 ? (1 - Math.cos(turned)) / turned : 0
    return this.start.clone()
      .addScaledVector(this.direction, along * forward)
      .addScaledVector(this.outward, along * sideways)
  }

  directionAt (t) {
    const turned = this.angle * t
    return this.direction.clone().multiplyScalar(Math.cos(turned))
      .addScaledVector(this.outward, Math.sin(turned))
  }
}

/**
 * The pipe's centre line: inlet lead, coil around the Y axis, outlet lead.
 *
 * Each section covers a share of the curve in proportion to the segments it
 * needs, rather than its length. Directions are exact rather than estimated
 * from nearby points, so the pipe's ends are square to its snap points.
 */
class CoilCurve extends Curve {
  constructor ({ turns, coilRadius, pitch, tubeRadius, inletLength, inletAngle, outletLength, outletAngle }) {
    super()
    Object.assign(this, { turns, coilRadius, pitch })
    this.coilSegments = Math.ceil(turns * SEGMENTS_PER_TURN)

    const lead = (t, sign, clearance, degrees) => {
      const angle = degrees * Math.PI / 180
      // How long the arc must be for its end to sit `clearance` past the
      // coil's outer edge, measured in the direction that end faces.
      const reach = coilRadius * (1 - Math.sin(angle)) + tubeRadius + clearance
      return new Lead({
        start: this._coilPoint(t),
        direction: this._coilDirection(t).multiplyScalar(sign),
        outward: this._coilOutward(t),
        length: angle > 1e-6 ? reach * angle / Math.sin(angle) : reach,
        angle
      })
    }
    this.inlet = lead(0, -1, inletLength, inletAngle)
    this.outlet = lead(1, 1, outletLength, outletAngle)
    this.segments = this.inlet.segments + this.coilSegments + this.outlet.segments
  }

  _coilOutward (t) {
    const angle = t * this.turns * 2 * Math.PI
    return new Vector3(Math.cos(angle), 0, Math.sin(angle))
  }

  _coilPoint (t) {
    return this._coilOutward(t).multiplyScalar(this.coilRadius).setY((t - 0.5) * this.turns * this.pitch)
  }

  _coilDirection (t) {
    const { x, z } = this._coilOutward(t)
    return new Vector3(-z * this.coilRadius, this.pitch / (2 * Math.PI), x * this.coilRadius).normalize()
  }

  /** Which section a position on the curve falls in, and how far along that section. */
  _locate (u) {
    const segment = u * this.segments
    const coilStart = this.inlet.segments
    const coilEnd = coilStart + this.coilSegments
    if (segment < coilStart) return { section: this.inlet, t: 1 - segment / coilStart }
    if (segment > coilEnd) return { section: this.outlet, t: (segment - coilEnd) / this.outlet.segments }
    return { section: null, t: (segment - coilStart) / this.coilSegments }
  }

  getPoint (u, target = new Vector3()) {
    const { section, t } = this._locate(u)
    return target.copy(section ? section.pointAt(t) : this._coilPoint(t))
  }

  getTangent (u, target = new Vector3()) {
    const { section, t } = this._locate(u)
    if (!section) return target.copy(this._coilDirection(t))
    // The inlet lead runs outwards from the coil, against the curve
    return target.copy(section.directionAt(t)).multiplyScalar(section === this.inlet ? -1 : 1)
  }

  // TubeGeometry asks for evenly spaced points; give it ours instead
  getPointAt (u, target) {
    return this.getPoint(u, target)
  }

  getTangentAt (u, target) {
    return this.getTangent(u, target)
  }
}

/**
 * A pipe coiled around the Y axis, with a lead at each end.
 *
 * At an angle of 0 a lead carries straight on from the coil; at 90 it points
 * directly away from the coil's axis. Its length is how far its end extends
 * past the coil's outer edge, which keeps the coil itself clear of a flat
 * surface it's attached to. The lead at its other end can still reach back to
 * that surface, if it's the longer one and happens to point that way.
 */
export class CoilPipeGenerator extends PartGenerator {
  get parameters () {
    return {
      turns: { default: 3, min: 0.25, max: 20 },
      coilRadius: { default: 0.2, min: 0.01, max: 10 },
      pitch: { default: 0.1, min: 0.01, max: 10 }, // height gained per turn
      tubeRadius: { default: 0.035, min: 0.001, max: 2 },
      inletLength: { default: 0.1, min: 0, max: 20 },
      inletAngle: { default: 0, min: 0, max: 90 }, // degrees
      outletLength: { default: 0.1, min: 0, max: 20 },
      outletAngle: { default: 0, min: 0, max: 90 } // degrees
    }
  }

  get points () {
    return ["inlet", "outlet"]
  }

  /** Keep neighbouring turns, and opposite sides of the coil, from touching. */
  constrain (params) {
    return {
      ...params,
      coilRadius: Math.max(params.coilRadius, params.tubeRadius * 1.5),
      pitch: Math.max(params.pitch, params.tubeRadius * 2.2)
    }
  }

  build (params) {
    const curve = new CoilCurve(params)
    const end = lead => {
      const normal = lead.directionAt(1)
      return {
        position: lead.pointAt(1),
        normal,
        // As near to the coil's axis as is square to the normal, so that a
        // coil on the side of an upright part stands upright too
        up: Y_AXIS.clone().projectOnPlane(normal).normalize(),
        type: "circular",
        feature: "opening",
        size: params.tubeRadius
      }
    }
    return {
      geometry: new TubeGeometry(curve, curve.segments, params.tubeRadius, RADIAL_SEGMENTS),
      points: { inlet: end(curve.inlet), outlet: end(curve.outlet) }
    }
  }
}
