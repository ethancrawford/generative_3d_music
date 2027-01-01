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
import { AssemblySystem } from "../assembly_system.js"
import { BehaviourSystem } from "../behaviour_system.js"
import { DespawnAnimationSystem } from "../despawn_animation_system.js"
import { AssemblyMembership } from "../../components/assembly_membership.js"
import { Behaviour } from "../../components/behaviour.js"
import { ObjectOwnership } from "../../components/object_ownership.js"
import { PrimitiveType } from "../../components/primitive_type.js"
import rules from "../../../domain/rules/default-rules.json"
import archetypes from "../../../domain/visual/archetype-definitions.json"
import blueprints from "../../../domain/visual/assembly/assembly-blueprints.json"
import objectDefinitions from "../../../domain/visual/object-library.json"

/** The shipped rules, archetypes and blueprints: real OSC messages in, entities out. */
let world, registry, send

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  const eventBus = new EventBus()
  world = new CoreWorld(new StateStore(), eventBus)
  const library = new ObjectLibrary()
  library.loadObjects(objectDefinitions)
  const director = new SceneDirector(eventBus, library)
  director.loadArchetypes(archetypes)
  registry = new AssemblyRegistry()
  registry.loadBlueprints(blueprints)
  new RulesEngine(eventBus, () => director.state.currentArchetype).loadRules(rules)
  world.addSystem(new DespawnAnimationSystem(world))
  world.addSystem(new BehaviourSystem(world))
  world.addSystem(new ProceduralGenerationSystem(
    world, eventBus, library, director, registry, new Map([["main", new THREE.Scene()]])
  ))
  world.addSystem(new AssemblySystem(world, eventBus, registry))

  const interpreter = new MetadataInterpreter(eventBus)
  send = (address, ...args) => interpreter.processMessage({ address, args })
})

const start = (archetype = "machine") => send("/macro/performance/start", 120, 42, archetype)
const loop = (id = "drums", type = "rhythmic") => send("/meso/loop/start", id, type, 0.8, "section")
const stop = (id = "drums", seconds = 2) => send("/meso/loop/stop", id, "gradual", seconds)
const bar = () => [1, 2, 3, 4].forEach(beat => send("/micro/beat/trigger", 0.8, beat, 1))
const hit = (id = "drums", name = "snare") => send("/micro/loop/hit", id, name, 0.9)
const run = (seconds) => { for (let i = 0; i < seconds * 20; i++) world.update(0.05) }
const all = (Component) => [...world.entities].filter(entity => entity.hasComponent(Component))
const partsOf = (ownerId) => all(AssemblyMembership)
  .filter(entity => entity.getComponent(ObjectOwnership).ownerId === ownerId).length
const behaviourOf = (ownerId) => all(Behaviour)
  .find(entity => entity.getComponent(ObjectOwnership).ownerId === ownerId).getComponent(Behaviour)

describe("the machine archetype", () => {
  it("starts a machine with a rhythmic loop, and nothing else", () => {
    start()
    loop()
    expect(partsOf("drums")).toBe(1)
    expect(all(PrimitiveType)).toHaveLength(1)
    loop("lead", "melodic")
    expect(all(PrimitiveType)).toHaveLength(1)
  })

  it("adds a part to every machine each bar, until they're complete", () => {
    start()
    loop("drums")
    bar()
    loop("hats")
    bar()
    expect([partsOf("drums"), partsOf("hats")]).toEqual([3, 2])
    for (let i = 0; i < 6; i++) bar()
    expect([partsOf("drums"), partsOf("hats")]).toEqual([5, 5])
  })

  it("adds a part to a loop's own machine on each of its hits", () => {
    start()
    loop("drums")
    loop("hats")
    hit("drums", "kick")
    hit("drums", "snare")
    expect([partsOf("drums"), partsOf("hats")]).toEqual([3, 1])
  })

  it("ignores hits that don't say which loop they're from", () => {
    start()
    loop()
    send("/micro/loop/hit")
    expect(partsOf("drums")).toBe(1)
  })

  it("gives each machine its own space, reusing it only once it's clear", () => {
    start()
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
    ids.forEach(id => loop(id))
    const places = [...registry.instances.values()].map(({ origin }) => origin)
    expect(places[0]).toEqual({ x: 0, y: 2, z: 0 })
    places.forEach((a, i) => places.slice(i + 1).forEach(b => {
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(11.9)
    }))

    stop("a", 1)
    loop("during")
    expect(registry.findInstances({ ownerId: "during" })[0].origin).not.toEqual(places[0])
    run(1.5)
    loop("after")
    expect(registry.findInstances({ ownerId: "after" })[0].origin).toEqual(places[0])
  })

  it("starts nothing from beats or hits alone", () => {
    start()
    bar()
    hit()
    expect(all(PrimitiveType)).toHaveLength(0)
  })

  it("has energy set the speed, easing into it", () => {
    start()
    loop()
    send("/macro/narrative/energy", 1)
    const behaviour = behaviourOf("drums")
    run(0.05)
    expect(behaviour._speedScale).toBeLessThan(1.2)
    run(5)
    expect(behaviour._speedScale).toBeCloseTo(2, 2)
    send("/macro/narrative/energy", 0)
    run(5)
    expect(behaviour._speedScale).toBeCloseTo(0.25, 2)
  })

  it("isn't slowed or sped up by messages about something else", () => {
    start()
    loop()
    send("/macro/narrative/energy", 1)
    send("/macro/narrative/tension", 0.9)
    expect(behaviourOf("drums").modulation).toEqual({ speedScale: 2 })
  })

  it("removes the machine with its loop, without adding parts as it goes", () => {
    start()
    loop()
    bar()
    stop("drums", 2)
    run(1)
    bar()
    run(1.5)
    expect(all(ObjectOwnership)).toHaveLength(0)
    expect(registry.instances.size).toBe(0)
    bar()
    expect(all(ObjectOwnership)).toHaveLength(0)
  })

  it("starts a new machine if the loop comes back while the old one is fading", () => {
    start()
    loop()
    bar()
    stop("drums", 2)
    run(1)
    loop()
    expect(partsOf("drums")).toBe(3) // two fading, one new
    run(1.5)
    expect(partsOf("drums")).toBe(1)
    bar()
    expect(partsOf("drums")).toBe(2)
  })
})

describe("rules and archetypes", () => {
  it("leave the other archetypes as they were", () => {
    start("geometric_void")
    loop()
    bar()
    expect(all(AssemblyMembership)).toHaveLength(0)
    expect(all(PrimitiveType)).toHaveLength(8) // 3 spheres and 5 cubes
  })

  it("only name archetypes that exist", () => {
    const names = archetypes.map(({ name }) => name)
    for (const rule of rules) {
      for (const name of rule.archetypes ?? []) expect(names, rule.id).toContain(name)
    }
  })
})

describe("targeting assemblies", () => {
  it("can be narrowed to one blueprint", () => {
    for (const blueprintId of ["a", "b"]) {
      registry.loadBlueprints([{ id: blueprintId, slots: [{ id: "x" }, { id: "y" }] }])
      registry.getOrCreateInstance(blueprintId, { ownerId: blueprintId })
    }
    expect(registry.findTargets({}).map(({ blueprintId }) => blueprintId)).toEqual(["a", "b"])
    expect(registry.findTargets({ blueprint: "b" }).map(({ blueprintId }) => blueprintId)).toEqual(["b"])
  })
})
