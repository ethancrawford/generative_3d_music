import { Component } from "../core/component.js";
import { getConfig } from "../../../config/default.js";

class Snappable extends Component {
  /**
   * @param {SnapPoint[]} [snapPoints]
   */
  constructor(snapPoints = []) {
    super();
    this.snapThreshold = getConfig('snapping.threshold');
    this.alignmentThreshold = getConfig('snapping.alignmentThreshold');
    this.snapPoints = snapPoints;
  }

  /** The first snap point with this role that nothing is attached to yet. */
  findFree(role) {
    return this.snapPoints.find(snapPoint => snapPoint.role === role && !snapPoint.isConnected) ?? null;
  }

  /** Free every snap point the given entity was attached to. */
  disconnectFrom(entityId) {
    for (const snapPoint of this.snapPoints) {
      if (snapPoint.connectedTo === entityId) snapPoint.connectedTo = null;
    }
  }
}

export { Snappable };
