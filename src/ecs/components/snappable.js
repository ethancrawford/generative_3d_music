import { Component } from "../core/component.js";

class Snappable extends Component {
  constructor() {
    super();
    this.snapThreshold = 2.0;
    this.alignmentThreshold = 0.7;
    this.snapPointEntityIds = [];
  }
}

export { Snappable };
