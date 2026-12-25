// How a candidate sits in 3D, and how a gizmo transform turns back into
// candidate geometry. Pure (three maths only), so it can be unit-tested.
//
// A candidate's marker is a group placed at its position and rotated into the
// candidate's frame: local +Z is the normal, local X/Y are the face basis
// (src/geometry/faceBasis.js) that width and height are measured along.
// Everything inside the group is then drawn in local coordinates, and a
// transform gizmo can be attached to the group directly.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { faceBasis } from '../src/geometry/faceBasis.js';

const MIN_SIZE = 1e-4;

/** Rotation taking local axes to the candidate's frame (X -> u, Y -> v, Z -> normal). */
function frameQuaternion(normal) {
  const { u, v, normal: n } = faceBasis(normal);
  const matrix = new Matrix4().makeBasis(new Vector3(...u), new Vector3(...v), new Vector3(...n));
  return new Quaternion().setFromRotationMatrix(matrix);
}

/** Of the three scale factors, the one furthest from 1 (so any handle resizes a circle). */
function dominantScale([x, y, z]) {
  let best = 1;
  for (const s of [x, y, z]) if (Math.abs(Math.log(s)) > Math.abs(Math.log(best))) best = s;
  return best;
}

/**
 * Candidate geometry after a gizmo drag of its marker group.
 * - position: the group's position
 * - normal: where local +Z points after the rotation (a twist about the
 *   normal changes nothing - it isn't stored)
 * - size: face w and h scale along the group's X and Y; a circle's radius by
 *   whichever scale axis moved most; Z scale is ignored
 *
 * @param {object} candidate - as it was when the drag started
 * @param {{ position: Vector3, quaternion: Quaternion, scale: Vector3 }} transform
 */
function geometryFromTransform(candidate, { position, quaternion, scale }) {
  const normal = new Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
  const { size } = candidate.type;
  const nextSize = candidate.type.class === 'circular'
    ? Math.max(MIN_SIZE, size * dominantScale([scale.x, scale.y, scale.z]))
    : { w: Math.max(MIN_SIZE, size.w * scale.x), h: Math.max(MIN_SIZE, size.h * scale.y) };
  return { position: position.toArray(), normal: normal.toArray(), size: nextSize };
}

/**
 * Where to put a candidate for a raycast hit on the model: at the hit point,
 * facing the viewer. Triangle normals can point either way depending on how
 * the mesh was wound, so the normal is flipped to oppose the ray.
 *
 * @param {Vector3} point - hit point, world space
 * @param {Vector3} faceNormal - hit triangle's normal, world space
 * @param {Vector3} rayDirection - unit direction the ray travelled
 */
function placementFromHit(point, faceNormal, rayDirection) {
  const normal = faceNormal.clone().normalize();
  if (normal.dot(rayDirection) > 0) normal.negate();
  return { position: point.toArray(), normal: normal.toArray() };
}

/** Starting size for a candidate added by hand, relative to the part so it's visible on any scale. */
function defaultManualSize(partRadius, cls) {
  return cls === 'circular' ? partRadius * 0.05 : { w: partRadius * 0.1, h: partRadius * 0.1 };
}

export { frameQuaternion, geometryFromTransform, placementFromHit, defaultManualSize, MIN_SIZE };
