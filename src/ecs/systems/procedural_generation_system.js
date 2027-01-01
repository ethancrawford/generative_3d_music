import debug from "debug"
import { DoubleSide, MeshStandardMaterial, Vector3 } from "three"
import { System } from "../core/system.js"
import { PlacementRegistry } from "../../domain/visual/placement/PlacementRegistry.js"
import { ObjectOwnership } from "../components/object_ownership.js"
import { PrimitiveType } from "../components/primitive_type.js"
import { PRIMITIVES, PRIMITIVE_TYPE_MAP } from "../../state_store.js"
import { Behaviour } from "../components/behaviour.js"
import { DespawnAnimation } from "../components/despawn_animation.js"
import { ThreeMesh } from "../components/three_mesh.js"
import { AssemblyMembership } from "../components/assembly_membership.js"
import { Snappable } from "../components/snappable.js"
import { snapPointInWorld, placementOnto } from "../../domain/visual/snapping/snapGeometry.js"
import { ThreeObject } from "../components/three_object.js"
import { SceneAssignment } from "../components/scene_assignment.js"
import { Transform } from "../components/transform.js"
import { SpawnAnimation } from "../components/spawn_animation.js"
import { ProceduralShape } from "../components/procedural_shape.js"
import { Parent } from "../components/parent.js"
import { getConfig } from "../../../config/default.js"
import { deriveSeed, seededPick, seededRandom } from "../../utils/seeded_random.js"

const log = debug("app:procGenSystem")
log.log = console.log.bind(console)
log.enabled = true
/**
 * System that executes visual commands from the rules engine
 */
export class ProceduralGenerationSystem extends System {
  /**
   * @param {World} world
   * @param {EventBus} eventBus
   * @param {ObjectLibrary} objectLibrary
   */
  constructor (world, eventBus, objectLibrary, sceneDirector = null, assemblyRegistry = null, sceneCollection = null, modelCache = null) {
    super(world)
    this.eventBus = eventBus
    this.objectLibrary = objectLibrary
    this.sceneDirector = sceneDirector
    this.assemblyRegistry = assemblyRegistry
    this.sceneCollection = sceneCollection
    this.modelCache = modelCache
    this.placementRegistry = new PlacementRegistry()
    this.seedCounts = new Map() // see _nextSeed()

    // Statistics
    this.stats = {
      commandsProcessed: 0,
      objectsCreated: 0,
      objectsRemoved: 0,
      errors: 0
    }
    this._setupListeners()
  }

  static get runOn () {
    return ["client", "server"]
  }

  update (deltaTime) {
    // SceneDirector.update() is now driven by SceneDirectorSystem.
    // ProceduralGenerationSystem responds to 'rules:commands:generated' events only.
  }

  /**
   * Setup event listeners
   * @private
   */
  _setupListeners () {
    // Listen for commands from rules engine
    this.unsubscribe = this.eventBus.subscribe(
      "rules:commands:generated",
      this._handleCommands.bind(this)
    )
    // Count from the start again, so a replayed performance gets the same seeds
    this.unsubscribePerformanceStart = this.eventBus.subscribe(
      "music:macro:performance_start",
      () => this.seedCounts.clear()
    )
  }

  /**
   * Handle commands from rules engine
   * @param {Object} data
   * @param {Object} data.metadata - Original metadata
   * @param {VisualCommand[]} data.commands - Generated commands
   * @private
   */
  _handleCommands ({ metadata, commands }) {
    if (import.meta.env?.DEV) {
      console.log(
        `%c[ProceduralGen]%c Processing ${commands.length} command(s)`,
        "background: #00897b; color: white; padding: 2px 6px; border-radius: 3px;",
        "color: #26a69a;"
      )
    }

    commands.forEach(command => {
      try {
        this.stats.commandsProcessed++
        this._executeCommand(command, metadata)
      } catch (error) {
        this.stats.errors++
        console.error("[ProceduralGenerationSystem] Error executing command:", error)
      }
    })
  }

