import debug from "debug";
import { System } from '../core/system.js';
import { PlacementRegistry } from '../../domain/visual/placement/PlacementRegistry.js';
import { ObjectOwnership } from '../components/object_ownership.js';
import { PrimitiveType } from '../components/primitive_type.js';
import { PRIMITIVES, PRIMITIVE_TYPE_MAP } from '../../state_store.js';
import { Behaviour } from '../components/behaviour.js';
import { DespawnAnimation } from '../components/despawn_animation.js';
import { ThreeMesh } from '../components/three_mesh.js';


const log = debug("app:procGenSystem");
log.log = console.log.bind(console);
log.enabled = true;
/**
 * System that executes visual commands from the rules engine
 */
export class ProceduralGenerationSystem extends System {
  /**
   * @param {World} world
   * @param {EventBus} eventBus
   * @param {ObjectLibrary} objectLibrary
   */
  constructor(world, eventBus, objectLibrary, sceneDirector = null) {
    super(world);
    this.eventBus = eventBus;
    this.objectLibrary = objectLibrary;
    this.sceneDirector = sceneDirector;
    this.placementRegistry = new PlacementRegistry();

    // Statistics
    this.stats = {
      commandsProcessed: 0,
      objectsCreated: 0,
      objectsRemoved: 0,
      errors: 0
    };
    this._setupListeners();
  }

  static get runOn() {
    return ['client', 'server'];
  }

  update(deltaTime) {
    // SceneDirector.update() is now driven by SceneDirectorSystem.
    // ProceduralGenerationSystem responds to 'rules:commands:generated' events only.
  }

  /**
   * Setup event listeners
   * @private
   */
  _setupListeners() {
    // Listen for commands from rules engine
    this.unsubscribe = this.eventBus.subscribe(
      'rules:commands:generated',
      this._handleCommands.bind(this)
    );
  }

  /**
   * Handle commands from rules engine
   * @param {Object} data
   * @param {Object} data.metadata - Original metadata
   * @param {VisualCommand[]} data.commands - Generated commands
   * @private
   */
  _handleCommands({ metadata, commands }) {
    if (import.meta.env?.DEV) {
      console.log(
        `%c[ProceduralGen]%c Processing ${commands.length} command(s)`,
        'background: #00897b; color: white; padding: 2px 6px; border-radius: 3px;',
        'color: #26a69a;'
      );
    }

    commands.forEach(command => {
      try {
        this.stats.commandsProcessed++;
        this._executeCommand(command, metadata);
      } catch (error) {
        this.stats.errors++;
        console.error('[ProceduralGenerationSystem] Error executing command:', error);
      }
    });
  }

  /**
   * Execute a single command
   * @param {VisualCommand} command
   * @param {Object} metadata - Context metadata
   * @private
   */
  _executeCommand(command, metadata) {
    switch (command.type) {
      case 'add_object':
        this._executeAddObject(command.params, metadata);
        break;

      case 'remove_object':
        this._executeRemoveObject(command.params, metadata);
        break;

      case 'modify_scene':
        this._executeModifyScene(command.params, metadata);
        break;

      case 'change_archetype':
        this._executeChangeArchetype(command.params, metadata);
        break;

      case 'modify_camera':
        this._executeModifyCamera(command.params, metadata);
        break;

      case 'modify_object':
        this._executeModifyObject(command.params, metadata);
        break;

      default:
        console.warn(`[ProceduralGenerationSystem] Unknown command type: ${command.type}`);
    }
  }

