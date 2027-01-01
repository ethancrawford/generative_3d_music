import { Mesh, MeshLambertMaterial } from "three"
import { ThreeObject } from "../ecs/components/three_object.js"
import { ThreeMesh } from "../ecs/components/three_mesh.js"
import { Transform } from "../ecs/components/transform.js"
import { PartGeneratorRegistry } from "../domain/visual/procedural/PartGeneratorRegistry.js"
import { PRIMITIVE_TYPE_MAP } from "../state_store.js"
import { getConfig } from "../../config/default.js"

const partGenerators = new PartGeneratorRegistry()
const generatorNames = new Map(Object.entries(PRIMITIVE_TYPE_MAP).map(([name, type]) => [type, name]))

/**
 * A primitive's standard shape: its generator's, with every parameter at its default.
 * @param {number} type - one of PRIMITIVES; anything else gives a cube
 * @returns {{ geometry: THREE.BufferGeometry, snapPoints: Object[] }}
 */
function buildPrimitiveShape (type) {
  const generator = partGenerators.get(generatorNames.get(type) ?? "cube")
  const { geometry, points } = generator.build(generator.resolve({}))
  return { geometry, snapPoints: Object.values(points) }
}

/** The look all primitives share. Without a colour, they get the configured one or a random one. */
function createPrimitiveMaterial ({ color, ...materialArgs } = {}) {
  const { defaultColor, transparent, opacity } = getConfig("primitives.materials")
  return new MeshLambertMaterial({
    color: color ?? defaultColor ?? Math.floor(Math.random() * 0xFFFFFF),
    transparent,
    opacity,
    ...materialArgs
  })
}

/**
 * @param {Object} args
 * @param {THREE.BufferGeometry} args.geometry
 * @param {{ x: number, y: number, z: number }} args.position
 * @param {THREE.Material} [args.material] - instead of the usual look
 * @param {Object} [args.materialArgs] - changes to the usual look
 * @returns {THREE.Mesh}
 */
function createMesh ({ geometry, position: { x, y, z }, material, materialArgs }) {
  const mesh = new Mesh(geometry, material ?? createPrimitiveMaterial(materialArgs))
  mesh.position.set(x, y, z)
  return mesh
}

/**
 * Give an entity a mesh, and somewhere to be.
 * @param {Entity} entity
 * @param {Object} args - see createMesh()
 * @returns {Entity}
 */
function createComponentMesh (entity, args) {
  const threeMesh = new ThreeMesh()
  threeMesh.mesh = createMesh(args)
  threeMesh.mesh.userData.entityId = entity.id

  const threeObject = new ThreeObject()
  threeObject.object = threeMesh.mesh

  const { x, y, z } = args.position
  return entity
    .addComponent(new Transform(x, y, z))
    .addComponent(threeMesh)
    .addComponent(threeObject)
}

export { buildPrimitiveShape, createMesh, createComponentMesh }
