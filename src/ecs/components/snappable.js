import { Component } from "../core/component.js";
import { getConfig } from "../../../config/default.js";

class Snappable extends Component {
  constructor() {
    super();
    this.snapThreshold = getConfig('snapping.threshold');
    this.alignmentThreshold = getConfig('snapping.alignmentThreshold');
    this.snapPointEntityIds = [];
  }
}

export { Snappable };