  /**
   * Execute a single command
   * @param {VisualCommand} command
   * @param {Object} metadata - Context metadata
   * @private
   */
  _executeCommand (command, metadata) {
    switch (command.type) {
      case "add_object":
        this._executeAddObject(command.params, metadata)
        break

      case "remove_object":
        this._executeRemoveObject(command.params, metadata)
        break

      case "modify_scene":
        this._executeModifyScene(command.params, metadata)
        break

      case "change_archetype":
        this._executeChangeArchetype(command.params, metadata)
        break

      case "modify_camera":
        this._executeModifyCamera(command.params, metadata)
        break

      case "modify_object":
        this._executeModifyObject(command.params, metadata)
        break

      case "grow_assembly":
        this._executeGrowAssembly(command.params, metadata)
        break

      default:
        console.warn(`[ProceduralGenerationSystem] Unknown command type: ${command.type}`)
    }
  }

  /**
   * Execute add_object command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeAddObject (params, metadata) {
    const {
      objectType,
      quantity = 1,
      ownerId = null,
      persistence = "section"
    } = params
    let {
      placement = "scatter",
      region = {}
    } = params

    if (this.sceneDirector) {
      const modifiedParams = this.sceneDirector.applyArchetypeModifiers(objectType, {
        placement,
        region
      })
      placement = modifiedParams.placement
      region = modifiedParams.region
    }

    // Get object metadata from library
    const objectMetadata = this.objectLibrary.getObject(objectType)

    if (!objectMetadata) {
      console.warn(`[ProceduralGenerationSystem] Unknown object type: ${objectType}`)
      return
    }

    if (this.sceneDirector) {
      const currentArchetype = this.sceneDirector.getCurrentArchetype()
      if (currentArchetype) {
        const score = currentArchetype.scoreObject(objectMetadata)
        if (score < 0.3) {
          if (import.meta.env?.DEV) {
            console.warn(
              `[ProceduralGen] Object ${objectType} has low archetype fit (${score.toFixed(2)}), spawning anyway`
            )
          }
        }
      }
    }

    // Everything random about these objects follows from this
    const seed = this._nextSeed(ownerId, objectType)

    // Generate positions using placement algorithm
    const positions = this.placementRegistry.execute(placement, {
      quantity,
      region,
      seed: deriveSeed(seed, "placement")
    })

    let palette = null
    if (this.sceneDirector && objectMetadata.colorMode === "palette") {
      palette = this.sceneDirector.getCurrentPalette()
    }
    // Create objects at each position
    positions.forEach((position, index) => {
      try {
        const objectSeed = deriveSeed(seed, index)
        const entity = this._createObjectEntity(
          objectMetadata, position, ownerId, persistence, palette, { seed: objectSeed }
        )

        if (entity) {
          this.stats.objectsCreated++

          // Only free-standing objects get their default behaviour. Behaviours
          // set position and rotation outright, so on an assembly part they
          // would pull it off the part it's attached to. Assemblies have a
          // behaviour of their own, which moves them whole.
          if (objectMetadata.type === "procedural" && objectMetadata.defaultBehaviour) {
            const { type, params } = objectMetadata.defaultBehaviour
            const phase = seededRandom(objectSeed, "phase") * Math.PI * 2
            entity.addComponent(new Behaviour(type, params, phase))
          }

          if (import.meta.env?.DEV) {
            console.log(
              `[ProceduralGen] Created ${objectMetadata.name} at`,
              `(${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)})`,
              ownerId ? `owned by ${ownerId}` : "",
              palette ? "with palette colors" : ""
            )
          }
        }
      } catch (error) {
        console.error("[ProceduralGenerationSystem] Error creating object:", error)
        this.stats.errors++
      }
    })
  }

  /**
   * Create an object entity
   * @param {Object} objectMetadata
   * @param {THREE.Vector3} position
   * @param {string} ownerId
   * @param {string} persistence
   * @param {string[]|null} palette
   * @param {Object} variation
   * @param {number} variation.seed - decides its random choices
   * @param {Object} [variation.overrides] - for procedural objects, used instead of the
   *   library entry's `params`
   * @returns {Entity}
   * @private
   */
  _createObjectEntity (objectMetadata, position, ownerId, persistence, palette, { seed, overrides }) {
    if (objectMetadata.type === "model") {
      return this._createModelEntity(objectMetadata, position, ownerId, persistence, palette, seed)
    } else if (objectMetadata.type === "procedural") {
      return this._createProceduralEntity(objectMetadata, position, ownerId, persistence, palette, { seed, overrides })
    }

    return null
  }

