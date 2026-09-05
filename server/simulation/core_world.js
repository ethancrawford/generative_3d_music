// server/simulation/core_world.js
import { Timer } from "three";
import debug from "debug";
import { config } from '../../config/default.js';
import { WorldState } from './world_state.js';
import { StateDelta } from './state_delta.js';
import { Entity } from "../../src/ecs/core/entity.js";
import { Active } from "../../src/ecs/components/active.js";
import { Lifecycle } from "../../src/ecs/components/lifecycle.js";
import { SceneAssignment } from "../../src/ecs/components/scene_assignment.js";
import { Transform } from "../../src/ecs/components/transform.js";
import { SnapPoint } from "../../src/ecs/components/snap_point.js";
import { Snappable } from "../../src/ecs/components/snappable.js";
import { OSCEmitter } from "../../src/ecs/components/osc_emitter.js";
import { PrimitiveType } from "../../src/ecs/components/primitive_type.js";
import { primitiveFactories } from "../../src/factories/primitives.js";
import { PRIMITIVES } from "../../src/state_store.js";
import { NetworkServer } from './network_server.js';
import { SimulationError, EntityError, SystemError } from '../../src/domain/errors.js';
import { ErrorHandler } from '../../src/utils/error_handler.js';
import { Disposable } from "../../src/utils/disposable.js";

const log = debug("app:core-world");
log.log = console.log.bind(console);
log.enabled = false;
/**
 * CoreWorld - Pure simulation logic without rendering
 * This is the authoritative simulation that runs on the server
 */
class CoreWorld {
  constructor(stateStore, eventBus) {
    this.entities = new Set();
    this.systems = new Set();
    this.stateStore = stateStore;
    this.eventBus = eventBus;
    this.timer = new Timer();
    this.isAuthoritative = true; // Server owns the truth
    this.isRunning = false;
    this.networkServer = null;
    this.currentState = null;
    this.previousState = null;
    this.errorHandler = new ErrorHandler(eventBus);
    this.disposable = new Disposable();

    log("CoreWorld initialized");
  }

  setup(enableNetworking = false) {
    this.initialiseEventListeners();
    this.performInitialSystemSetup();
    if (enableNetworking) {
      this.startNetworking();
    }
  }

  performInitialSystemSetup() {
    for (const system of this.systems) {
      system.update(0);
    }
  }

  initialiseEventListeners() {
    // Object creation from user input or OSC

    if (this.isAuthoritative || this.isStandalone) {
      this.disposable.registerSubscription(
        this.eventBus.subscribe("objects:placement:cursor", (createData) => {
          log('placement:cursor on server')
          const entity = this.createObject(createData);
          this.eventBus.emit("objects:entity:created", { entity });
          this.eventBus.emit("objects:count:changed", this.countPrimitives());
        })
      );

      this.disposable.registerSubscription(
        this.eventBus.subscribe("objects:placement:preview", (createData) => {
          log('placement:preview on server')
          const entity = this.createObject(createData);
          this.eventBus.emit("objects:entity:created", { entity });
          this.eventBus.emit("objects:count:changed", this.countPrimitives());
        })
      );

      this.disposable.registerSubscription(
        this.eventBus.subscribe("objects:single:remove", (data) => {
          const success = this.removeObject(data);
          if (success) {
            this.eventBus.emit("objects:count:changed", this.countPrimitives());
            this.eventBus.emit("world:state:changed", this.getSerializableState());
          }
        })
      );
    }
  }

  async startNetworking(port = null) {
    const serverPort = port || config.network.server.port;
    try {
      this.networkServer = new NetworkServer(this, serverPort);
      await this.networkServer.start();

      log(`Network server started on port ${serverPort}`);
      log(`Access token: ${this.networkServer.accessToken}`);
      this.disposable.registerSubscription(
        this.eventBus.subscribe('world:state:delta', (delta) => {
          if (this.networkServer?.isRunning) {
            this.networkServer.broadcastStateDelta(delta.toJSON());
          }
        })
      );
    } catch (err) {
      log('Failed to start network server:', err);
      throw err;
    }
  }

  computeStateDelta() {
    if (!this.currentState || !this.previousState) {
      return StateDelta.empty();
    }

    return this.currentState.computeDelta(this.previousState);
  }

