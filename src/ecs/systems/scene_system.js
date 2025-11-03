import { System } from "../core/system.js";
import { SceneAssignment } from "../components/scene_assignment.js";
import { ThreeMesh } from "../components/three_mesh.js";

/**
 * SceneSystem - Manages which scenes entities belong to
 * Now focused only on scene membership, not cleanup
 */
class SceneSystem extends System {
  constructor(world, eventBus, sceneCollection) {
    super(world);
    this.eventBus = eventBus;
    this.sceneCollection = sceneCollection;
  }

  static get requiredComponents() {
    return [SceneAssignment];
  }

  static get runOn() {
    return ['client'];
  }

  /**
   * When entity is added, add its mesh to assigned scenes
   */
  onEntityAdded(entity) {
    const meshComp = entity.getComponent(ThreeMesh);
    const sceneAssignment = entity.getComponent(SceneAssignment);

    if (!meshComp?.mesh || !sceneAssignment) return;

    sceneAssignment.sceneIds.forEach(sceneId => {
      const scene = this.sceneById(sceneId);
      if (scene) {
        scene.add(meshComp.mesh);
      }
    });
  }

  sceneById(sceneId) {
    return this.sceneCollection.get(sceneId);
  }
}

export { SceneSystem };
