import { Component } from "../core/component.js";

class ThreeLight extends Component {
  constructor({ color, intensity }) {
    super();
    this.color = color;
    this.intensity = intensity;
    this.light = null; // Will hold the Three.js light
  }
}

export { ThreeLight };