  /** @private */
  _choosePrimitiveColour (objectMetadata, palette, seed) {
    if (palette?.length > 0 && objectMetadata.colorMode === "palette") return seededPick(palette, seed, "colour")
    if (objectMetadata.colorMode === "fixed" && objectMetadata.fixedColor) return objectMetadata.fixedColor
    return this._defaultPrimitiveColour(seed)
  }

  /** As createObject() does, but repeatable: the configured colour, or any at all. */
  _defaultPrimitiveColour (seed) {
    return getConfig("primitives.materials.defaultColor") ?? Math.floor(seededRandom(seed, "colour") * 0xFFFFFF)
  }

  /**
   * Creates an entity whose geometry is made to order by a part generator.
   * Its shape is settled here and doesn't change afterwards.
   * @private
   */
  _createProceduralEntity (objectMetadata, position, ownerId, persistence, palette, { seed, overrides = {} }) {
    const generator = this.objectLibrary.partGenerators.get(objectMetadata.generator)

    const problems = generator.findProblems(overrides)
    if (Object.keys(problems).length > 0) {
      console.warn(
        `[ProceduralGen] Ignoring some params given for "${objectMetadata.id}":`, Object.values(problems)
      )
    }
    const { geometry, snapPoints, params } = generator.generate(objectMetadata, {
      seed,
      overrides: Object.fromEntries(Object.entries(overrides).filter(([name]) => !problems[name]))
    })

    const entity = this.world.createObject({
      // Shapes that aren't primitives still need to be known as one, as models are
      type: PRIMITIVE_TYPE_MAP[objectMetadata.generator] ?? PRIMITIVE_TYPE_MAP.cube,
      args: {
        position,
        geometry,
        snapPoints,
        ...(objectMetadata.material
          ? { material: this._createProceduralMaterial(objectMetadata, palette, seed) }
          : { materialArgs: { color: this._choosePrimitiveColour(objectMetadata, palette, seed) } })
      }
    })
    if (objectMetadata.material) entity.addComponent(new SpawnAnimation("fade_in", 0.6))

    const scale = objectMetadata.spawning?.defaultScale ?? 1
    entity.getComponent(Transform).scale = { x: scale, y: scale, z: scale }

    if (ownerId || persistence !== "section") {
      entity.addComponent(new ObjectOwnership(ownerId, persistence))
    }
    return entity.addComponent(new ProceduralShape(objectMetadata.generator, seed, params))
  }

  /** Starts invisible, to be faded in. Double-sided because pipes are open at the ends. */
  _createProceduralMaterial (objectMetadata, palette, seed) {
    const material = new MeshStandardMaterial({
      ...objectMetadata.material, side: DoubleSide, transparent: true, opacity: 0
    })
    if (objectMetadata.recolourable && palette?.length > 0) {
      material.color.set(seededPick(palette, seed, "colour"))
    }
    return material
  }

  /**
   * A seed for the next thing made under these keys, derived from the
   * performance's seed: the same for the same things in the same performance.
   * @param {...(string|null)} keys
   * @returns {number}
   * @private
   */
  _nextSeed (...keys) {
    const key = JSON.stringify(keys)
    const count = this.seedCounts.get(key) ?? 0
    this.seedCounts.set(key, count + 1)
    return deriveSeed(this._performanceSeed(), ...keys, count)
  }

  _performanceSeed () {
    return this.sceneDirector?.state.seed ?? 0
  }