  /**
   * Execute add_object command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeAddObject(params, metadata) {
    const {
      objectType,
      quantity = 1,
      ownerId = null,
      persistence = 'section'
    } = params;
    let {
      placement = 'scatter',
      region = {}
    } = params;

    if (this.sceneDirector) {
      const modifiedParams = this.sceneDirector.applyArchetypeModifiers(objectType, {
        placement,
        region
      });
      placement = modifiedParams.placement;
      region = modifiedParams.region;
    }

    // Get object metadata from library
    const objectMetadata = this.objectLibrary.getObject(objectType);

    if (!objectMetadata) {
      console.warn(`[ProceduralGenerationSystem] Unknown object type: ${objectType}`);
      return;
    }

    if (this.sceneDirector) {
      const currentArchetype = this.sceneDirector.getCurrentArchetype();
      if (currentArchetype) {
        const score = currentArchetype.scoreObject(objectMetadata);
        if (score < 0.3) {
          if (import.meta.env?.DEV) {
            console.warn(
              `[ProceduralGen] Object ${objectType} has low archetype fit (${score.toFixed(2)}), spawning anyway`
            );
          }
        }
      }
    }

    // Generate positions using placement algorithm
    const positions = this.placementRegistry.execute(placement, {
      quantity,
      region
    });

    let palette = null;
    if (this.sceneDirector && objectMetadata.colorMode === 'palette') {
      palette = this.sceneDirector.getCurrentPalette();
    }
    // Create objects at each position
    positions.forEach(position => {
      try {
        const entity = this._createObjectEntity(objectMetadata, position, ownerId, persistence, palette);

        if (entity) {
          this.stats.objectsCreated++;

          if (import.meta.env?.DEV) {
            console.log(
              `[ProceduralGen] Created ${objectMetadata.name} at`,
              `(${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)})`,
              ownerId ? `owned by ${ownerId}` : '',
              palette ? `with palette colors` : ''
            );
          }
        }
      } catch (error) {
        console.error('[ProceduralGenerationSystem] Error creating object:', error);
        this.stats.errors++;
      }
    });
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

/**
 * Create an object entity
 * @param {Object} objectMetadata
 * @param {THREE.Vector3} position
 * @param {string} ownerId
 * @param {string} persistence
 * @returns {Entity}
 * @private
 */
  _createObjectEntity(objectMetadata, position, ownerId, persistence, palette = null) {
  if (objectMetadata.type === 'primitive') {
    const primitiveType = PRIMITIVE_TYPE_MAP[objectMetadata.geometry.primitiveType];

    if (primitiveType === undefined) {
      console.warn(
        `[ProceduralGenerationSystem] Unknown primitive type: ${objectMetadata.geometry.primitiveType}`
      );
      return null;
    }

    // Create object using existing world.createObject method
    const entity = this.world.createObject({
      type: primitiveType,
      args: { position }
    });

    if (palette && objectMetadata.colorMode === 'palette') {
      // Pick a random color from the palette
      const color = palette[Math.floor(Math.random() * palette.length)];

      // Apply to mesh material
      const meshComponent = entity.getComponent('ThreeMesh');
      if (meshComponent && meshComponent.mesh && meshComponent.mesh.material) {
        meshComponent.mesh.material.color.set(color);
      }
    } else if (objectMetadata.colorMode === 'fixed' && objectMetadata.fixedColor) {
      // Apply fixed color
      const meshComponent = entity.getComponent('ThreeMesh');
      if (meshComponent && meshComponent.mesh && meshComponent.mesh.material) {
        meshComponent.mesh.material.color.set(objectMetadata.fixedColor);
      }
    }
    if (objectMetadata.defaultBehaviour) {
      const { type, params } = objectMetadata.defaultBehaviour;
      entity.addComponent(new Behaviour(type, params));
    }

    if (ownerId || persistence !== 'section') {
      entity.addComponent(new ObjectOwnership(ownerId, persistence));
      if (import.meta.env?.DEV) {
        console.log(
          `[ProceduralGen] Added ObjectOwnership: ownerId="${ownerId}", persistence="${persistence}"`
        );
      }
    }
    return entity;
  } else if (objectMetadata.type === 'model') {
    // TODO: Implement model loading in future
    console.warn('[ProceduralGenerationSystem] Model loading not yet implemented');
    return null;
  }

  return null;
}

