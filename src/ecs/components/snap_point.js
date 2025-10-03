import { Vector3 } from "three";
import { Component } from "../core/component.js";

class SnapPoint extends Component {
  constructor(localPosition, localNormal, type = "surface") {
    super();
    this.localPosition = localPosition instanceof Vector3 ? localPosition.clone() : new Vector3();
    this.localNormal = localNormal instanceof Vector3 ? localNormal.clone().normalize() : new Vector3(0, 1, 0);
    this.type = type;
    this.isConnected = false;
    this.connectionId = null;
    this.parentEntityId = null;
  }
}

export { SnapPoint };
