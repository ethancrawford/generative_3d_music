import debug from "debug";
import { System } from '../core/system.js';
import { PlacementAlgorithmManager } from '../../domain/visual/placement/PlacementAlgorithmManager.js';
import { ObjectOwnership } from '../components/object_ownership.js';
import { PrimitiveType } from '../components/primitive_type.js';
import { PRIMITIVES } from '../../state_store.js';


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
    this.placementManager = new PlacementAlgorithmManager();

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
    // Update scene director transitions
    if (this.sceneDirector) {
      this.sceneDirector.update(deltaTime);
    }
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
    const positions = this.placementManager.execute(placement, {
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
    // Map object library primitive type to PRIMITIVES constant
    const primitiveTypeMap = {
      'cube': PRIMITIVES.CUBE,
      'sphere': PRIMITIVES.SPHERE,
      'cylinder': PRIMITIVES.CYLINDER,
      'cone': PRIMITIVES.CONE,
      'torus': PRIMITIVES.TORUS
    };

    const primitiveType = primitiveTypeMap[objectMetadata.geometry.primitiveType];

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
    const { ownerId, objectIds, despawnStrategy = 'gradual', duration = 3.0 } = params;

    // Find entities to remove
    let entitiesToRemove = [];

    if (ownerId) {
      // Find all entities owned by this ID
      entitiesToRemove = Array.from(this.world.entities).filter(entity => {
        const ownership = entity.getComponent(ObjectOwnership);
        return ownership && ownership.ownerId === ownerId;
      });
    } else if (objectIds) {
      // Find specific entities by ID
      entitiesToRemove = Array.from(this.world.entities).filter(entity =>
        objectIds.includes(entity.id)
      );
    }

    if (entitiesToRemove.length === 0) {
      return;
    }

    // Remove entities
    // TODO: Implement despawn strategies (fade, shrink, etc.) in future
    // For now, just immediate removal
    entitiesToRemove.forEach(entity => {
      this.world.removeEntity(entity);
      this.stats.objectsRemoved++;

      if (import.meta.env?.DEV) {
        console.log(`[ProceduralGen] Removed entity ${entity.id}`);
      }
    });
  }

  /**
   * Execute modify_scene command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeModifyScene(params, metadata) {
    // TODO: Implement in Week 4 (Scene Director)
    if (import.meta.env?.DEV) {
      console.log('[ProceduralGen] modify_scene:', params);
    }
  }

  /**
   * Execute change_archetype command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeChangeArchetype(params, metadata) {
    // TODO: Implement in Week 4 (Scene Director)
    if (import.meta.env?.DEV) {
      console.log('[ProceduralGen] change_archetype:', params);
    }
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
   * Execute modify_object command
   * @param {Object} params
   * @param {Object} metadata
   * @private
   */
  _executeModifyObject(params, metadata) {
    // TODO: Implement object modification in future
    if (import.meta.env?.DEV) {
      console.log('[ProceduralGen] modify_object:', params);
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
