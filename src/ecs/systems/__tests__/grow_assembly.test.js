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
import { Behaviour } from "../../components/behaviour.js"
import { ObjectOwnership } from "../../components/object_ownership.js"
import { OSCEmitter } from "../../components/osc_emitter.js"
import { OSCSystem } from "../osc_system.js"
import { worldTransformOf } from "../../utils/world_transform.js"
import { WorldState } from "../../../../server/simulation/world_state.js"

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
  {
    id: "claw",
    name: "claw",
    type: "procedural",
    category: "geometric",
    tags: ["claw"],
    generator: "cube",
    defaultBehaviour: { type: "slow_rotate", params: { axis: "x", speed: 1 } },
    snapPoints: [{ point: "front", role: "wrist" }]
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
      const a = snapPointInWorld(own, worldTransformOf(entity))
      const b = snapPointInWorld(theirs, worldTransformOf(other))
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

describe("moving an assembly as a whole", () => {
  const useBlueprint = (changes) => registry.loadBlueprints([{ ...MACHINE, ...changes }])
  const atOnce = { startsWhen: [], rampSeconds: 0 }
  const turning = { type: "slow_rotate", params: { axis: "y", speed: 1 }, ...atOnce }
  const root = () => [...world.entities].find(e => e.hasComponent(ObjectOwnership) && !e.hasComponent(ThreeMesh))
  const meshOf = (slot) => parts()[slot].getComponent(ThreeMesh).mesh

  /** As expectMachineJoined(), but from where the meshes actually are. */
  function expectMeshesJoined () {
    const inScene = (entity, snapPoint) => {
      const { mesh } = entity.getComponent(ThreeMesh)
      mesh.updateMatrixWorld()
      return snapPoint.position.clone().applyMatrix4(mesh.matrixWorld)
    }
    const byId = new Map([...world.entities].map(e => [e.id, e]))
    let joints = 0
    for (const entity of Object.values(parts())) {
      for (const own of entity.getComponent(Snappable).snapPoints.filter(s => s.isConnected)) {
        const other = byId.get(own.connectedTo)
        const theirs = other.getComponent(Snappable).snapPoints.find(s => s.connectedTo === entity.id)
        expect(inScene(entity, own).distanceTo(inScene(other, theirs))).toBeLessThan(1e-6)
        joints++
      }
    }
    expect(joints).toBe(6) // 3 joints, seen from both sides
  }

  it("starts where it's told to, whatever the scale", () => {
    useBlueprint({ scale: 5 })
    grow()
    tick()
    expect(meshOf("hub").position.toArray()).toEqual([5, 1, -2])
  })

  it("moves, turns and scales every part together", async () => {
    grow({ mode: "complete" })
    await modelsLoaded()
    Object.assign(root().getComponent(Transform), {
      position: { x: -3, y: 4, z: 9 }, rotation: { x: 0.4, y: 2, z: -1 }, scale: { x: 3, y: 3, z: 3 }
    })
    tick()
    expect(meshOf("hub").position.toArray()).toEqual([-3, 4, 9])
    expect(meshOf("arm_1").scale.x).toBeCloseTo(1.5)
    expectMeshesJoined()
  })

  for (const defaultBehaviour of [
    turning,
    { type: "float", params: { amplitude: 2, speed: 1 }, ...atOnce },
    { type: "pulse", params: { amplitude: 0.5, speed: 1 }, ...atOnce }
  ]) {
    it(`stays joined with the ${defaultBehaviour.type} behaviour, including parts added on the way`, async () => {
      useBlueprint({ scale: 2, defaultBehaviour })
      for (let i = 0; i < 4; i++) {
        grow()
        for (let j = 0; j < 20; j++) tick()
      }
      await modelsLoaded()
      const before = meshOf("arm_1").matrix.clone()
      tick(0.1)
      expectMeshesJoined()
      expect(meshOf("arm_1").matrix.equals(before)).toBe(false)
    })
  }

  it("turns about its first part", () => {
    useBlueprint({ defaultBehaviour: turning })
    grow({ mode: "complete" })
    tick(Math.PI / 2)
    expect(meshOf("hub").position.toArray()).toEqual([5, 1, -2])
    expect(meshOf("hub").rotation.y).toBeCloseTo(Math.PI / 2)
  })

  it("responds to commands that modify its owner's behaviour", () => {
    useBlueprint({ defaultBehaviour: turning })
    grow()
    execute("modify_object", { ownerId: "loop", property: "behaviour", value: { speed: 3 } })
    tick(0.5)
    expect(root().getComponent(Transform).rotation.y).toBeCloseTo(1.5)
  })

  it("takes its root with it when removed, and starts afresh if regrown", () => {
    useBlueprint({ defaultBehaviour: turning })
    const before = world.entities.size
    grow({ mode: "complete" })
    for (let i = 0; i < 10; i++) tick()
    execute("remove_object", { ownerId: "loop", duration: 0.01 })
    tick(0.02)
    expect(world.entities.size).toBe(before)

    grow({ mode: "complete" })
    expect(root().getComponent(Transform).rotation.y).toBe(0)
    expectMachineJoined()
  })

  it("keeps its root while any part is left", () => {
    grow({ mode: "complete" })
    world.removeEntity(parts().hub)
    expect(root()).toBeDefined()
  })

  it("lets falling parts drop straight down, by the same distance at any scale", () => {
    useBlueprint({ scale: 5 })
    grow({ mode: "complete" })
    root().getComponent(Transform).rotation.z = 1
    tick()
    const mesh = meshOf("arm_1")
    const start = mesh.position.clone()
    execute("remove_object", { ownerId: "loop", despawnStrategy: "fall", duration: 1 })
    tick(0.5)
    expect(mesh.position.x).toBeCloseTo(start.x)
    expect(mesh.position.y).toBeCloseTo(start.y - 1) // a quarter of 4 units, halfway through
    expect(mesh.position.z).toBeCloseTo(start.z)
  })

  it("reports where parts really are over OSC and in network state", () => {
    grow({ mode: "complete" })
    root().getComponent(Transform).rotation.y = 1
    tick()
    const { arm_1: part } = parts()
    const actual = meshOf("arm_1").position.toArray()

    const osc = new OSCSystem(world, eventBus)
    osc.ws?.close?.()
    osc.ws = { readyState: 1, send: vi.fn(), close: vi.fn() }
    osc.isConnected = true
    osc.sendOSCMessage(part, part.getComponent(OSCEmitter))
    const sent = JSON.parse(osc.ws.send.mock.calls[0][0]).args.slice(1, 4).map(({ value }) => value)
    osc.dispose()

    const { x, y, z } = WorldState.serializeEntity(part).position
    for (const reported of [sent, [x, y, z]]) {
      reported.forEach((value, axis) => expect(value).toBeCloseTo(actual[axis]))
    }
  })

  describe("starting and stopping", () => {
    const angle = () => root().getComponent(Transform).rotation.y
    /** How far it turns in the next tenth of a second; 0.1 is full speed. */
    const turnIn = () => {
      const before = angle()
      tick(0.1)
      return angle() - before
    }
    const settle = (seconds = 2) => { for (let i = 0; i < seconds * 10; i++) tick(0.1) }
    const use = (settings) => useBlueprint({
      defaultBehaviour: { type: "slow_rotate", params: { axis: "y", speed: 1 }, ...settings }
    })

    it("waits for every slot by default", () => {
      use({})
      for (let i = 0; i < 3; i++) {
        grow()
        expect(turnIn()).toBe(0)
      }
      grow()
      expect(turnIn()).toBeGreaterThan(0)
    })

    it("starts once the slots it depends on are filled, before the rest", () => {
      use({ startsWhen: ["hub", "arm_1"] })
      grow()
      expect(turnIn()).toBe(0)
      grow()
      expect(turnIn()).toBeGreaterThan(0)
      expect(Object.keys(parts())).toHaveLength(2)
    })

    it("speeds up gradually to full speed", () => {
      use({ startsWhen: [], rampSeconds: 1 })
      grow()
      const steps = Array.from({ length: 12 }, turnIn)
      for (let i = 1; i < 10; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1])
      expect(steps[0]).toBeLessThan(0.01)
      expect(steps.at(-1)).toBeCloseTo(0.1)
    })

    it("winds down when a part it depends on goes, holds still, and starts again when it's back", () => {
      use({ startsWhen: ["arm_2"] })
      grow({ mode: "complete" })
      settle()
      expect(turnIn()).toBeCloseTo(0.1)

      world.removeEntity(parts().arm_2)
      const slowing = turnIn()
      expect(slowing).toBeGreaterThan(0)
      expect(slowing).toBeLessThan(0.1)
      settle()
      expect(turnIn()).toBeCloseTo(0)
      expect(angle()).toBeGreaterThan(0) // stops where it is, rather than turning back

      grow()
      settle()
      expect(turnIn()).toBeCloseTo(0.1)
      expectMeshesJoined()
    })

    it("keeps going when a part it doesn't depend on is removed", () => {
      use({ startsWhen: ["hub"] })
      grow({ mode: "complete" })
      settle()
      world.removeEntity(parts().claw)
      settle()
      expect(turnIn()).toBeCloseTo(0.1)
    })

    for (const [type, read, rest] of [["float", t => t.position.y, 1], ["pulse", t => t.scale.x, 1]]) {
      it(`settles back to where it was when a ${type} stops`, () => {
        useBlueprint({ defaultBehaviour: { type, params: { amplitude: 0.5, speed: 0.3 }, startsWhen: ["claw"] } })
        grow({ mode: "complete" })
        settle(3)
        const now = () => read(root().getComponent(Transform))
        expect(Math.abs(now() - rest)).toBeGreaterThan(0.01)
        world.removeEntity(parts().claw)
        settle(2.1)
        expect(now()).toBeCloseTo(rest)
      })
    }

    it("reports slots that don't exist, as it could never start", () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {})
      use({ startsWhen: ["hub", "enigne"] })
      expect(error.mock.calls.flat(2).join()).toMatch(/"machine" will never start.*enigne/)
      error.mockRestore()
    })
  })

  it("leaves parts without their own behaviour", () => {
    grow({ mode: "complete" })
    expect(Object.values(parts()).some(part => part.hasComponent(Behaviour))).toBe(false)
  })
})

describe("snap points", () => {
  it("add no entities, and leave none behind when objects are removed", () => {
    const before = world.entities.size
    library.addObject({ id: "cube", name: "cube", type: "procedural", category: "geometric", tags: [], generator: "cube" })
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
