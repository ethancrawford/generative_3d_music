import { describe, it, expect, beforeEach, vi } from "vitest"
import * as THREE from "three"
import { CoreWorld } from "../../../../server/simulation/core_world.js"
import { EventBus } from "../../../event_bus.js"
import { StateStore } from "../../../state_store.js"
import { MetadataInterpreter } from "../../../domain/music/MetadataInterpreter.js"
import { ObjectLibrary } from "../../../domain/visual/ObjectLibrary.js"
import { SceneDirector } from "../../../domain/visual/SceneDirector.js"
import { AssemblyRegistry } from "../../../domain/visual/assembly/AssemblyRegistry.js"
import { snapPointInWorld } from "../../../domain/visual/snapping/snapGeometry.js"
import { ProceduralGenerationSystem } from "../procedural_generation_system.js"
import { AssemblySystem } from "../assembly_system.js"
import { SnapPointSystem } from "../snap_point_system.js"
import { SpawnAnimationSystem } from "../spawn_animation_system.js"
import { ThreeObjectCleanupSystem } from "../three_object_cleanup_system.js"
import { TransformSystem } from "../transform_system.js"
import { PRIMITIVE_TYPE_MAP } from "../../../state_store.js"
import { AssemblyMembership } from "../../components/assembly_membership.js"
import { Behaviour } from "../../components/behaviour.js"
import { PrimitiveType } from "../../components/primitive_type.js"
import { ProceduralShape } from "../../components/procedural_shape.js"
import { Snappable } from "../../components/snappable.js"
import { SpawnAnimation } from "../../components/spawn_animation.js"
import { ThreeMesh } from "../../components/three_mesh.js"
import { Transform } from "../../components/transform.js"
import { worldTransformOf } from "../../utils/world_transform.js"
import objectDefinitions from "../../../domain/visual/object-library.json"
import blueprints from "../../../domain/visual/assembly/assembly-blueprints.json"

let world, registry, system, interpreter, director

function setup () {
  const eventBus = new EventBus()
  world = new CoreWorld(new StateStore(), eventBus)
  const scenes = new Map([["main", new THREE.Scene()]])
  const library = new ObjectLibrary()
  library.loadObjects(objectDefinitions)
  registry = new AssemblyRegistry()
  registry.loadBlueprints(blueprints)
  director = new SceneDirector(eventBus, library)
  interpreter = new MetadataInterpreter(eventBus)
  world.addSystem(new ThreeObjectCleanupSystem(world, scenes))
  world.addSystem(new TransformSystem(world))
  world.addSystem(new SnapPointSystem(world, eventBus, scenes))
  system = world.addSystem(new ProceduralGenerationSystem(world, eventBus, library, director, registry, scenes))
  world.addSystem(new SpawnAnimationSystem(world))
  world.addSystem(new AssemblySystem(world, eventBus, registry))
}

const start = (...args) => interpreter.processMessage({ address: "/macro/performance/start", args: [120, ...args] })
const grow = params => system._executeCommand(
  { type: "grow_assembly", params: { blueprintId: "pipework", ownerId: "loop", mode: "complete", ...params } }, {}
)
const parts = () => Object.fromEntries([...world.entities]
  .filter(e => e.hasComponent(AssemblyMembership))
  .map(e => [e.getComponent(AssemblyMembership).slotId, e]))
const describePart = entity => {
  const { params, generator } = entity.getComponent(ProceduralShape)
  const { position, rotation, scale } = entity.getComponent(Transform)
  return { generator, params, position, rotation, scale }
}
const machine = () => Object.fromEntries(
  Object.entries(parts()).map(([slot, entity]) => [slot, describePart(entity)]).sort()
)
/** What a machine looks like when grown in a fresh session. */
const machineFrom = (seed, params) => {
  setup()
  start(seed)
  grow(params)
  return machine()
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  setup()
})

describe("procedural assembly parts", () => {
  it("join up exactly, whatever shape they turn out", () => {
    for (let seed = 0; seed < 100; seed++) {
      machineFrom(seed)
      const byId = new Map([...world.entities].map(e => [e.id, e]))
      let joints = 0
      for (const entity of byId.values()) {
        for (const own of (entity.getComponent(Snappable)?.snapPoints ?? []).filter(s => s.isConnected)) {
          const other = byId.get(own.connectedTo)
          const theirs = other.getComponent(Snappable).snapPoints.find(s => s.connectedTo === entity.id)
          const a = snapPointInWorld(own, worldTransformOf(entity))
          const b = snapPointInWorld(theirs, worldTransformOf(other))
          expect(a.position.distanceTo(b.position)).toBeLessThan(1e-6)
          expect(a.normal.dot(b.normal)).toBeCloseTo(-1, 6)
          joints++
        }
      }
      expect(joints).toBe(8) // 4 joints, seen from both sides
    }
  })

  it("use a slot's params instead of the library entry's", () => {
    for (let seed = 0; seed < 20; seed++) {
      const { boiler, valve, condenser, coil_left: coil } = machineFrom(seed)
      expect(boiler.params.width).toBeGreaterThanOrEqual(0.5)
      expect(valve.params.width).toBeLessThanOrEqual(0.3)
      expect(condenser.params.turns).toBeGreaterThanOrEqual(6)
      expect(condenser.params.tubeRadius).toBeLessThanOrEqual(0.045) // not overridden
      expect(coil.params.turns).toBeLessThanOrEqual(6)
    }
  })

  it("ignore bad slot params, and say so", () => {
    registry.loadBlueprints([{
      id: "typo", slots: [{ id: "a", acceptsTags: ["pipe"], params: { trns: 9, pitch: 900, turns: 2 } }]
    }])
    grow({ blueprintId: "typo" })
    const { params } = machine().a
    expect(params.turns).toBe(2)
    expect(params.pitch).toBeLessThanOrEqual(0.16)
    expect(console.warn.mock.calls.flat(2).join()).toMatch(/unknown parameter "trns".*"pitch" must be between/)
  })

  it("fade in, and free their geometry when removed", () => {
    grow()
    const { mesh } = parts().coil_left.getComponent(ThreeMesh)
    world.update(0.3)
    expect(mesh.material.opacity).toBeCloseTo(0.5)
    const disposed = vi.fn()
    mesh.geometry.addEventListener("dispose", disposed)
    world.removeEntity(parts().coil_left)
    expect(disposed).toHaveBeenCalledTimes(1)
  })
})