  createEntity(id = null, active = true) {
    log('[CoreWorld] 🔨 createEntity called with id:', id);
    log('[CoreWorld] 📊 Entity count BEFORE creation:', this.entities.size);
    // let entity = new Entity(this.isAuthoritative).addComponent(new Lifecycle());
    let entity = new Entity(this.isAuthoritative, id).addComponent(new Lifecycle());
    if (active) {
      entity = entity.addComponent(new Active());
    }

    entity.world = this;
    this.entities.add(entity);
    this.checkEntityForSystems(entity);
    log('[CoreWorld] 📊 Entity count AFTER creation:', this.entities.size);
    log('[CoreWorld] ✅ Created entity with id:', entity.id);
    return entity;
  }

  addEntity(entity) {
    this.entities.add(entity);
    this.checkEntityForSystems(entity);
    return entity;
  }

  removeEntity(entity) {
    this.entities.delete(entity);
    for (const system of this.systems) {
      system.removeEntity(entity);
    }
    entity.destroy();
  }

  addSystem(system) {
    this.systems.add(system);
    for (const entity of this.entities) {
      if (this.entityMatchesSystem(entity, system)) {
        system.addEntity(entity);
      }
    }
    return system;
  }

  removeSystem(system) {
    if (system.dispose && typeof system.dispose === 'function') {
      try {
        system.dispose();
      } catch (err) {
        const error = new SystemError(
          system.constructor.name,
          'dispose',
          err
        );
        this.errorHandler.handle(error);
        console.error(`System ${system.constructor.name} disposal failed:`, err);
      }
    }
    this.systems.delete(system);
  }

  checkEntityForSystems(entity) {
    for (const system of this.systems) {
      if (this.entityMatchesSystem(entity, system)) {
        system.addEntity(entity);
      }
    }
  }

  entityMatchesSystem(entity, system) {
    const activeComp = entity.getComponent(Active);
    if (!activeComp) return false;

    const required = system.constructor.requiredComponents;
    return required.every(ComponentClass => entity.hasComponent(ComponentClass));
  }

  createObject(data) {
    try {
      log('[CoreWorld] Creating object:', data);
      if (!data || typeof data !== 'object') {
        throw new SimulationError(
          'create_object',
          new Error('Invalid data parameter'),
          { data }
        );
      }

      const { type, args } = data;

      if (type === undefined || type === null) {
        throw new SimulationError(
          'create_object',
          new Error('Missing type parameter'),
          { data }
        );
      }

      if (!args || typeof args !== 'object') {
        throw new SimulationError(
          'create_object',
          new Error('Missing or invalid args parameter'),
          { data }
        );
      }

      const entityId = args?.entityId;
      const createSnapPoints = args?.createSnapPoints !== false;

      let entity = this.createEntity(entityId).addComponent(new SceneAssignment(["main"]));
      const { factories, snapDefs } = primitiveFactories[type] || primitiveFactories[PRIMITIVES.CUBE];

      entity = factories['component'](entity, args)
        .addComponent(new PrimitiveType(type))
        .addComponent(new OSCEmitter("/objects/single/update"))
        .addComponent(new Snappable());

      this.eventBus.emit('world:state:changed', this.getSerializableState());

      if (createSnapPoints) {
        this.createSnapPoints(entity, snapDefs());
      }

      log(`[CoreWorld] Created entity ${entity.id}`);
      return entity;
    } catch (err) {
      const error = err instanceof SimulationError
        ? err
        : new SimulationError('create_object', err, { data });

      this.errorHandler.handle(error);
      throw error;
    }
  }

  removeObject(data) {
    try {
      if (!data || typeof data !== 'object') {
        throw new SimulationError(
          'remove_object',
          new Error('Invalid data parameter'),
          { data }
        );
      }

      const { id } = data;

      if (id === undefined || id === null) {
        throw new SimulationError(
          'remove_object',
          new Error('Missing id parameter'),
          { data }
        );
      }

      const objectData = Array.from(this.entities).find(e => e.id === id);

      if (!objectData) {
        throw new EntityError(
          id,
          'remove',
          'Entity not found'
        );
      }

      const snappable = objectData.getComponent(Snappable);
      if (snappable) {
        snappable.snapPointEntityIds.forEach(snapPointId => {
          const snapPointEntity = Array.from(this.entities).find(e => e.id === snapPointId);
          if (snapPointEntity) {
            this.removeEntity(snapPointEntity);
          }
        });
      }

      this.removeEntity(objectData);
      log(`[CoreWorld] Removed entity ${id}`);
      return true;
    } catch (err) {
      const error = err instanceof SimulationError || err instanceof EntityError
        ? err
        : new SimulationError('remove_object', err, { data });

      this.errorHandler.handle(error);
      throw error;
    }
  }

