import debug from "debug";
import { System } from "../core/system.js";
import { ThreeMesh } from "../components/three_mesh.js";
import { SceneAssignment } from "../components/scene_assignment.js";

const log = debug("app:entityCleanupSystem");
log.log = console.log.bind(console);

/**
 * EntityCleanupSystem - Handles cleanup of Three.js resources when entities are removed
 * Centralizes all mesh/material/geometry disposal logic
 */
class EntityCleanupSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
  }

  static get requiredComponents() {
    return [ThreeMesh, SceneAssignment];
  }

  static get runOn() {
    return ['client'];
  }

  /**
   * Called when an entity with required components is about to be removed
   */
  onEntityRemoved(entity) {
    const meshComp = entity.getComponent(ThreeMesh);
    const sceneAssignment = entity.getComponent(SceneAssignment);

    if (!meshComp?.mesh) return;

    log("About to remove mesh ${meshComp} from all assigned scenes");
    // Remove from all assigned scenes
    sceneAssignment.sceneIds.forEach(sceneId => {
      const scene = this.sceneCollection.get(sceneId);
      if (scene) {
        scene.remove(meshComp.mesh);
      }
    });

    // Dispose of Three.js resources
    this.disposeMesh(meshComp.mesh);
  }

  dispose() {
    this.sceneCollection = null;
    super.dispose();
  }

  /**
   * Properly dispose of mesh resources
   */
  disposeMesh(mesh) {
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }

    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(material => this.disposeMaterial(material));
      } else {
        this.disposeMaterial(mesh.material);
      }
    }
  }

  /**
   * Properly dispose of material resources
   */
  disposeMaterial(material) {
    // Dispose of any textures
    if (material.map) material.map.dispose();
    if (material.lightMap) material.lightMap.dispose();
    if (material.bumpMap) material.bumpMap.dispose();
    if (material.normalMap) material.normalMap.dispose();
    if (material.specularMap) material.specularMap.dispose();
    if (material.envMap) material.envMap.dispose();

    // Dispose the material itself
    material.dispose();
  }

  update(deltaTime) {
    // This system only works via onEntityRemoved, no per-frame updates needed
  }
}

export { EntityCleanupSystem };
