import debug from "debug"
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
import { SnapPoint } from "../components/snap_point.js"
import { Quaternion, Euler } from "three"
import { calculateWorldPosition, calculateWorldNormal } from "../utils/snap_geometry.js"
import { ThreeObject } from "../components/three_object.js"
import { SceneAssignment } from "../components/scene_assignment.js"
import { Transform } from "../components/transform.js"
import { SpawnAnimation } from "../components/spawn_animation.js"
import { getConfig } from "../../../config/default.js"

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

    // Generate positions using placement algorithm
    const positions = this.placementRegistry.execute(placement, {
      quantity,
      region
    })

    let palette = null
    if (this.sceneDirector && objectMetadata.colorMode === "palette") {
      palette = this.sceneDirector.getCurrentPalette()
    }
    // Create objects at each position
    positions.forEach(position => {
      try {
        const entity = this._createObjectEntity(objectMetadata, position, ownerId, persistence, palette)

        if (entity) {
          this.stats.objectsCreated++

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
   * @returns {Entity}
   * @private
   */
  _createObjectEntity (objectMetadata, position, ownerId, persistence, palette = null) {
    if (objectMetadata.type === "primitive") {
      const primitiveType = PRIMITIVE_TYPE_MAP[objectMetadata.geometry.primitiveType]

      if (primitiveType === undefined) {
        console.warn(
        `[ProceduralGenerationSystem] Unknown primitive type: ${objectMetadata.geometry.primitiveType}`
        )
        return null
      }

      // Create object using existing world.createObject method
      const entity = this.world.createObject({
        type: primitiveType,
        args: { position }
      })

      const meshComponent = entity.getComponent(ThreeMesh)
      let color
      if (palette && objectMetadata.colorMode === "palette") {
        color = palette[Math.floor(Math.random() * palette.length)]
      } else if (objectMetadata.colorMode === "fixed" && objectMetadata.fixedColor) {
        color = objectMetadata.fixedColor
      }
      if (meshComponent && meshComponent.mesh && meshComponent.mesh.material) {
        meshComponent.mesh.material.color.set(color)
      }
      if (objectMetadata.defaultBehaviour) {
        const { type, params } = objectMetadata.defaultBehaviour
        entity.addComponent(new Behaviour(type, params))
      }

      if (ownerId || persistence !== "section") {
        entity.addComponent(new ObjectOwnership(ownerId, persistence))
        if (import.meta.env?.DEV) {
          console.log(
          `[ProceduralGen] Added ObjectOwnership: ownerId="${ownerId}", persistence="${persistence}"`
          )
        }
      }
      return entity
    } else if (objectMetadata.type === "model") {
      return this._createModelEntity(objectMetadata, position, ownerId, persistence, palette)
    }

    return null
  }

  /**
   * Spawns a model-backed entity. Returns a placeholder entity immediately
   * (an ordinary primitive scaled to best-effort match the model's known
   * bounding size) and asynchronously swaps in the real model mesh once
   * it has loaded.
   *
   * NOTE: grow_assembly does not use this path yet - models have authored
   * snapPoints rather than the geometrically-derived ones primitives get,
   * and the placeholder/swap would need those reconciled with whatever
   * the eventual model provides. Deferred until assemblies actually need
   * model parts.
   */
  _createModelEntity (objectMetadata, position, ownerId, persistence, palette) {
    if (!this.modelCache || !this.sceneCollection) {
      console.warn("[ProceduralGen] Cannot spawn model - ModelCache/sceneCollection not configured")
      return null
    }

    const placeholderEntity = this._spawnPlaceholder(objectMetadata, position, ownerId, persistence)
    if (!placeholderEntity) return null

    const { model, boundingSize: authoredBoundingSize } = objectMetadata
    this.modelCache.getOrLoad(model.path, authoredBoundingSize)
      .then(({ scene }) => {
        // Entity may have been despawned/removed while the model was loading
        if (!this.world.entities.has(placeholderEntity)) return
        this._swapPlaceholderForModel(placeholderEntity, scene, objectMetadata, palette)
      })
      .catch(err => {
        console.error(`[ProceduralGen] Failed to load model "${model.path}":`, err)
      })

    return placeholderEntity
  }

  _spawnPlaceholder (objectMetadata, position, ownerId, persistence) {
    const placeholderTypeName = objectMetadata.placeholderPrimitive || "sphere"
    const primitiveType = PRIMITIVE_TYPE_MAP[placeholderTypeName]
    if (primitiveType === undefined) {
      console.warn(`[ProceduralGen] Unknown placeholderPrimitive "${placeholderTypeName}"`)
      return null
    }

    const entity = this.world.createObject({ type: primitiveType, args: { position } })
    entity.getComponent(ThreeMesh).mesh.userData.isPlaceholder = true

    if (ownerId || persistence !== "section") {
      entity.addComponent(new ObjectOwnership(ownerId, persistence))
    }

    const boundingSize = objectMetadata.boundingSize
      || this.modelCache.getKnownBoundingSize(objectMetadata.model.path)?.toArray()

    if (boundingSize) {
      this._scalePlaceholderToBoundingSize(entity, placeholderTypeName, boundingSize)
    }
    // else: no size estimate available yet - placeholder spawns at default
    // scale. Accepted edge case; only affects a model's very first
    // appearance before it (or the offline script) has measured it.

    return entity
  }

  /**
  * Approximates each built-in primitive's own natural bounding dimensions
  * from the same config values their factories use, purely to compute a
  * best-effort placeholder scale factor. Radius-based shapes are
  * approximated as their bounding box, not their true silhouette - a
  * rough visual match, not a precise one.
  * @private
  */
  _getPrimitiveBaseDimensions (typeName) {
    switch (typeName) {
      case "cube": {
        const { width, height, depth } = getConfig("primitives.cube")
        return { x: width, y: height, z: depth }
      }
      case "sphere": {
        const { radius } = getConfig("primitives.sphere")
        return { x: radius * 2, y: radius * 2, z: radius * 2 }
      }
      case "cylinder": {
        const { radiusTop, radiusBottom, height } = getConfig("primitives.cylinder")
        const diameter = Math.max(radiusTop, radiusBottom) * 2
        return { x: diameter, y: height, z: diameter }
      }
      case "cone": {
        const { radius, height } = getConfig("primitives.cone")
        return { x: radius * 2, y: height, z: radius * 2 }
      }
      case "torus": {
        const { radius, tube } = getConfig("primitives.torus")
        const diameter = (radius + tube) * 2
        return { x: diameter, y: diameter, z: tube * 2 }
      }
      default:
        return { x: 1, y: 1, z: 1 }
    }
  }

  _scalePlaceholderToBoundingSize (entity, placeholderTypeName, boundingSize) {
    const base = this._getPrimitiveBaseDimensions(placeholderTypeName)
    const transform = entity.getComponent(Transform)
    transform.scale.x = base.x > 0 ? boundingSize[0] / base.x : 1
    transform.scale.y = base.y > 0 ? boundingSize[1] / base.y : 1
    transform.scale.z = base.z > 0 ? boundingSize[2] / base.z : 1
  }

  /**
  * Swaps a placeholder's mesh for the real, now-loaded model, on the
  * same entity - so Transform, AssemblyMembership, ObjectOwnership etc.
  * all carry over untouched. The model fades in via SpawnAnimation.
  * @private
  */
  _swapPlaceholderForModel (entity, templateScene, objectMetadata, palette) {
    const threeMesh = entity.getComponent(ThreeMesh)
    const threeObject = entity.getComponent(ThreeObject)
    const sceneAssignment = entity.getComponent(SceneAssignment)
    const transform = entity.getComponent(Transform)
    const oldMesh = threeMesh.mesh

    const clone = templateScene.clone(true)
    clone.userData.entityId = entity.id
    clone.traverse(child => {
      if (!child.isMesh) return
      child.userData.entityId = entity.id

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
      const color = palette[Math.floor(Math.random() * palette.length)]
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

    // Final resting scale for the real model - uniform, since there's no
    // per-axis authored scale concept yet beyond this single factor.
    const finalScale = objectMetadata.model.scale ?? objectMetadata.spawning?.defaultScale ?? 1
    transform.scale.x = finalScale
    transform.scale.y = finalScale
    transform.scale.z = finalScale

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
    } else if (objectIds) {
      entitiesToRemove = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      )
    }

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
   * @param {string}   params.property    - 'behaviour' | 'color'
   * @param {*}        params.value       - new value (see above)
   * @param {Object}   metadata
   * @private
   */
  _executeModifyObject (params, metadata) {
    const { ownerId, objectIds, property, value } = params

    // Resolve the target entity set
    let targets = []
    if (ownerId) {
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

    const { blueprintId, ownerId, assemblyInstanceIds, count = 1, mode = "step", origin } = params
    const blueprint = this.assemblyRegistry.getBlueprint(blueprintId)
    if (!blueprint) {
      console.warn(`[ProceduralGen] grow_assembly: unknown blueprint "${blueprintId}"`)
      return
    }

    const instances = (assemblyInstanceIds && assemblyInstanceIds.length > 0)
      ? this.assemblyRegistry.findInstances({ assemblyInstanceIds })
      : [this.assemblyRegistry.getOrCreateInstance(blueprintId, { ownerId, origin })]

    instances.forEach(instance => this._growInstance(instance, blueprint, { count, mode }))
  }

  _growInstance (instance, blueprint, { count, mode }) {
    const fillOne = () => {
      if (instance.isComplete(blueprint)) return false
      const slot = instance.nextFillableSlot(blueprint)
      if (!slot) return false
      this._fillAssemblySlot(instance, blueprint, slot)
      return true
    }

    if (mode === "complete") {
      while (fillOne()) { /* keep going until no fillable slot remains */ }
    } else {
      for (let i = 0; i < count; i++) {
        if (!fillOne()) break
      }
    }

    if (instance.isComplete(blueprint) && instance.status !== "complete") {
      instance.status = "complete"
      this.eventBus.emit("assembly:complete", { assemblyInstanceId: instance.id })
    }
  }

  _fillAssemblySlot (instance, blueprint, slot) {
    const candidates = this.objectLibrary.query({ anyTags: slot.acceptsTags })
    if (candidates.length === 0) {
      console.warn(`[ProceduralGen] grow_assembly: no object matches slot "${slot.id}" tags`, slot.acceptsTags)
      return
    }
    const objectMetadata = candidates[Math.floor(Math.random() * candidates.length)]

    // NOTE (flagged below): persistence chosen as 'performance' so assembly
    // parts outlive the section that triggered them.
    const entity = this._createObjectEntity(objectMetadata, { ...instance.origin }, instance.ownerId, "performance")
    if (!entity) return

    this._assignSnapRoles(entity, slot.snapRoles)

    if (slot.attachTo) {
      this._alignToAttachmentPoint(entity, instance, slot)
    }

    entity.addComponent(new AssemblyMembership(instance.id, slot.id))
    instance.fillSlot(slot.id, entity.id)

    this.eventBus.emit("assembly:part:added", {
      assemblyInstanceId: instance.id,
      slotId: slot.id,
      entityId: entity.id
    })
  }

  _assignSnapRoles (entity, snapRoles) {
    if (!snapRoles || Object.keys(snapRoles).length === 0) return
    const snappable = entity.getComponent(Snappable)
    if (!snappable) return

    Object.entries(snapRoles).forEach(([role, index]) => {
      const snapPointEntityId = snappable.snapPointEntityIds[index]
      const snapPointEntity = Array.from(this.world.entities).find(e => e.id === snapPointEntityId)
      const snapPoint = snapPointEntity?.getComponent(SnapPoint)
      if (snapPoint) {
        snapPoint.role = role
      } else {
        console.warn(`[ProceduralGen] grow_assembly: could not assign role "${role}" (index ${index})`)
      }
    })
  }

  _alignToAttachmentPoint (entity, instance, slot) {
    const parentEntityId = instance.entityIdForSlot(slot.attachTo)
    const parentEntity = Array.from(this.world.entities).find(e => e.id === parentEntityId)
    if (!parentEntity) return

    const parentSnap = this._findSnapPointByRole(parentEntity, slot.attachSnapRole)
    const ownSnap = this._findSnapPointByRole(entity, slot.ownSnapRole)
    if (!parentSnap || !ownSnap) {
      console.warn(`[ProceduralGen] grow_assembly: unresolved snap roles for slot "${slot.id}"`)
      return
    }

    const targetWorldPos = calculateWorldPosition(parentSnap, parentEntity)
    const targetWorldNormal = calculateWorldNormal(parentSnap, parentEntity)
    const ownSnapPoint = ownSnap.getComponent(SnapPoint)
    const ownLocalPos = ownSnapPoint.localPosition
    const ownLocalNormal = ownSnapPoint.localNormal

    // Rotate the new part so its own snap normal faces directly opposite the
    // parent's snap normal (the two attachment faces meet flush).
    // NOTE: setFromUnitVectors resolves the tilt but not roll around the
    // shared normal axis - fine for rotationally symmetric primitives, but
    // an asymmetric part (e.g. a model with a distinct "front") could end up
    // attached at an arbitrary roll. Not solving that now; flagging it as a
    // known limitation for when models are involved.
    const desiredWorldNormal = targetWorldNormal.clone().negate()
    const rotation = new Quaternion().setFromUnitVectors(ownLocalNormal, desiredWorldNormal)

    // Newly spawned entities have identity rotation, so ownLocalPos is still
    // a pure local-space offset - rotate it to see where the snap point lands
    // once the part itself is rotated into place.
    const rotatedOwnOffset = ownLocalPos.clone().applyQuaternion(rotation)

    const transform = entity.getComponent(Transform)
    const euler = new Euler().setFromQuaternion(rotation)
    transform.rotation.x = euler.x
    transform.rotation.y = euler.y
    transform.rotation.z = euler.z

    transform.position.x = targetWorldPos.x - rotatedOwnOffset.x
    transform.position.y = targetWorldPos.y - rotatedOwnOffset.y
    transform.position.z = targetWorldPos.z - rotatedOwnOffset.z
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
    super.dispose()
  }
}
