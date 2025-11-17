import { Component } from "../core/component.js";

/**
 * ThreeObject - Marks entities that have Three.js objects requiring cleanup
 * Used by ThreeObjectCleanupSystem to identify entities with renderable objects
 */
class ThreeObject extends Component {
  constructor() {
    super();
    this.object = null; // The Three.js Object3D (mesh, light, etc.)
  }
}

export { ThreeObject };
