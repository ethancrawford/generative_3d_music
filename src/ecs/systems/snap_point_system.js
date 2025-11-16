import { SphereGeometry, MeshBasicMaterial, Mesh } from "three";
import { System } from "../core/system.js";
import { SceneAssignment } from "../components/scene_assignment.js";
import { Snappable } from "../components/snappable.js";
import { SnapPoint } from "../components/snap_point.js";
import { ThreeMesh } from "../components/three_mesh.js";
import { Transform } from "../components/transform.js";
import { Disposable } from "../../utils/disposable.js";

class SnapPointSystem extends System {
  constructor(world, eventBus, sceneCollection = null) {
    super(world);
    this.sceneCollection = sceneCollection;
    this.hasRendering = !!sceneCollection;
    this.visualObjects = new Map();
    this.disposable = new Disposable();

    this.disposable.registerSubscription(
      eventBus.subscribe("object:moved", ({ entityId }) => {
        this.updateSnapPointTransforms(entityId);
      })
    );
    this.disposable.registerSubscription(
      eventBus.subscribe("objects:entity:created", ({ entity }) => {
        this.updateSnapPointTransforms(entity.id);
        this.updateAllSnapPointVisuals();
      })
    );
  }

  static get requiredComponents() {
    return [SnapPoint, Transform, SceneAssignment];
  }

  static get runOn() {
    return ['server', 'client'];
  }

  onEntityRemoved(entity) {
    this.removeVisual(entity);
  }

  updateAllSnapPointVisuals() {
    for (const entity of this.entities) {
      if (!this.visualObjects.has(entity.id)) {
        this.createVisual(entity);
      }
      this.updateSnapPoint(entity);
    }
  }

  createVisual(entity) {
    if (!this.hasRendering) return;

    const snapPointComp = entity.getComponent(SnapPoint);
    const sceneAssignmentComp = entity.getComponent(SceneAssignment);

    const geometry = new SphereGeometry(0.1, 8, 8);
    const material = new MeshBasicMaterial({
      color: snapPointComp.isConnected ? 0xff6b35 : 0x00ff88,
      transparent: true,
      opacity: 0.7,
      depthTest: false
    });
    const visual = new Mesh(geometry, material);
    visual.userData.snapPointEntityId = entity.id;
    visual.userData.isSnapPointVisual = true;

    sceneAssignmentComp.sceneIds.forEach(sceneId => {
      const scene = this.sceneCollection.get(sceneId);
      if (scene) {
        scene.add(visual);
      }
    });

    this.visualObjects.set(entity.id, visual);
  }


  removeVisual(entity) {
    if (!this.hasRendering) return;

    const visual = this.visualObjects.get(entity.id);
    if (!visual) return;

    const sceneAssignment = entity.getComponent(SceneAssignment);
    if (sceneAssignment) {
      sceneAssignment.sceneIds.forEach(sceneId => {
        const scene = this.sceneCollection.get(sceneId);
        if (scene) {
          scene.remove(visual);
        }
      });
    }

    // Clean up geometry and material
    visual.geometry.dispose();
    visual.material.dispose();

    this.visualObjects.delete(entity.id);
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      this.updateSnapPoint(entity);
    }
  }

  updateSnapPoint(entity) {
    const snapPoint = entity.getComponent(SnapPoint);
    const transform = entity.getComponent(Transform);
    const visual = this.visualObjects.get(entity.id);

    if (!visual) return;

    // Update visual position to match snap point's world transform
    visual.position.set(
      transform.position.x,
      transform.position.y,
      transform.position.z
    );

    // Update color based on connection state
    const color = snapPoint.isConnected ? 0xff6b35 : 0x00ff88;
    if (visual.material.color.getHex() !== color) {
      visual.material.color.setHex(color);
    }

    // Optional: pulse animation when not connected to show they're interactive
    // if (!snapPoint.isConnected) {
    //   const time = Date.now() * 0.002;
    //   const scale = 1.0 + Math.sin(time) * 0.15;
    //   visual.scale.setScalar(scale);
    // } else {
    //   visual.scale.setScalar(1.0);
    // }
  }

  dispose() {
    console.log('[SnapPointSystem] dispose() called');
    this.disposable.dispose();

    if (this.hasRendering) {
      for (const [_entityId, visual] of this.visualObjects) {
        // Remove from scenes
        if (this.sceneCollection) {
          for (const [_sceneId, scene] of this.sceneCollection) {
            scene.remove(visual);
          }
        }

        // Dispose Three.js resources
        if (visual.geometry) {
          visual.geometry.dispose();
        }
        if (visual.material) {
          visual.material.dispose();
        }
      }
      this.visualObjects.clear();
    }

    // Clear references
    this.sceneCollection = null;
    this.eventBus = null;
  }

  /**
   * Helper method to calculate world position of a snap point
   * based on its parent object's transform
   */
  calculateWorldPosition(snapPointEntity, parentEntity) {
    const snapPoint = snapPointEntity.getComponent(SnapPoint);
    const parentTransform = parentEntity.getComponent(Transform);
    const parentMesh = parentEntity.getComponent(ThreeMesh);

    if (!parentMesh || !parentMesh.mesh) {
      return snapPoint.localPosition.clone();
    }

    // Transform local position to world space
    const worldPos = snapPoint.localPosition.clone();
    parentMesh.mesh.localToWorld(worldPos);

    return worldPos;
  }

  /**
   * Helper method to calculate world normal direction
   */
  calculateWorldNormal(snapPointEntity, parentEntity) {
    const snapPoint = snapPointEntity.getComponent(SnapPoint);
    const parentMesh = parentEntity.getComponent(ThreeMesh);

    if (!parentMesh || !parentMesh.mesh) {
      return snapPoint.localNormal.clone();
    }

    const worldNormal = snapPoint.localNormal.clone();
    worldNormal.transformDirection(parentMesh.mesh.matrixWorld);
    return worldNormal.normalize();
  }

  /**
   * Update snap point entity transforms based on parent movement
   * Call this when parent objects move
   */
  updateSnapPointTransforms(parentEntityId) {
    const parentEntity = Array.from(this.world.entities).find(e => e.id === parentEntityId);
    if (!parentEntity) return;

    const snappable = parentEntity.getComponent(Snappable);
    if (!snappable) return;

    // Update all child snap point entities
    snappable.snapPointEntityIds.forEach(snapPointId => {
      const snapPointEntity = Array.from(this.world.entities).find(e => e.id === snapPointId);
      if (!snapPointEntity) return;

      const transform = snapPointEntity.getComponent(Transform);
      const worldPos = this.calculateWorldPosition(snapPointEntity, parentEntity);

      transform.position.x = worldPos.x;
      transform.position.y = worldPos.y;
      transform.position.z = worldPos.z;
    });
  }
}

export { SnapPointSystem };