  /**
   * Spawns a model-backed entity. Returns a placeholder entity immediately
   * (an ordinary primitive sized to best-effort match the model's known
   * bounding size) and asynchronously swaps in the real model mesh once
   * it has loaded.
   *
   * Only the mesh is a placeholder: the entity has the model's own snap points
   * and final scale from the start, so other parts can attach to it at once.
   */
  _createModelEntity (objectMetadata, position, ownerId, persistence, palette, seed) {
    if (!this.modelCache || !this.sceneCollection) {
      console.warn("[ProceduralGen] Cannot spawn model - ModelCache/sceneCollection not configured")
      return null
    }

    const placeholderEntity = this._spawnPlaceholder(objectMetadata, position, ownerId, persistence, seed)
    if (!placeholderEntity) return null

    const { model, boundingSize: authoredBoundingSize } = objectMetadata
    this.modelCache.getOrLoad(model.path, authoredBoundingSize)
      .then(({ scene }) => {
        // Entity may have been despawned/removed while the model was loading
        if (!this.world.entities.has(placeholderEntity)) return
        this._swapPlaceholderForModel(placeholderEntity, scene, objectMetadata, palette, seed)
      })
      .catch(err => {
        console.error(`[ProceduralGen] Failed to load model "${model.path}":`, err)
      })

    return placeholderEntity
  }

  _spawnPlaceholder (objectMetadata, position, ownerId, persistence, seed) {
    const placeholderTypeName = objectMetadata.placeholderPrimitive || "sphere"
    const primitiveType = PRIMITIVE_TYPE_MAP[placeholderTypeName]
    if (primitiveType === undefined) {
      console.warn(`[ProceduralGen] Unknown placeholderPrimitive "${placeholderTypeName}"`)
      return null
    }

    const entity = this.world.createObject({
      type: primitiveType,
      args: {
        position,
        snapPoints: objectMetadata.snapPoints ?? [],
        materialArgs: { color: this._defaultPrimitiveColour(seed) }
      }
    })
    // Uniform, since there's no per-axis authored scale concept.
    const scale = objectMetadata.model.scale ?? objectMetadata.spawning?.defaultScale ?? 1
    entity.getComponent(Transform).scale = { x: scale, y: scale, z: scale }
    entity.getComponent(ThreeMesh).mesh.userData.isPlaceholder = true

    if (ownerId || persistence !== "section") {
      entity.addComponent(new ObjectOwnership(ownerId, persistence))
    }

    const boundingSize = objectMetadata.boundingSize
      || this.modelCache.getKnownBoundingSize(objectMetadata.model.path)?.toArray()

    if (boundingSize) {
      this._sizePlaceholder(entity, boundingSize)
    }
    // else: no size estimate available yet - placeholder spawns at default
    // scale. Accepted edge case; only affects a model's very first
    // appearance before it (or the offline script) has measured it.

    return entity
  }

  /**
   * Resizes the placeholder's geometry, not its Transform: the Transform's
   * scale is the model's, and snap points are positioned with it.
   * @private
   */
  _sizePlaceholder (entity, boundingSize) {
    const { geometry } = entity.getComponent(ThreeMesh).mesh
    geometry.computeBoundingBox()
    const { x, y, z } = geometry.boundingBox.getSize(new Vector3())
    geometry.scale(boundingSize[0] / x, boundingSize[1] / y, boundingSize[2] / z)
  }