describe("primitives", () => {
  const add = params => {
    system._executeCommand({ type: "add_object", params }, {})
    return [...world.entities].at(-1)
  }

  it("look and behave like primitives, and appear at once", () => {
    const cube = add({ objectType: "cube_basic" })
    const { material } = cube.getComponent(ThreeMesh).mesh
    expect(material.type).toBe("MeshLambertMaterial")
    expect(material.opacity).toBe(0.8)
    expect(cube.hasComponent(SpawnAnimation)).toBe(false)
    expect(cube.hasComponent(Behaviour)).toBe(true)
  })

  it("are recorded as the primitive they are", () => {
    for (const [name, type] of Object.entries(PRIMITIVE_TYPE_MAP)) {
      expect(add({ objectType: `${name}_basic` }).getComponent(PrimitiveType).type).toBe(type)
    }
  })

  it("are the same shape placed by hand as from the library", () => {
    for (const [name, type] of Object.entries(PRIMITIVE_TYPE_MAP)) {
      const byHand = world.createObject({ type, args: { position: { x: 0, y: 0, z: 0 } } })
      const fromLibrary = add({ objectType: `${name}_basic` })
      const [a, b] = [byHand, fromLibrary].map(entity => entity.getComponent(ThreeMesh).mesh.geometry)
      expect(a.attributes.position.array).toEqual(b.attributes.position.array)
      const [c, d] = [byHand, fromLibrary].map(entity => entity.getComponent(Snappable).snapPoints)
      expect(c.map(({ position }) => position)).toEqual(d.map(({ position }) => position))
    }
  })

  it("can be assembly parts, shaped by their slot", () => {
    registry.loadBlueprints([{
      id: "rocket",
      slots: [
        { id: "body", acceptsTags: ["structural"], params: { height: [3, 6], segments: 6 } },
        {
          id: "nose",
          acceptsTags: ["ancient"],
          params: { segments: 6 },
          dependsOn: ["body"],
          attachTo: "body",
          attachSnapRole: "top",
          ownSnapRole: "base"
        }
      ]
    }])
    grow({ blueprintId: "rocket" })
    const { body, nose } = parts()
    const { height } = body.getComponent(ProceduralShape).params
    expect(height).toBeGreaterThanOrEqual(3)
    // The cone's centre is 1 above its base
    expect(nose.getComponent(Transform).position.y).toBeCloseTo(height / 2 + 1, 6)
    expect(nose.hasComponent(Behaviour)).toBe(false)
  })
})

describe("seeds", () => {
  it("give the same machine from the same performance seed, and another from a different one", () => {
    const first = machineFrom(42)
    expect(machineFrom(42)).toEqual(first)
    expect(machineFrom(43)).not.toEqual(first)
  })

  it("don't depend on growing it in one go, or on what else is growing", () => {
    const first = machineFrom(42)
    setup()
    start(42)
    grow({ ownerId: "someone_else" })
    world.entities.forEach(entity => world.removeEntity(entity))
    for (let i = 0; i < 5; i++) grow({ mode: "step" })
    expect(machine()).toEqual(first)
  })

  it("give each owner their own machine", () => {
    expect(machineFrom(42, { ownerId: "bass" })).not.toEqual(machineFrom(42, { ownerId: "drums" }))
  })

  it("bring back the same part when one is removed and regrown", () => {
    grow()
    const before = describePart(parts().condenser)
    world.removeEntity(parts().condenser)
    grow()
    expect(describePart(parts().condenser)).toEqual(before)
  })

  it("can be given for one machine, whatever the performance's seed", () => {
    expect(machineFrom(1, { seed: 7 })).toEqual(machineFrom(2, { seed: 7 }))
  })

  it("repeat in order for things without an owner, when a performance is replayed", () => {
    const add = () => {
      system._executeCommand({ type: "add_object", params: { objectType: "coil_pipe", quantity: 3 } }, {})
      const shapes = [...world.entities].map(e => e.getComponent(ProceduralShape).params)
      world.entities.forEach(entity => world.removeEntity(entity))
      return shapes
    }
    start(42)
    const first = add()
    expect(new Set(first.map(({ turns }) => turns)).size).toBe(3)
    expect(add()).not.toEqual(first)
    start(42)
    expect(add()).toEqual(first)
  })

  it("are made up, and reported, when a performance doesn't send one", () => {
    start()
    expect(director.getState().seed).toEqual(expect.any(Number))
  })
})