  createSnapPoints(entity, snapPointDefinitions) {
    try {
      if (!Array.isArray(snapPointDefinitions)) {
        throw new SimulationError(
          'create_snap_points',
          new Error('snapPointDefinitions must be an array'),
          { entityId: entity.id, snapPointDefinitions }
        );
      }

      const parentSceneAssignment = entity.getComponent(SceneAssignment);

      snapPointDefinitions.forEach((def, index) => {
        try {
          const snapPointEntity = this.createEntity()
                                      .addComponent(new SnapPoint(def.pos, def.normal, def.type || "surface"))
                                      .addComponent(new Transform(def.pos.x, def.pos.y, def.pos.z));
          snapPointEntity.getComponent(SnapPoint).parentEntityId = entity.id;

          if (parentSceneAssignment) {
            snapPointEntity.addComponent(new SceneAssignment(parentSceneAssignment.sceneIds));
          }
          entity.getComponent(Snappable).snapPointEntityIds.push(snapPointEntity.id);
        } catch (err) {
          throw new SimulationError(
            'create_snap_point',
            err,
            { entityId: entity.id, snapPointIndex: index, definition: def }
          );
        }
      });
    } catch (err) {
      const error = err instanceof SimulationError
        ? err
        : new SimulationError('create_snap_points', err, { entityId: entity.id });

      this.errorHandler.handle(error);
      throw error;
    }
  }

  countPrimitives() {
    return Array.from(this.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    ).length;
  }

  start() {
    // this.isRunning = true;
    this.stateStore.set("worldRunning", true);
    const tickInterval = 1000 / config.world.tickRate;
    this.animationFrameId = setInterval(() => {
      if (this.stateStore.get("worldRunning")) {
        this.timer.update();
        this.update(this.timer.getDelta());
      }
    }, tickInterval);
  }

  async stop() {
    this.stateStore.set("worldRunning", false);
    if (this.animationFrameId) {
      clearInterval(this.animationFrameId);
    }

    // Dispose all systems
    for (const system of this.systems) {
      if (system.dispose) {
        try {
          system.dispose();
        } catch (err) {
          const error = new SystemError(
            system.constructor.name,
            'dispose',
            err
          );
          this.errorHandler.handle(error);
          console.error(`System ${system.constructor.name} disposal failed:`, err);
        }
      }
    }

    // Clean up event subscriptions
    this.disposable.dispose();

    // Stop network server if present
    if (this.networkServer) {
      await this.networkServer.stop();
    }
  }

  update(deltaTime) {
    const now = Date.now();
    // log(`[CoreWorld] Update tick at ${new Date(now).toLocaleTimeString()}, entities: ${this.entities.size}`);

    try {
      // Remove inactive entities
      for (const entity of this.entities) {
        const activeComp = entity.getComponent(Active);
        if (!activeComp) {
          this.removeEntity(entity);
        }
      }

      // Update all systems
      for (const system of this.systems) {
        try {
          system.update(deltaTime);
        } catch (err) {
          const error = new SystemError(
            system.constructor.name,
            'update',
            err,
            { deltaTime }
          );
          this.errorHandler.handle(error);
          console.error(`System ${system.constructor.name} failed, continuing with other systems`);
        }
      }

      // Capture state after updates
      this.previousState = this.currentState;
      this.currentState = WorldState.capture(this);

      // Emit state change for network sync
      if (this.previousState) {
        const delta = this.computeStateDelta();
        if (delta.hasChanges()) {
          this.eventBus.emit("world:state:delta", delta);
          log(`[CoreWorld] State delta: +${delta.created.length} -${delta.deleted.length} ~${delta.updated.length}`);
        }
      }
    } catch (err) {
      const error = new SimulationError('update', err, { deltaTime });
      this.errorHandler.handle(error);
      console.error('[CoreWorld] Error in update loop:', error);
      throw(error);
    }
  }

  /**
   * Get serializable state for network transmission
   * This is critical for client-server sync
   */
  getSerializableState() {
    if (!this.currentState) {
      this.currentState = WorldState.capture(this);
    }
    return this.currentState.toJSON();
  }


  /**
   * Load state from serialized data (for initial sync)
   */
  loadSerializedState(state) {
    log("Loading serialized state with", state.entities.length, "entities");

    // Clear existing entities (except lights, etc)
    const entitiesToRemove = Array.from(this.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    );

    entitiesToRemove.forEach(e => this.removeEntity(e));

    // Create entities from state
    state.entities.forEach(entityData => {
      this.createObject({
        type: entityData.type,
        args: {
          position: entityData.position
        }
      });
    });
  }
}

export { CoreWorld };
