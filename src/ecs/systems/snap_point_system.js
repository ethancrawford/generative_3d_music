import { createSnapPointMarker } from "../../factories/snap_point_marker.js";
import { snapPointInWorld } from "../../domain/visual/snapping/snapGeometry.js";
import { System } from "../core/system.js";
import { SceneAssignment } from "../components/scene_assignment.js";
import { Snappable } from "../components/snappable.js";
import { Transform } from "../components/transform.js";
import { worldTransformOf } from "../utils/world_transform.js";

const FREE_COLOUR = 0x00ff88;
const CONNECTED_COLOUR = 0xff6b35;

/**
 * Draws markers for the snap points of objects placed by hand, and frees the
 * snap points of whatever a removed object was attached to.
 *
 * The snap points themselves are data on each object's Snappable component.
 */
class SnapPointSystem extends System {
  constructor(world, eventBus, sceneCollection = null) {
    super(world);
    this.sceneCollection = sceneCollection;
    this.hasRendering = !!sceneCollection;
    this.markers = new Map(); // entity -> Mesh[], in snap point order

    this.registerSubscription(
      eventBus.subscribe("objects:entity:created", ({ entity }) => this.createMarkers(entity))
    );
  }

  static get requiredComponents() {
    return [Snappable, Transform, SceneAssignment];
  }

  static get runOn() {
    return ['server', 'client'];
  }

  onEntityRemoved(entity) {
    this.removeMarkers(entity);

    const connected = entity.getComponent(Snappable)?.snapPoints.some(snapPoint => snapPoint.isConnected);
    if (!connected) return;
    for (const other of this.entities) {
      other.getComponent(Snappable).disconnectFrom(entity.id);
    }
  }

  update(deltaTime) {
    for (const entity of this.markers.keys()) {
      this.updateMarkers(entity);
    }
  }

  createMarkers(entity) {
    if (!this.hasRendering || this.markers.has(entity)) return;

    const snappable = entity.getComponent(Snappable);
    if (!snappable || snappable.snapPoints.length === 0) return;

    const markers = snappable.snapPoints.map(() => {
      const marker = createSnapPointMarker({ colour: FREE_COLOUR });
      marker.userData.isSnapPointVisual = true;
      return marker;
    });
    for (const sceneId of entity.getComponent(SceneAssignment).sceneIds) {
      this.sceneCollection.get(sceneId)?.add(...markers);
    }
    this.markers.set(entity, markers);
    this.updateMarkers(entity);
  }

  updateMarkers(entity) {
    const { snapPoints } = entity.getComponent(Snappable);
    const transform = worldTransformOf(entity);

    this.markers.get(entity).forEach((marker, index) => {
      const snapPoint = snapPoints[index];
      marker.position.copy(snapPointInWorld(snapPoint, transform).position);
      marker.material.color.setHex(snapPoint.isConnected ? CONNECTED_COLOUR : FREE_COLOUR);
    });
  }

  removeMarkers(entity) {
    this.markers.get(entity)?.forEach(marker => {
      marker.removeFromParent();
      marker.geometry.dispose();
      marker.material.dispose();
    });
    this.markers.delete(entity);
  }

  dispose() {
    for (const entity of [...this.markers.keys()]) {
      this.removeMarkers(entity);
    }
    this.sceneCollection = null;
    super.dispose();
  }
}

export { SnapPointSystem };
