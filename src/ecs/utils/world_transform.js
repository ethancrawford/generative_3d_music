import { Euler, Quaternion, Vector3 } from "three"
import { Parent } from "../components/parent.js"
import { Transform } from "../components/transform.js"

const toVector = ({ x, y, z }) => new Vector3(x, y, z)
const toQuaternion = ({ x, y, z }) => new Quaternion().setFromEuler(new Euler(x, y, z))
const toPlain = ({ x, y, z }) => ({ x, y, z })

/**
 * Where an entity is in the world: its own Transform if it has no Parent,
 * otherwise that combined with its parent's. Treat the result as read-only.
 *
 * Parents should be scaled uniformly. Uneven scaling would shear anything
 * turned relative to it, which position, rotation and scale can't express.
 *
 * @param {Entity} entity
 * @returns {{ position: {x,y,z}, rotation: {x,y,z}, scale: {x,y,z} }}
 */
export function worldTransformOf (entity) {
  const own = entity.getComponent(Transform)
  const parent = entity.getComponent(Parent)?.parent
  if (!parent) return own

  const outer = worldTransformOf(parent)
  const outerRotation = toQuaternion(outer.rotation)
  const position = toVector(own.position)
    .multiply(toVector(outer.scale))
    .applyQuaternion(outerRotation)
    .add(toVector(outer.position))
  const rotation = new Euler().setFromQuaternion(outerRotation.multiply(toQuaternion(own.rotation)))
  const scale = toVector(own.scale).multiply(toVector(outer.scale))

  return { position: toPlain(position), rotation: toPlain(rotation), scale: toPlain(scale) }
}

/** Stop following the parent, staying where it is now. */
export function detachFromParent (entity) {
  if (!entity.hasComponent(Parent)) return
  Object.assign(entity.getComponent(Transform), worldTransformOf(entity))
  entity.removeComponent(Parent)
}