  /**
   * Execute remove_object command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeRemoveObject(params, metadata) {
    const {
      ownerId,
      objectIds,
      despawnStrategy = 'fade_out',
      duration = 2.0
    } = params;

    // Find entities to remove
    let entitiesToRemove = [];

    if (ownerId) {
      entitiesToRemove = Array.from(this.world.entities).filter(entity => {
        const ownership = entity.getComponent(ObjectOwnership);
        return ownership && ownership.ownerId === ownerId;
      });
    } else if (objectIds) {
      entitiesToRemove = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      );
    }

    if (entitiesToRemove.length === 0) {
      return;
    }

    // Map incoming strategy strings to supported DespawnAnimation strategies.
    // Unrecognised strategies fall back to 'fade_out' so nothing silently hangs.
    const strategyMap = {
      fade_out: 'fade_out',
      shrink:   'shrink',
      fall:     'fall',
      // Legacy / alias mappings
      gradual:  'fade_out',
      instant:  'fade_out'
    };
    const resolvedStrategy = strategyMap[despawnStrategy] ?? 'fade_out';

    entitiesToRemove.forEach(entity => {
      // Attach a DespawnAnimation component; DespawnAnimationSystem will
      // drive the animation and call world.removeEntity() when it completes.
      // If the entity already has one (e.g. a double-remove command) skip it.
      if (!entity.hasComponent(DespawnAnimation)) {
        entity.addComponent(new DespawnAnimation(resolvedStrategy, duration));
        this.stats.objectsRemoved++;

        if (import.meta.env?.DEV) {
          console.log(
            `[ProceduralGen] Despawning entity ${entity.id}`,
            `strategy="${resolvedStrategy}" duration=${duration}s`
          );
        }
      }
    });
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
  _executeModifyScene(params, _metadata) {
    if (!this.sceneDirector) {
      console.warn('[ProceduralGen] modify_scene command received but no SceneDirector is set');
      return;
    }

    const { property, value } = params;

    switch (property) {
      case 'palette':
        if (Array.isArray(value) && value.length > 0) {
          this.sceneDirector.state.setPalette(value);
          this.eventBus.emit('scene:state:updated', this.sceneDirector.state.getSummary());
        } else {
          console.warn('[ProceduralGen] modify_scene palette: value must be a non-empty array of colour strings');
        }
        break;

      case 'tension':
      case 'energy':
      case 'emotion':
        this.sceneDirector.state.updateNarrative({ [property]: value });
        this.eventBus.emit('scene:state:updated', this.sceneDirector.state.getSummary());
        break;

      default:
        console.warn(`[ProceduralGen] modify_scene: unknown property "${property}"`);
    }

    if (import.meta.env?.DEV) {
      console.log(`[ProceduralGen] modify_scene: set "${property}"`, value);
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
  _executeChangeArchetype(params, _metadata) {
    if (!this.sceneDirector) {
      console.warn('[ProceduralGen] change_archetype command received but no SceneDirector is set');
      return;
    }

    const { archetype, blendDuration = 8.0 } = params;

    if (!archetype) {
      console.warn('[ProceduralGen] change_archetype command missing required param: archetype');
      return;
    }

    this.sceneDirector.changeArchetype(archetype, blendDuration);
  }

  /**
   * Execute modify_camera command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeModifyCamera(params, metadata) {
    // TODO: Implement camera choreography in future
    if (import.meta.env?.DEV) {
      console.log('[ProceduralGen] modify_camera:', params);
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
  _executeModifyObject(params, metadata) {
    const { ownerId, objectIds, property, value } = params;

    // Resolve the target entity set
    let targets = [];
    if (ownerId) {
      targets = Array.from(this.world.entities).filter(entity => {
        const ownership = entity.getComponent(ObjectOwnership);
        return ownership && ownership.ownerId === ownerId;
      });
    } else if (objectIds) {
      targets = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      );
    }

    if (targets.length === 0) {
      return;
    }

    targets.forEach(entity => {
      switch (property) {
        case 'behaviour': {
          const behaviour = entity.getComponent(Behaviour);
          if (behaviour) {
            // value is either a params object to merge, or null to clear
            behaviour.modulation = value ?? null;
          }
          break;
        }

        case 'color': {
          const threeMesh = entity.getComponent(ThreeMesh);
          if (threeMesh?.mesh?.material && value != null) {
            threeMesh.mesh.material.color.set(value);
          }
          break;
        }

        default:
          if (import.meta.env?.DEV) {
            console.warn(
              `[ProceduralGen] modify_object: unknown property "${property}"`
            );
          }
          break;
      }
    });

    if (import.meta.env?.DEV) {
      console.log(
        `[ProceduralGen] modify_object: set "${property}" on ${targets.length} entity/entities`,
        ownerId ? `(ownerId="${ownerId}")` : ''
      );
    }
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    return { ...this.stats };
  }

  /**
   * Cleanup
   */
  dispose() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    super.dispose();
  }
}
