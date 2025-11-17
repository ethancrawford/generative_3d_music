import debug from "debug";
import { System } from "../core/system.js";
import { ThreeObject } from "../components/three_object.js";
import { SceneAssignment } from "../components/scene_assignment.js";

const log = debug("app:threeObjectCleanup");
log.log = console.log.bind(console);

/**
 * ThreeObjectCleanupSystem - Handles cleanup of ALL Three.js resources
 * when entities are removed.
 *
 * Centralizes mesh/material/geometry/light disposal logic for entity-managed objects.
 *
 * Note: Does NOT handle system-owned visuals (cursor, snap points, etc.) or
 * infrastructure (renderer, grid, cameras) - those are managed by their owning systems.
 */
class ThreeObjectCleanupSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
  }

  static get requiredComponents() {
    return [ThreeObject, SceneAssignment];
  }

  static get runOn() {
    return ['client'];
  }

  /**
   * Called when an entity with required components is about to be removed
   */
  onEntityRemoved(entity) {
    const threeObjectComp = entity.getComponent(ThreeObject);
    const sceneAssignment = entity.getComponent(SceneAssignment);

    if (!threeObjectComp?.object) {
      log(`Entity ${entity.id} has no Three.js object to clean up`);
      return;
    }

    const object = threeObjectComp.object;
    log(`Cleaning up Three.js object for entity ${entity.id}, type: ${object.type}`);

    // Remove from all assigned scenes
    sceneAssignment.sceneIds.forEach(sceneId => {
      const scene = this.sceneCollection.get(sceneId);
      if (scene) {
        scene.remove(object);
        log(`Removed object from scene: ${sceneId}`);
      }
    });

    // Dispose based on object type
    if (object.isMesh) {
      this.disposeMesh(object);
    } else if (object.isLight) {
      this.disposeLight(object);
    } else if (object.isObject3D) {
      // Generic Object3D (like Group)
      this.disposeObject3D(object);
    } else {
      log(`Unknown Three.js object type: ${object.type}`);
    }
  }

  /**
   * Dispose a mesh and its resources
   */
  disposeMesh(mesh) {
    if (mesh.geometry) {
      mesh.geometry.dispose();
      log(`Disposed geometry for mesh`);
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
   * Dispose a light
   * Note: Lights don't have geometry/materials, but may have shadow resources
   */
  disposeLight(light) {
    // Dispose shadow map if present
    if (light.shadow?.map) {
      light.shadow.map.dispose();
      log(`Disposed shadow map for light`);
    }

    // DirectionalLight/SpotLight have target objects
    if (light.target && light.target.parent) {
      light.target.parent.remove(light.target);
    }
  }

  /**
   * Dispose a generic Object3D (recursively handles children)
   */
  disposeObject3D(object) {
    object.traverse((child) => {
      if (child.geometry) {
        child.geometry.dispose();
      }

      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(mat => this.disposeMaterial(mat));
        } else {
          this.disposeMaterial(child.material);
        }
      }
    });
  }

  /**
   * Dispose a material and all its textures
   */
  disposeMaterial(material) {
    // Dispose all texture types
    if (material.map) material.map.dispose();
    if (material.lightMap) material.lightMap.dispose();
    if (material.bumpMap) material.bumpMap.dispose();
    if (material.normalMap) material.normalMap.dispose();
    if (material.specularMap) material.specularMap.dispose();
    if (material.envMap) material.envMap.dispose();
    if (material.alphaMap) material.alphaMap.dispose();
    if (material.aoMap) material.aoMap.dispose();
    if (material.displacementMap) material.displacementMap.dispose();
    if (material.emissiveMap) material.emissiveMap.dispose();
    if (material.metalnessMap) material.metalnessMap.dispose();
    if (material.roughnessMap) material.roughnessMap.dispose();

    // Dispose the material itself
    material.dispose();
  }

  dispose() {
    log('Disposing ThreeObjectCleanupSystem');
    this.sceneCollection = null;
    super.dispose();
  }
}

export { ThreeObjectCleanupSystem };
