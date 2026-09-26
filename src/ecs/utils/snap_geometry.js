// src/ecs/utils/snap_geometry.js
import { SnapPoint } from "../components/snap_point.js";
import { ThreeMesh } from "../components/three_mesh.js";

/**
 * World-space position of a snap point, based on its parent entity's mesh
 * transform. Falls back to local position if the parent has no mesh yet.
 * @param {Entity} snapPointEntity
 * @param {Entity} parentEntity
 * @returns {THREE.Vector3}
 */
function calculateWorldPosition(snapPointEntity, parentEntity) {
  const snapPoint = snapPointEntity.getComponent(SnapPoint);
  const parentMesh = parentEntity.getComponent(ThreeMesh);

  if (!parentMesh || !parentMesh.mesh) {
    return snapPoint.localPosition.clone();
  }

  const worldPos = snapPoint.localPosition.clone();
  parentMesh.mesh.localToWorld(worldPos);
  return worldPos;
}

/**
 * World-space normal direction of a snap point.
 * @param {Entity} snapPointEntity
 * @param {Entity} parentEntity
 * @returns {THREE.Vector3}
 */
function calculateWorldNormal(snapPointEntity, parentEntity) {
  const snapPoint = snapPointEntity.getComponent(SnapPoint);
  const parentMesh = parentEntity.getComponent(ThreeMesh);

  if (!parentMesh || !parentMesh.mesh) {
    return snapPoint.localNormal.clone();
  }

  const worldNormal = snapPoint.localNormal.clone();
  worldNormal.transformDirection(parentMesh.mesh.matrixWorld);
  return worldNormal.normalize();
}

export { calculateWorldPosition, calculateWorldNormal };
