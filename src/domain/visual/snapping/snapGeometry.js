import { Euler, Matrix4, Quaternion, Vector3 } from "three";

const toVector = ({ x, y, z }) => new Vector3(x, y, z);
const toQuaternion = ({ x, y, z }) => new Quaternion().setFromEuler(new Euler(x, y, z));

/**
 * Where a snap point is in the world, given its object's Transform.
 *
 * Uses the Transform rather than the mesh because the mesh only catches up
 * when TransformSystem next runs, which is too late for a part that attaches
 * to another one placed earlier in the same tick.
 *
 * @param {SnapPoint} snapPoint
 * @param {Transform} transform
 * @returns {{ position: Vector3, normal: Vector3, up: Vector3|null }}
 */
export function snapPointInWorld(snapPoint, transform) {
  const rotation = toQuaternion(transform.rotation);
  return {
    position: snapPoint.position.clone()
      .multiply(toVector(transform.scale))
      .applyQuaternion(rotation)
      .add(toVector(transform.position)),
    normal: snapPoint.normal.clone().applyQuaternion(rotation),
    up: snapPoint.up ? snapPoint.up.clone().applyQuaternion(rotation) : null
  };
}

/** Rotation taking the axes (up, normal) of one frame onto another's. Null if either is degenerate. */
function rotationBetweenFrames(from, to) {
  const basis = ({ up, normal }) => {
    const side = new Vector3().crossVectors(up, normal);
    if (side.lengthSq() < 1e-8) return null;
    side.normalize();
    return new Matrix4().makeBasis(side, new Vector3().crossVectors(normal, side), normal);
  };
  const fromBasis = basis(from);
  const toBasis = basis(to);
  if (!fromBasis || !toBasis) return null;
  return new Quaternion().setFromRotationMatrix(toBasis.multiply(fromBasis.transpose()));
}

/**
 * Position and rotation that bring a part's snap point onto a target one:
 * same place, normals facing each other. Roll about that shared axis lines up
 * the two `up` directions if both have one; otherwise it's the smallest turn.
 *
 * @param {SnapPoint} ownSnap - on the part being placed
 * @param {{x:number,y:number,z:number}} ownScale - the part's scale
 * @param {{ position: Vector3, normal: Vector3, up: Vector3|null }} target - from snapPointInWorld()
 * @returns {{ position: {x,y,z}, rotation: {x,y,z} }}
 */
export function placementOnto(ownSnap, ownScale, target) {
  const facing = target.normal.clone().negate();
  const quaternion =
    (ownSnap.up && target.up && rotationBetweenFrames(ownSnap, { up: target.up, normal: facing })) ||
    new Quaternion().setFromUnitVectors(ownSnap.normal, facing);

  const offset = ownSnap.position.clone().multiply(toVector(ownScale)).applyQuaternion(quaternion);
  const { x, y, z } = target.position.clone().sub(offset);
  const euler = new Euler().setFromQuaternion(quaternion);
  return { position: { x, y, z }, rotation: { x: euler.x, y: euler.y, z: euler.z } };
}