  /**
  * Swaps a placeholder's mesh for the real, now-loaded model, on the
  * same entity - so Transform, AssemblyMembership, ObjectOwnership etc.
  * all carry over untouched. The model fades in via SpawnAnimation.
  * @private
  */
  _swapPlaceholderForModel (entity, templateScene, objectMetadata, palette, seed) {
    const threeMesh = entity.getComponent(ThreeMesh)
    const threeObject = entity.getComponent(ThreeObject)
    const sceneAssignment = entity.getComponent(SceneAssignment)
    const oldMesh = threeMesh.mesh

    const clone = templateScene.clone(true)
    clone.userData.entityId = entity.id
    clone.traverse(child => {
      if (!child.isMesh) return
      child.userData.entityId = entity.id

      // Object3D.clone() shares materials with the template, so without this
      // fading or recolouring one copy would affect every other.
      child.material = Array.isArray(child.material)
        ? child.material.map(mat => mat.clone())
        : child.material.clone()

      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach(mat => {
        if (!mat) return
        mat.transparent = true
        mat.opacity = 0
      })
    })

    // Palette recolouring only applies when a model explicitly opts in,
    // since blindly overwriting every material risks destroying authored
    // detail (emissive panels, glass, etc.) on more complex meshes.
    if (objectMetadata.recolourable && palette && palette.length > 0) {
      const color = seededPick(palette, seed, "colour")
      clone.traverse(child => {
        if (!child.isMesh || !child.material) return
        const materials = Array.isArray(child.material) ? child.material : [child.material]
        materials.forEach(mat => { if (mat.color) mat.color.set(color) })
      })
    }

    sceneAssignment.sceneIds.forEach(sceneId => {
      const scene = this.sceneCollection.get(sceneId)
      if (!scene) return
      scene.remove(oldMesh)
      scene.add(clone)
    })

    threeMesh.mesh = clone
    if (threeObject) threeObject.object = clone

    entity.addComponent(new SpawnAnimation("fade_in", 0.6))

    // The placeholder was never fully despawned - it's simply discarded
    // now the entity's real mesh has taken its place - so dispose its
    // resources directly rather than routing through
    // DespawnAnimationSystem/ThreeObjectCleanupSystem.
    if (oldMesh.geometry) oldMesh.geometry.dispose()
    if (oldMesh.material) {
      const materials = Array.isArray(oldMesh.material) ? oldMesh.material : [oldMesh.material]
      materials.forEach(mat => mat.dispose())
    }
  }

  /**
   * Execute remove_object command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeRemoveObject (params, metadata) {
    const {
      ownerId,
      objectIds,
      despawnStrategy = "fade_out",
      duration = 2.0
    } = params

    // Find entities to remove
    let entitiesToRemove = []

    if (ownerId) {
      entitiesToRemove = Array.from(this.world.entities).filter(entity => {
        const ownership = entity.getComponent(ObjectOwnership)
        return ownership && ownership.ownerId === ownerId
      })
      this.assemblyRegistry?.findInstances({ ownerId }).forEach(instance => instance.retire())
    } else if (objectIds) {
      entitiesToRemove = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      )
    }
    // An assembly's root has nothing to animate away: it goes after its last part
    entitiesToRemove = entitiesToRemove.filter(entity => entity.hasComponent(ThreeMesh))

    if (entitiesToRemove.length === 0) {
      return
    }

    // Map incoming strategy strings to supported DespawnAnimation strategies.
    // Unrecognised strategies fall back to 'fade_out' so nothing silently hangs.
    const strategyMap = {
      fade_out: "fade_out",
      shrink: "shrink",
      fall: "fall",
      // Legacy / alias mappings
      gradual: "fade_out",
      instant: "fade_out"
    }
    const resolvedStrategy = strategyMap[despawnStrategy] ?? "fade_out"

    entitiesToRemove.forEach(entity => {
      // Attach a DespawnAnimation component; DespawnAnimationSystem will
      // drive the animation and call world.removeEntity() when it completes.
      // If the entity already has one (e.g. a double-remove command) skip it.
      if (!entity.hasComponent(DespawnAnimation)) {
        entity.addComponent(new DespawnAnimation(resolvedStrategy, duration))
        this.stats.objectsRemoved++

        if (import.meta.env?.DEV) {
          console.log(
            `[ProceduralGen] Despawning entity ${entity.id}`,
            `strategy="${resolvedStrategy}" duration=${duration}s`
          )
        }
      }
    })
  }

  /**
   * Execute modify_scene command.
   * Supports the following sub-commands via `params.property`:
   *   palette   - Replace the active palette (value: string[] of hex colours)
   *   tension   - Update narrative tension (value: number 0-1)
   *   energy    - Update narrative energy (value: number 0-1)
   *   emotion   - Update narrative emotion label (value: string)
   *
   * @param {Object} params
   * @param {string} params.property - Which scene property to modify
   * @param {*}      params.value    - New value
   * @param {Object} _metadata
   * @private
   */
  _executeModifyScene (params, _metadata) {
    if (!this.sceneDirector) {
      console.warn("[ProceduralGen] modify_scene command received but no SceneDirector is set")
      return
    }

    const { property, value } = params

    switch (property) {
      case "palette":
        if (Array.isArray(value) && value.length > 0) {
          this.sceneDirector.state.setPalette(value)
          this.eventBus.emit("scene:state:updated", this.sceneDirector.state.getSummary())
        } else {
          console.warn("[ProceduralGen] modify_scene palette: value must be a non-empty array of colour strings")
        }
        break

      case "tension":
      case "energy":
      case "emotion":
        this.sceneDirector.state.updateNarrative({ [property]: value })
        this.eventBus.emit("scene:state:updated", this.sceneDirector.state.getSummary())
        break

      default:
        console.warn(`[ProceduralGen] modify_scene: unknown property "${property}"`)
    }

    if (import.meta.env?.DEV) {
      console.log(`[ProceduralGen] modify_scene: set "${property}"`, value)
    }
  }

