import { describe, it, expect, beforeEach, vi } from "vitest"
import * as THREE from "three"
import { CoreWorld } from "../../../../server/simulation/core_world.js"
import { EventBus } from "../../../event_bus.js"
import { StateStore } from "../../../state_store.js"
import { ObjectLibrary } from "../../../domain/visual/ObjectLibrary.js"
import { AssemblyRegistry } from "../../../domain/visual/assembly/AssemblyRegistry.js"
import { snapPointInWorld } from "../../../domain/visual/snapping/snapGeometry.js"
import { ProceduralGenerationSystem } from "../procedural_generation_system.js"
import { SnapPointSystem } from "../snap_point_system.js"
import { TransformSystem } from "../transform_system.js"
import { BehaviourSystem } from "../behaviour_system.js"
import { DespawnAnimationSystem } from "../despawn_animation_system.js"
import { SpawnAnimationSystem } from "../spawn_animation_system.js"
import { ThreeObjectCleanupSystem } from "../three_object_cleanup_system.js"
import { AssemblySystem } from "../assembly_system.js"
import { AssemblyMembership } from "../../components/assembly_membership.js"
import { Snappable } from "../../components/snappable.js"
import { ThreeMesh } from "../../components/three_mesh.js"
import { Transform } from "../../components/transform.js"

const snap = (role, position, normal, up) => ({ role, position, normal, up, type: "face" })
const model = (id, tag, snapPoints, extra = {}) => ({
  id,
  name: id,
  type: "model",
  category: "geometric",
  tags: [tag],
  model: { path: `/${id}.glb`, scale: 1 },
  boundingSize: [2, 2, 2],
  snapPoints,
  ...extra
})
const PARTS = [
  model("hub", "hub", [
    snap("mount", [1, 0, 0], [1, 0, 0], [0, 1, 0]),
    snap("mount", [-1, 0, 0], [-1, 0, 0], [0, 1, 0])
  ]),
  model("arm", "arm", [
    snap("base", [0, -1, 0], [0, -1, 0], [0, 0, 1]),
    snap("tip", [0.5, 1, 0], [0, 1, 0], [0, 0, 1])
  ], { model: { path: "/arm.glb", scale: 0.5 } }),
  // A primitive can author snap points too, which replace its built-in ones.
  {
    id: "claw",
    name: "claw",
    type: "primitive",
    category: "geometric",
    tags: ["claw"],
    geometry: { primitiveType: "cube" },
    defaultBehaviour: { type: "slow_rotate", params: { axis: "x", speed: 1 } },
    snapPoints: [snap("wrist", [0, 0, 1], [0, 0, 1])]
  }
]
const arm = (n) => ({ id: `arm_${n}`, acceptsTags: ["arm"], dependsOn: ["hub"], attachTo: "hub", attachSnapRole: "mount", ownSnapRole: "base" })
const MACHINE = {
  id: "machine",
  slots: [
    { id: "hub", acceptsTags: ["hub"] },
    arm(1),
    arm(2),
    { id: "claw", acceptsTags: ["claw"], dependsOn: ["arm_1"], attachTo: "arm_1", attachSnapRole: "tip", ownSnapRole: "wrist" }
  ]
}

let world, eventBus, scene, registry, system, library

function setup (parts = PARTS) {
  eventBus = new EventBus()
  world = new CoreWorld(new StateStore(), eventBus)
  scene = new THREE.Scene()
  const scenes = new Map([["main", scene]])
  library = new ObjectLibrary()
  library.loadObjects(parts)
  registry = new AssemblyRegistry()
  registry.loadBlueprints([MACHINE])

  const template = new THREE.Group()
  template.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
  const modelCache = { getOrLoad: async () => ({ scene: template }), getKnownBoundingSize: () => null }

  world.addSystem(new ThreeObjectCleanupSystem(world, scenes))
  world.addSystem(new DespawnAnimationSystem(world))
  world.addSystem(new BehaviourSystem(world))
  world.addSystem(new TransformSystem(world))
  world.addSystem(new SnapPointSystem(world, eventBus, scenes))
  system = world.addSystem(new ProceduralGenerationSystem(world, eventBus, library, null, registry, scenes, modelCache))
  world.addSystem(new SpawnAnimationSystem(world))
  world.addSystem(new AssemblySystem(world, eventBus, registry))
}

const execute = (type, params) => system._executeCommand({ type, params }, {})
const grow = (params) => execute("grow_assembly", { blueprintId: "machine", ownerId: "loop", origin: { x: 5, y: 1, z: -2 }, ...params })
const tick = (seconds = 0.016) => world.update(seconds)
const modelsLoaded = () => new Promise(resolve => setTimeout(resolve))
const parts = () => Object.fromEntries([...world.entities]
  .filter(e => e.hasComponent(AssemblyMembership))
  .map(e => [e.getComponent(AssemblyMembership).slotId, e]))

