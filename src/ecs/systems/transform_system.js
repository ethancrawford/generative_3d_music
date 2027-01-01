import { System } from "../core/system.js";
import { ThreeMesh } from "../components/three_mesh.js";
import { Transform } from "../components/transform.js";
import { worldTransformOf } from "../utils/world_transform.js";

class TransformSystem extends System {
  constructor(world) {
    super(world);
  }

  static get requiredComponents() {
    return [Transform, ThreeMesh];
  }

  static get runOn() {
    return ['server', 'client'];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      const mesh = entity.getComponent(ThreeMesh);

      if (mesh.mesh) {
        const transform = worldTransformOf(entity);
        mesh.mesh.position.set(transform.position.x, transform.position.y, transform.position.z);
        mesh.mesh.rotation.set(transform.rotation.x, transform.rotation.y, transform.rotation.z);
        mesh.mesh.scale.set(transform.scale.x, transform.scale.y, transform.scale.z);
      }
    }
  }
}

export { TransformSystem };
