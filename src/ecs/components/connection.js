import { Component } from "../core/component.js";

class Connection extends Component {
  constructor(snapPoint1EntityId, snapPoint2EntityId) {
    super();
    this.snapPoint1EntityId = snapPoint1EntityId;
    this.snapPoint2EntityId = snapPoint2EntityId;
    this.strength = 0;
    this.visualEntityId = null;
  }
}

export { Connection };
