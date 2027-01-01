import { Component } from "../core/component.js"

/**
 * Makes an entity's Transform relative to another entity's, so it moves, turns
 * and scales along with it. Use worldTransformOf() to get where it really is.
 *
 * The parent must outlive the entities attached to it.
 */
class Parent extends Component {
  /** @param {Entity} parent */
  constructor (parent) {
    super()
    this.parent = parent
  }
}

export { Parent }
