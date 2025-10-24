// server/simulation/core_world.js
import { Clock } from "three";
import debug from "debug";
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

const log = debug("app:core-world");
log.log = console.log.bind(console);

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
    this.clock = new Clock();
    this.isAuthoritative = true; // Server owns the truth
    this.isRunning = false;
    this.networkServer = null;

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
    this.eventBus.subscribe("objects:placement:cursor", (createData) => {
      if (this.isAuthoritative) {
        const entity = this.createObject(createData);
        this.eventBus.emit("objects:entity:created", { entity });
        this.eventBus.emit("objects:count:changed", this.countPrimitives());
      } else if (this.networkClient?.isConnected) {
        this.placeObjectViaNetwork(createData.type, createData.args.position)
            .catch(err => console.error('Error placing object via network:', err));
      }
    });

    this.eventBus.subscribe("objects:placement:preview", (createData) => {
      if (this.isAuthoritative) {
        const entity = this.createObject(createData);
        this.eventBus.emit("objects:entity:created", { entity });
        this.eventBus.emit("objects:count:changed", this.countPrimitives());
      } else if (this.networkClient?.isConnected) {
        this.placeObjectViaNetwork(createData.type, createData.args.position)
            .catch(err => console.error('Error placing object via network:', err));
      }
    });

    this.eventBus.subscribe("objects:single:remove", (data) => {
      if (this.isAuthoritative) {
        const success = this.removeObject(data);
        if (success) {
          this.eventBus.emit("objects:count:changed", this.countPrimitives());
          this.eventBus.emit("world:state:changed", this.getSerializableState());
        }
      } else if (this.networkClient?.isConnected) {
        this.removeObjectViaNetwork(data.id)
            .catch(err => console.error('Error removing object via network:', err));
      }
    });
  }

  async startNetworking(port = 8080) {
    try {
      this.networkServer = new NetworkServer(this, port);
      await this.networkServer.start();

      log(`Network server started on port ${port}`);
      log(`Access token: ${this.networkServer.accessToken}`);

      // Subscribe to state changes and broadcast deltas
      this.eventBus.subscribe('world:state:changed', (state) => {
        if (this.networkServer?.isRunning) {
          // Extract delta if available
          const delta = this.computeStateDelta(state);
          this.networkServer.broadcastStateDelta(delta);
        }
      });

    } catch (err) {
      log('Failed to start network server:', err);
      throw err;
    }
  }

  // NEW: Compute delta from current state (simplified)
  computeStateDelta(fullState) {
    // For now, send full state as delta payload
    // Phase 3 will refine this to track actual changes
    return {
      created: fullState.entities || [],
      updated: [],
      deleted: []
    };
  }

  createEntity(id = null, active = true) {
    // let entity = new Entity(this.isAuthoritative).addComponent(new Lifecycle());
    let entity = new Entity(this.isAuthoritative, id).addComponent(new Lifecycle());
    if (active) {
      entity = entity.addComponent(new Active());
    }

    entity.world = this;
    this.entities.add(entity);
    this.checkEntityForSystems(entity);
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
    const { type, args } = data;
    const entityId = args.entityId; // Get server ID if provided
    let entity = this.createEntity(entityId).addComponent(new SceneAssignment([ "main" ]));
    const { factories, snapDefs } = primitiveFactories[type] || primitiveFactories[PRIMITIVES.CUBE];
    entity = factories['component'](entity, args).addComponent(new PrimitiveType(type))
                                                 .addComponent(new OSCEmitter("/objects/single/update"))
                                                 .addComponent(new Snappable());
    this.eventBus.emit('world:state:changed', this.getSerializableState());
    this.createSnapPoints(entity, snapDefs());
    return entity;
  }

  createSnapPoints(entity, snapPointDefinitions) {
    const parentSceneAssignment = entity.getComponent(SceneAssignment);

    snapPointDefinitions.forEach(def => {
      const snapPointEntity = this.createEntity()
                                  .addComponent(new SnapPoint(def.pos, def.normal, def.type || "surface"))
                                  .addComponent(new Transform(def.pos.x, def.pos.y, def.pos.z));
      snapPointEntity.getComponent(SnapPoint).parentEntityId = entity.id;

      if (parentSceneAssignment) {
        snapPointEntity.addComponent(new SceneAssignment(parentSceneAssignment.sceneIds));
      }
      entity.getComponent(Snappable).snapPointEntityIds.push(snapPointEntity.id);
    });
  }

  removeObject(data) {
    const { id } = data;
    const objectData = Array.from(this.entities).find(e => e.id === id);
    if (!objectData) {
      return false;
    };

    const snappable = objectData.getComponent(Snappable);
    if (snappable) {
      snappable.snapPointEntityIds.forEach(snapPointId => {
        const snapPointEntity = Array.from(this.entities).find(e => e.id === snapPointId);
        if (snapPointEntity) {
          this.removeEntity(snapPointEntity);
        }
      });
    }

    //const meshComp = objectData.getComponent(ThreeMesh);
    const sceneIds = objectData.getComponent(SceneAssignment)?.sceneIds || [];

    this.eventBus.emit("scenes:multiple:objects:single:remove", {
      sceneIds,
      entityId: objectData.id
    });

    this.removeEntity(objectData);
    this.eventBus.emit('world:state:changed', this.getSerializableState());
    log(`Removed object with ID ${id}`);
    return true;
  }

  countPrimitives() {
    return Array.from(this.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    ).length;
  }

  start() {
    // this.isRunning = true;
    this.stateStore.set("worldRunning", true);
    this.animationFrameId = setInterval(() => {
      if (this.stateStore.get("worldRunning")) {
        this.update(this.clock.getDelta());
      }
    }, 1000 / 60); // 60 FPS
  }

  async stop() {
    this.stateStore.set("worldRunning", false);
    if (this.animationFrameId) {
      clearInterval(this.animationFrameId);
    }

    // NEW: Stop network server
    if (this.networkServer) {
      await this.networkServer.stop();
    }
  }

  update(deltaTime) {
    const now = Date.now();
    const dateNow = new Date(now);
    log('Updating world at', dateNow.toLocaleString());

    // Remove inactive entities
    for (const entity of this.entities) {
      const activeComp = entity.getComponent(Active);
      if (!activeComp) {
        this.removeEntity(entity);
      }
    }

    // Update all systems
    for (const system of this.systems) {
      system.update(deltaTime);
    }

    // Emit state change for network sync
    this.eventBus.emit("world:state:changed", this.getSerializableState());
  }

  /**
   * Get serializable state for network transmission
   * This is critical for client-server sync
   */
  getSerializableState() {
    const entities = [];

    for (const entity of this.entities) {
      // Only serialize entities with primitive types (actual objects)
      if (!entity.hasComponent(PrimitiveType)) continue;

      const transform = entity.getComponent(Transform);
      const primitiveType = entity.getComponent(PrimitiveType);
      const oscEmitter = entity.getComponent(OSCEmitter);

      entities.push({
        id: entity.id,
        type: primitiveType?.type,
        position: transform ? { ...transform.position } : { x: 0, y: 0, z: 0 },
        rotation: transform ? { ...transform.rotation } : { x: 0, y: 0, z: 0 },
        scale: transform ? { ...transform.scale } : { x: 1, y: 1, z: 1 },
        oscAddress: oscEmitter?.address,
        oscParams: oscEmitter?.params
      });
    }

    return {
      timestamp: Date.now(),
      entityCount: this.countPrimitives(),
      entities
    };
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