/** Every connection in the world: how far apart its two snap points are, and whether they face each other. */
function connections () {
  const found = []
  const byId = new Map([...world.entities].map(e => [e.id, e]))
  for (const entity of world.entities) {
    for (const own of entity.getComponent(Snappable)?.snapPoints ?? []) {
      if (!own.isConnected || own.connectedTo < entity.id) continue
      const other = byId.get(own.connectedTo)
      const theirs = other.getComponent(Snappable).snapPoints.find(s => s.connectedTo === entity.id)
      const a = snapPointInWorld(own, entity.getComponent(Transform))
      const b = snapPointInWorld(theirs, other.getComponent(Transform))
      found.push({ gap: a.position.distanceTo(b.position), facing: a.normal.dot(b.normal) })
    }
  }
  return found
}
function expectMachineJoined () {
  expect(connections()).toHaveLength(3)
  for (const { gap, facing } of connections()) {
    expect(gap).toBeLessThan(1e-6)
    expect(facing).toBeCloseTo(-1, 6)
  }
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  setup()
})

describe("grow_assembly", () => {
  it("builds the whole machine in one tick with every joint closed", () => {
    const complete = vi.fn()
    eventBus.subscribe("assembly:complete", complete)
    grow({ mode: "complete" })
    expect(Object.keys(parts()).sort()).toEqual(["arm_1", "arm_2", "claw", "hub"])
    expectMachineJoined()
    expect(complete).toHaveBeenCalledTimes(1)
  })

  it("builds it one part at a time, and joints stay closed as models load and time passes", async () => {
    for (let i = 0; i < 4; i++) {
      grow()
      expect(Object.keys(parts())).toHaveLength(i + 1)
      tick()
    }
    await modelsLoaded()
    for (let i = 0; i < 60; i++) tick()
    expectMachineJoined()
    expect(parts().arm_1.getComponent(ThreeMesh).mesh.isGroup).toBe(true)
  })

  it("scales the whole machine, keeping relative sizes and closed joints", async () => {
    registry.loadBlueprints([{ ...MACHINE, scale: 5 }])
    grow({ mode: "complete" })
    await modelsLoaded()
    tick()
    const { hub, arm_1: arm, claw } = parts()
    expect([hub, arm, claw].map(part => part.getComponent(ThreeMesh).mesh.scale.x)).toEqual([5, 2.5, 5])
    expectMachineJoined()
  })

  it("adds nothing, and says why, once complete", () => {
    grow({ mode: "complete" })
    const before = world.entities.size
    console.log.mockClear()
    grow()
    expect(world.entities.size).toBe(before)
    expect(console.log.mock.calls.flat().join(" ")).toMatch(/"machine" is already complete/)
  })

  it("gives each arm its own mount", () => {
    grow({ mode: "complete" })
    const { hub, arm_1: first, arm_2: second } = parts()
    expect(hub.getComponent(Snappable).snapPoints.map(s => s.connectedTo)).toEqual([first.id, second.id])
  })

  it("stops, leaving nothing behind, when no part fits", () => {
    setup(PARTS.filter(part => part.id !== "arm"))
    grow({ mode: "complete" })
    const before = world.entities.size
    grow()
    expect(Object.keys(parts())).toEqual(["hub"])
    expect(world.entities.size).toBe(before)
  })

  it("frees the mount when a part is removed, so it can be regrown", () => {
    grow({ mode: "complete" })
    world.removeEntity(parts().arm_2)
    expect(parts().hub.getComponent(Snappable).findFree("mount")).not.toBeNull()
    grow()
    expectMachineJoined()
  })
})

describe("snap points", () => {
  it("add no entities, and leave none behind when objects are removed", () => {
    const before = world.entities.size
    library.addObject({ id: "cube", name: "cube", type: "primitive", category: "geometric", tags: [], geometry: { primitiveType: "cube" } })
    execute("add_object", { objectType: "cube", ownerId: "x", quantity: 3 })
    expect(world.entities.size).toBe(before + 3)
    execute("remove_object", { ownerId: "x", duration: 0.01 })
    tick(0.02)
    expect(world.entities.size).toBe(before)
  })

  it("get markers when placed by hand, removed with the object", () => {
    world.initialiseEventListeners()
    eventBus.emit("objects:placement:cursor", { type: 0, args: { position: { x: 0, y: 0, z: 0 } } })
    const markers = () => scene.children.filter(child => child.userData.isSnapPointVisual)
    expect(markers()).toHaveLength(6)

    const [cube] = world.entities
    cube.getComponent(Transform).position.x = 7
    tick()
    expect(markers()[0].position.toArray()).toEqual([7, 1, 0])

    world.removeEntity(cube)
    expect(markers()).toHaveLength(0)
  })
})

describe("models", () => {
  it("fade independently of other copies, and fade out when removed", async () => {
    execute("add_object", { objectType: "hub", ownerId: "a" })
    execute("add_object", { objectType: "hub", ownerId: "b" })
    await modelsLoaded()
    for (let i = 0; i < 60; i++) tick()

    execute("remove_object", { ownerId: "a", duration: 1 })
    tick(0.5)
    const opacities = [...world.entities]
      .map(e => e.getComponent(ThreeMesh)?.mesh)
      .filter(mesh => mesh?.isGroup)
      .map(mesh => mesh.children[0].material.opacity)
    expect(opacities).toEqual([0.5, 1])
  })
})