  /**
   * Execute change_archetype command.
   * Delegates directly to SceneDirector, which owns all archetype state.
   * @param {Object} params
   * @param {string} params.archetype      - Target archetype name
   * @param {number} [params.blendDuration] - Transition duration in seconds (default 8)
   * @param {Object} _metadata
   * @private
   */
  _executeChangeArchetype (params, _metadata) {
    if (!this.sceneDirector) {
      console.warn("[ProceduralGen] change_archetype command received but no SceneDirector is set")
      return
    }

    const { archetype, blendDuration = 8.0 } = params

    if (!archetype) {
      console.warn("[ProceduralGen] change_archetype command missing required param: archetype")
      return
    }

    this.sceneDirector.changeArchetype(archetype, blendDuration)
  }

  /**
   * Execute modify_camera command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeModifyCamera (params, metadata) {
    // TODO: Implement camera choreography in future
    if (import.meta.env?.DEV) {
      console.log("[ProceduralGen] modify_camera:", params)
    }
  }

  /**
   * Execute modify_object command.
   *
   * Supported properties:
   *   behaviour  ? writes params object to Behaviour.modulation.
   *                Pass null as value to clear modulation and revert to defaults.
   *   color      ? sets the mesh material colour.  Value must be a CSS/hex colour
   *                string accepted by THREE.Color.set() (e.g. '#ff0000').
   *
   * @param {Object}   params
   * @param {string}   [params.ownerId]   - modify objects owned by this ID
   * @param {string[]} [params.objectIds] - modify specific entity IDs
   * @param {Object}   [params.target]    - modify what this describes (see rules/target.js).
   *                                        For assemblies, only 'behaviour' has an effect
   * @param {string}   params.property    - 'behaviour' | 'color'
   * @param {*}        params.value       - new value (see above)
   * @param {Object}   metadata
   * @private
   */
  _executeModifyObject (params, metadata) {
    const { ownerId, objectIds, target, property, value } = params

    // Resolve the target entity set
    let targets = []
    if (target) {
      const rootIds = new Set(this._findTargetAssemblies(target).map(instance => instance.rootEntityId))
      targets = Array.from(this.world.entities).filter(entity => rootIds.has(entity.id))
    } else if (ownerId) {
      targets = Array.from(this.world.entities).filter(entity => {
        const ownership = entity.getComponent(ObjectOwnership)
        return ownership && ownership.ownerId === ownerId
      })
    } else if (objectIds) {
      targets = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      )
    }

    if (targets.length === 0) {
      return
    }

