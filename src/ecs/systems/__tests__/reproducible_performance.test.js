import { describe, it, expect, beforeEach, vi } from "vitest"
import * as THREE from "three"
import { CoreWorld } from "../../../../server/simulation/core_world.js"
import { EventBus } from "../../../event_bus.js"
import { StateStore } from "../../../state_store.js"
import { MetadataInterpreter } from "../../../domain/music/MetadataInterpreter.js"
import { RulesEngine } from "../../../domain/rules/RulesEngine.js"
import { ObjectLibrary } from "../../../domain/visual/ObjectLibrary.js"
import { SceneDirector } from "../../../domain/visual/SceneDirector.js"
import { AssemblyRegistry } from "../../../domain/visual/assembly/AssemblyRegistry.js"
import { ProceduralGenerationSystem } from "../procedural_generation_system.js"
import { Behaviour } from "../../components/behaviour.js"
import { ObjectOwnership } from "../../components/object_ownership.js"
import { ThreeMesh } from "../../components/three_mesh.js"
import { Transform } from "../../components/transform.js"
import shippedLibrary from "../../../domain/visual/object-library.json"
import { LIBRARY } from "./fixtures/procedural_parts.js"

const ARCHETYPE = {
  name: "test",
  defaultPalette: ["#2d5016", "#4a7c59", "#6c8672", "#8fbc8f"],
  placementStyle: "scatter",
  placementParams: { radius: 12, minDistance: 2 }
}
/** Each type of loop adds its own objects, in its own arrangement. */
const RULES = [
  ["rhythmic", "cube_basic", "grid"],
  ["melodic", "torus_basic", "scatter"],
  ["harmonic", "sphere_basic", "wave"],
  ["ambient", "coil_pipe", "spiral"]
].map(([loopType, objectType, placement]) => ({
  id: loopType,
  name: loopType,
  enabled: true,
  trigger: { level: "meso", type: "loop_start" },
  conditions: [{ property: "loopType", operator: "equals", value: loopType }],
  actions: [{ type: "add_object", params: { objectType, quantity: 4, placement, ownerId: "{metadata.id}" } }]
}))

const RECOLOURED_MODEL = {
  id: "robot",
  name: "robot",
  type: "model",
  category: "geometric",
  tags: [],
  model: { path: "/robot.glb" },
  recolourable: true
}

/** A fresh session: real OSC messages in, entities out. */
function session (objects = LIBRARY) {
  const eventBus = new EventBus()
  const world = new CoreWorld(new StateStore(), eventBus)
  const library = new ObjectLibrary()
  library.loadObjects([...objects, RECOLOURED_MODEL])
  const director = new SceneDirector(eventBus, library)
  director.loadArchetypes([ARCHETYPE])
  const interpreter = new MetadataInterpreter(eventBus)
  new RulesEngine(eventBus, () => director.state.currentArchetype).loadRules(RULES)

  const template = new THREE.Group()
  template.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
  const modelCache = { getOrLoad: async () => ({ scene: template }), getKnownBoundingSize: () => null }
  const system = world.addSystem(new ProceduralGenerationSystem(
    world, eventBus, library, director, new AssemblyRegistry(), new Map([["main", new THREE.Scene()]]), modelCache
  ))

  const send = (address, ...args) => interpreter.processMessage({ address, args })
  return {
    start: seed => send("/macro/performance/start", 120, seed, ARCHETYPE.name),
    loop: (id, type = "melodic") => send("/meso/loop/start", id, type, 0.9, "section"),
    add: params => system._executeCommand({ type: "add_object", params: { ownerId: "x", ...params } }, {}),
    clear: () => world.entities.forEach(entity => world.removeEntity(entity)),
    objects: ownerId => [...world.entities]
      .filter(entity => !ownerId || entity.getComponent(ObjectOwnership)?.ownerId === ownerId)
      .map(entity => {
        const { mesh } = entity.getComponent(ThreeMesh)
        const { x, y, z } = entity.getComponent(Transform).position
        return {
          shape: mesh.geometry?.type,
          colour: (mesh.material ?? mesh.children[0].material).color.getHexString(),
          position: [x, y, z],
          phase: entity.getComponent(Behaviour)?._phase
        }
      })
  }
}

function perform (seed) {
  const performance = session()
  performance.start(seed)
  for (const type of ["rhythmic", "melodic", "harmonic", "ambient"]) performance.loop(type, type)
  performance.loop("melodic")
  return performance.objects()
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

describe("a performance's seed", () => {
  it("decides everything random about what its rules create", () => {
    const first = perform(42)
    expect(first).toHaveLength(20) // 4 for each of the 5 loops
    expect(perform(42)).toEqual(first)
    expect(perform(43)).not.toEqual(first)
  })

  // The shipped library too, so new objects are covered. It can hold anything: runs are only compared.
  // TODO: Revisit this test at some point. Does it really need to test both the fixture library and the real one?
  it.each([
    ["any kind of object", LIBRARY],
    ["anything in the shipped library", shippedLibrary]
  ])("leaves nothing to Math.random(), for %s", async (_, objects) => {
    const random = vi.spyOn(Math, "random")
    const objectsWhenRandomIs = async value => {
      random.mockReturnValue(value)
      const performance = session(objects)
      performance.start(42)
      for (const { id } of [...objects, RECOLOURED_MODEL]) {
        performance.add({ objectType: id, quantity: 3, placement: "scatter" })
      }
      const beforeModelsLoad = performance.objects()
      await new Promise(resolve => setTimeout(resolve))
      return [beforeModelsLoad, performance.objects()]
    }
    const first = await objectsWhenRandomIs(0.1)
    expect(await objectsWhenRandomIs(0.9)).toEqual(first)
    random.mockRestore()
  })

  it("varies objects within a batch, and from one batch to the next", () => {
    const performance = session()
    performance.start(42)
    performance.add({ objectType: "cube_basic", quantity: 5 })
    performance.add({ objectType: "cube_basic", quantity: 5 })
    const objects = performance.objects()
    expect(new Set(objects.map(({ position }) => position.join())).size).toBe(10)
    expect(new Set(objects.map(({ phase }) => phase)).size).toBe(10)
    expect(new Set(objects.map(({ colour }) => colour)).size).toBeGreaterThan(1)
  })

  it("gives a loop the same objects whatever other loops are playing", () => {
    const alone = session()
    alone.start(42)
    alone.loop("lead")
    const busy = session()
    busy.start(42)
    busy.loop("bass")
    busy.loop("lead")
    expect(alone.objects("lead").length).toBeGreaterThan(0)
    expect(busy.objects("lead")).toEqual(alone.objects("lead"))
  })
})

describe("ObjectLibrary.getRandom", () => {
  it("gives the same objects for the same seed", () => {
    const library = new ObjectLibrary()
    library.loadObjects(LIBRARY)
    const pick = seed => library.getRandom({}, 3, seed).map(({ id }) => id)
    expect(pick(5)).toEqual(pick(5))
    expect(new Set([1, 2, 3, 4, 5, 6].map(seed => pick(seed).join())).size).toBeGreaterThan(1)
  })
})
