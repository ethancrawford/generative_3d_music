import { System } from "../core/system.js";
import { SceneAssignment } from "../components/scene_assignment.js";
import { ThreeMesh } from "../components/three_mesh.js";

class SceneSystem extends System {
  constructor(world, eventBus, sceneCollection) {
    super(world);
    this.eventBus = eventBus;
    this.sceneCollection = sceneCollection;

    eventBus.subscribe("scenes:multiple:objects:single:remove", ({ sceneIds, entityId }) => {
      this.removeObjectFromScenes(entityId, sceneIds);
    });
  }

  static get requiredComponents() {
    return [SceneAssignment];
  }

  static get runOn() {
    return ['client'];
  }

  removeObjectFromScenes(entityId, sceneIds) {
    // Find the entity
    const entity = Array.from(this.world.entities).find(e => e.id === entityId);
    if (!entity) {
      console.warn(`Entity ${entityId} not found for scene removal`);
      return false;
    }

    // Get the mesh component
    const meshComp = entity.getComponent(ThreeMesh);
    if (!meshComp || !meshComp.mesh) {
      console.warn(`Entity ${entityId} has no mesh to remove`);
      return false;
    }


    // Handle removal from Three.js scenes
    sceneIds.forEach(sceneId => {
      const scene = this.sceneById(sceneId);
      if (scene) {
        scene.remove(meshComp.mesh);
      }
    });

    // Clean up Three.js resources
    if (meshComp.mesh.geometry) {
      meshComp.mesh.geometry.dispose();
    }
    if (meshComp.mesh.material) {
      if (Array.isArray(meshComp.mesh.material)) {
        meshComp.mesh.material.forEach(material => material.dispose());
      } else {
        meshComp.mesh.material.dispose();
      }
    }
  }

  sceneById(sceneId) {
    return this.sceneCollection.get(sceneId)
  }
}
export { SceneSystem };