    targets.forEach(entity => {
      switch (property) {
        case "behaviour": {
          const behaviour = entity.getComponent(Behaviour)
          if (behaviour) {
            // value is either a params object to merge, or null to clear
            behaviour.modulation = value ?? null
          }
          break
        }

        case "color": {
          const threeMesh = entity.getComponent(ThreeMesh)
          if (threeMesh?.mesh?.material && value != null) {
            threeMesh.mesh.material.color.set(value)
          }
          break
        }

        default:
          if (import.meta.env?.DEV) {
            console.warn(
              `[ProceduralGen] modify_object: unknown property "${property}"`
            )
          }
          break
      }
    })

    if (import.meta.env?.DEV) {
      console.log(
        `[ProceduralGen] modify_object: set "${property}" on ${targets.length} entity/entities`,
        ownerId ? `(ownerId="${ownerId}")` : ""
      )
    }
  }

  _executeGrowAssembly (params, metadata) {
    if (!this.assemblyRegistry) {
      console.warn("[ProceduralGen] grow_assembly received but no AssemblyRegistry is set")
      return
    }

    const { blueprintId, ownerId, target, assemblyInstanceIds, count = 1, mode = "step", origin, near, seed } = params

    if (target) {
      this._findTargetAssemblies(target).forEach(instance => {
        const blueprint = this.assemblyRegistry.getBlueprint(instance.blueprintId)
        if (!instance.isComplete(blueprint)) this._growInstance(instance, blueprint, { count, mode })
      })
      return
    }

    const blueprint = this.assemblyRegistry.getBlueprint(blueprintId)
    if (!blueprint) {
      console.warn(`[ProceduralGen] grow_assembly: unknown blueprint "${blueprintId}"`)
      return
    }

    const spacing = this.sceneDirector?.getCurrentArchetype()?.placementParams.assemblySpacing
    const instances = (assemblyInstanceIds && assemblyInstanceIds.length > 0)
      ? this.assemblyRegistry.findInstances({ assemblyInstanceIds })
      : [this.assemblyRegistry.getOrCreateInstance(blueprintId, { ownerId, origin, near, spacing })]

    instances.forEach(instance => this._growInstance(instance, blueprint, { count, mode, seed }))
  }

  /** @private */
  _findTargetAssemblies (target) {
    return this.assemblyRegistry?.findTargets(target) ?? []
  }

  _growInstance (instance, blueprint, { count, mode, seed }) {
    if (instance.isComplete(blueprint)) {
      if (import.meta.env?.DEV) {
        console.log(
          `[ProceduralGen] grow_assembly: "${blueprint.id}" is already complete`,
          `(${blueprint.slots.length} slots, ownerId="${instance.ownerId}"), so nothing was added.`,
          "Use a different ownerId to start another one."
        )
      }
      return
    }

    // Settled once for the whole assembly. An owner always gets the same one
    // in a given performance, so their machine comes back the same if regrown.
    if (instance.filledSlots.size === 0) {
      instance.seed = seed ?? (instance.ownerId
        ? deriveSeed(this._performanceSeed(), blueprint.id, instance.ownerId)
        : this._nextSeed(blueprint.id))
    }

    const limit = mode === "complete" ? Infinity : count

    for (let filled = 0; filled < limit; filled++) {
      const slot = instance.nextFillableSlot(blueprint)
      if (!slot || !this._fillAssemblySlot(instance, blueprint, slot)) break
    }

    if (instance.isComplete(blueprint) && instance.status !== "complete") {
      instance.status = "complete"
      this.eventBus.emit("assembly:complete", { assemblyInstanceId: instance.id })
    }
  }

  /**
   * Fill one slot with a suitable part, chosen by the assembly's seed. Works out where the part goes
   * before creating it, so a slot that can't be filled leaves nothing behind.
   * @returns {boolean} whether the slot was filled
   * @private
   */
  _fillAssemblySlot (instance, blueprint, slot) {
    const candidates = this.objectLibrary.getAllObjects().filter(part => blueprint.accepts(slot, part))
    if (candidates.length === 0) {
      console.warn(
        `[ProceduralGen] grow_assembly: nothing in the library fits slot "${slot.id}".`,
        "It needs a part with one of these tags:", slot.acceptsTags,
        "and snap points with these roles:", blueprint.rolesNeededBy(slot)
      )
      return false
    }

    const parent = slot.attachTo ? this._findAttachmentPoint(instance, slot) : null
    if (slot.attachTo && !parent) {
      console.warn(
        `[ProceduralGen] grow_assembly: slot "${slot.attachTo}" has no free "${slot.attachSnapRole}"`,
        `snap point for "${slot.id}" to attach to`
      )
      return false
    }

    // Depends on the slot, not on what was placed before it, so a part that
    // is removed and regrown comes back the same.
    const seed = deriveSeed(instance.seed, slot.id)
    const objectMetadata = seededPick(candidates, seed, "part")

    // 'performance' so assembly parts outlive the section that triggered them.
    const entity = this._createObjectEntity(
      objectMetadata, { x: 0, y: 0, z: 0 }, instance.ownerId, "performance", null, { seed, overrides: slot.params }
    )
    if (!entity) return false

    entity.addComponent(new Parent(this._assemblyRoot(instance, blueprint)))
    if (parent) this._attach(entity, slot.ownSnapRole, parent)

    entity.addComponent(new AssemblyMembership(instance.id, slot.id))
    instance.fillSlot(slot.id, entity.id)

    this.eventBus.emit("assembly:part:added", {
      assemblyInstanceId: instance.id,
      slotId: slot.id,
      entityId: entity.id
    })
    return true
  }

  /**
   * The entity an assembly's parts are all attached to, created along with the
   * first of them. It can't be seen: it's there to be moved, which moves the
   * parts. Having the owner's ObjectOwnership, it's what commands that modify
   * an owner's behaviour act on.
   * @returns {Entity}
   * @private
   */
  _assemblyRoot (instance, blueprint) {
    const existing = Array.from(this.world.entities).find(e => e.id === instance.rootEntityId)
    if (existing) return existing

    const { origin, ownerId } = instance
    const transform = new Transform(origin.x, origin.y, origin.z)
    transform.scale = { x: blueprint.scale, y: blueprint.scale, z: blueprint.scale }

    const root = this.world.createEntity()
      .addComponent(transform)
      .addComponent(new ObjectOwnership(ownerId, "performance"))
    if (blueprint.defaultBehaviour) {
      // Phase 0, so it sets off from where it was placed, facing the way it was
      // built. AssemblySystem starts it once the parts it needs are there.
      const { type, params, rampSeconds } = blueprint.defaultBehaviour
      root.addComponent(new Behaviour(type, params, 0).startAtRest(rampSeconds))
    }
    instance.rootEntityId = root.id
    return root
  }

  /**
   * The already-placed part a slot attaches to, and the snap point to use on it.
   * @returns {{ entity: Entity, snapPoint: SnapPoint }|null}
   * @private
   */
  _findAttachmentPoint (instance, slot) {
    const entityId = instance.entityIdForSlot(slot.attachTo)
    const entity = Array.from(this.world.entities).find(e => e.id === entityId)
    const snapPoint = entity?.getComponent(Snappable)?.findFree(slot.attachSnapRole)
    return snapPoint ? { entity, snapPoint } : null
  }

  /**
   * Move a new part so its snap point meets the parent's, and connect the two.
   * Both are relative to the assembly's root, so where that is doesn't matter.
   * @private
   */
  _attach (entity, ownSnapRole, parent) {
    const ownSnap = entity.getComponent(Snappable).findFree(ownSnapRole)
    const transform = entity.getComponent(Transform)
    const target = snapPointInWorld(parent.snapPoint, parent.entity.getComponent(Transform))

    const { position, rotation } = placementOnto(ownSnap, transform.scale, target)
    transform.position = position
    transform.rotation = rotation

    ownSnap.connectedTo = parent.entity.id
    parent.snapPoint.connectedTo = entity.id
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats () {
    return { ...this.stats }
  }

  /**
   * Cleanup
   */
  dispose () {
    if (this.unsubscribe) {
      this.unsubscribe()
    }
    this.unsubscribePerformanceStart?.()
    super.dispose()
  }
}
