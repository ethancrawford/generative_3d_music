import { System } from "../core/system.js";

class SnappingSystem extends System {
  constructor(world) {
    super(world);
  }

  static get requiredComponents() {
    return [ Snappable, ThreeMesh, Transform ];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
    }
  }
}

export { SnappingSystem };
