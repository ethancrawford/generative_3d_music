import { Vector3 } from "three";

const toVector = (value) => (Array.isArray(value) ? new Vector3(...value) : new Vector3().copy(value));

/**
 * A place on an object where another object can attach. Plain data held by
 * the object's Snappable component: it has no entity or transform of its own,
 * and its world position is worked out when needed (see snapGeometry.js).
 */
export class SnapPoint {
  /**
   * @param {Object} definition - from a primitive's factory, or from an
   *   ObjectLibrary entry's `snapPoints`
   * @param {Vector3|number[]} definition.position - in the object's own space, unscaled
   * @param {Vector3|number[]} definition.normal - pointing out of the object
   * @param {Vector3|number[]} [definition.up] - fixes roll: when two snap
   *   points mate, their `up` directions end up pointing the same way
   * @param {string} [definition.type] - "face", "circular", "radial" or "surface"
   * @param {string} [definition.feature] - for "circular": "hole", "boss" or "opening"
   * @param {number|{w:number,h:number}} [definition.size]
   * @param {string} [definition.role] - what assembly blueprints refer to it by
   */
  constructor({ position, normal, up = null, type = "surface", feature = null, size = null, role = null }) {
    this.position = toVector(position);
    this.normal = toVector(normal).normalize();
    this.up = up ? toVector(up).normalize() : null;
    this.type = type;
    this.feature = feature;
    this.size = size;
    this.role = role;
    this.connectedTo = null; // id of the entity attached here
  }

  get isConnected() {
    return this.connectedTo !== null;
  }
}
