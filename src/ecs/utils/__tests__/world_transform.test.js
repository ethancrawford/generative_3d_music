import { describe, it, expect } from "vitest"
import { Object3D } from "three"
import { Entity } from "../../core/entity.js"
import { Parent } from "../../components/parent.js"
import { Transform } from "../../components/transform.js"
import { worldTransformOf, detachFromParent } from "../world_transform.js"

function entityAt ([x, y, z], [rx, ry, rz], scale, parent = null) {
  const transform = new Transform(x, y, z)
  transform.rotation = { x: rx, y: ry, z: rz }
  transform.scale = { x: scale, y: scale, z: scale }
  const entity = new Entity().addComponent(transform)
  return parent ? entity.addComponent(new Parent(parent)) : entity
}

/** The same thing built from Three.js objects, as an independent check. */
function matrixOf (...entities) {
  const objects = entities.map(entity => {
    const { position, rotation, scale } = entity.getComponent(Transform)
    const object = new Object3D()
    object.position.copy(position)
    object.rotation.set(rotation.x, rotation.y, rotation.z)
    object.scale.copy(scale)
    return object
  })
  objects.reduce((outer, inner) => outer.add(inner) && inner)
  objects[0].updateMatrixWorld()
  return objects.at(-1).matrixWorld.elements
}
function expectSameMatrix (actual, expected) {
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 6))
}

describe("worldTransformOf", () => {
  const grandparent = entityAt([1, 2, 3], [0.5, -1, 2], 2)
  const parent = entityAt([-4, 0, 1], [0, 2.5, 0.3], 0.5, grandparent)
  const child = entityAt([0.5, 7, -2], [1, 1, 1], 3, parent)

  it("is the entity's own Transform without a parent", () => {
    expect(worldTransformOf(grandparent)).toBe(grandparent.getComponent(Transform))
  })

  it("combines every level of parent", () => {
    const placed = new Entity().addComponent(Object.assign(new Transform(), worldTransformOf(child)))
    expectSameMatrix(matrixOf(placed), matrixOf(grandparent, parent, child))
  })

  it("is unchanged by detaching, and no longer follows the parent afterwards", () => {
    const expected = matrixOf(grandparent, parent, child)
    detachFromParent(child)
    parent.getComponent(Transform).position.x = 100
    expectSameMatrix(matrixOf(child), expected)
  })
})
