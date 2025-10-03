import { System } from "../core/system.js";

class AssemblySystem extends System {
  constructor(world) {
    super(world);
  }

  static get requiredComponents() {
    return [ AssemblyMembership, Transform ];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
    }
  }
}

export { AssemblySystem };
