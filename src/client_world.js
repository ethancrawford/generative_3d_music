import debug from "debug";
import { NetworkClient } from './network/network_client.js';
import { MESSAGE_TYPES } from './network/message_protocol.js';
import { createOrbitControls } from "./factories/orbit_controls.js";
import { createRenderer } from "./factories/renderer.js";
import { createInfiniteGrid } from "./factories/grid.js";
import { CoreWorld } from "../server/simulation/core_world.js";
import { ViewCollection } from "./ecs/components/view_collection.js";
import { View } from "./ecs/components/view.js";
import { ThreeMesh } from "./ecs/components/three_mesh.js";
import { Transform } from "./ecs/components/transform.js";
import { PrimitiveType } from "./ecs/components/primitive_type.js";
import { SceneAssignment } from "./ecs/components/scene_assignment.js";
import { NetworkError, SimulationError } from "./domain/errors.js";
import { ErrorHandler } from "./utils/error_handler.js";
import { Disposable } from "./utils/disposable.js";

/**
 * ClientWorld - Wraps CoreWorld with rendering capabilities
 * This runs in the browser and adds Three.js rendering to the simulation
 */

const log = debug("app:client-world");
const warn = debug("app:client-world");

log.log = console.log.bind(console);
warn.log = console.warn.bind(console);
// log.enabled = false;

class ClientWorld extends CoreWorld {
  constructor(container, stateStore, sceneCollection, cameraCollection, viewCollection, eventBus) {
    super(stateStore, eventBus);

    // Rendering-specific properties
    this.renderer = createRenderer();
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.viewCollection = viewCollection;
    this.grid = createInfiniteGrid();
    this.orbitControls = [];
    this.networkClient = null;
    this.disposable = new Disposable();
    this.errorHandler = new ErrorHandler(eventBus);

    container.append(this.renderer.domElement);

    // Override: Clients are not authoritative (receive state from server)
    this.isAuthoritative = false;
    this.isStandalone = true; // Set to false when connecting to remote server
  }

  setup(viewSystem) {
    this.viewSystem = viewSystem;

    // Set up ECS event listeners
    this.initialiseECSEventListeners(viewSystem);

    // Set up rendering for each view
    const views = viewSystem.getScenesAndCamerasFromViewCollection(this.viewCollection);
    views.forEach(([scene, camera]) => {
      scene.add(this.grid);
      this.orbitControls.push(createOrbitControls(camera, this.renderer.domElement));
      return true;
    });

    // Call parent setup
    super.setup();

    // NEW: Setup networking if not standalone
    if (!this.isStandalone) {
      this.setupNetworking();
    }
  }

  /**
   * Override: Add rendering-specific event listeners
   */
  initialiseEventListeners() {
    // Call parent (handles logic events)
    if (this.isStandalone) {
      super.initialiseEventListeners();
    } else {
      this.disposable.registerSubscription(
        this.eventBus.subscribe('objects:placement:cursor', async (createData) => {
          log('[ClientWorld] Intercepting placement:cursor - sending to server');
          try {
            await this.placeObjectViaNetwork(createData.type, createData.args.position);
          } catch (err) {
            console.error('[ClientWorld] Failed to place object:', err);
          }
        })
      );

      this.disposable.registerSubscription(
        this.eventBus.subscribe('objects:placement:preview', async (createData) => {
          console.log('[ClientWorld] Intercepting placement:preview - sending to server');
          try {
            await this.placeObjectViaNetwork(createData.type, createData.args.position);
          } catch (err) {
            console.error('[ClientWorld] Failed to place object:', err);
          }
        })
      );

      this.disposable.registerSubscription(
        this.eventBus.subscribe('objects:single:remove', async (data) => {
          log('[ClientWorld] Intercepting removal - sending to server');
          try {
            await this.removeObjectViaNetwork(data.id);
          } catch (err) {
            console.error('[ClientWorld] Failed to remove object:', err);
          }
        })
      );
    }
  }

  /**
  * ECS-specific event listeners for rendering
  */
  initialiseECSEventListeners(viewSystem) {
    // When objects are created, add their meshes to scenes
    this.disposable.registerSubscription(
      this.eventBus.subscribe("objects:entity:created", ({ entity }) => {
        try {
          const mesh = entity.getComponent(ThreeMesh)?.mesh;
          if (!mesh) {
            warn(`[ClientWorld] Entity ${entity.id} has no mesh component`);
            return;
          }

          const scenes = viewSystem.getScenesFromViewCollection(this.viewCollection);
          scenes.forEach(scene => scene.add(mesh));

          log(`[ClientWorld] Added entity ${entity.id} to ${scenes.length} scene(s)`);
        } catch (err) {
          log(`[ClientWorld] Error adding entity to scenes:`, err);
        }
      })
    );

    // Update view collection
    this.disposable.registerSubscription(
      this.eventBus.subscribe("view-collections:single:set", ({ viewCollection }) => {
        this.viewCollection = viewCollection;
        log('[ClientWorld] View collection updated');
      })
    );

    // Listen for state updates from server (when not standalone)
    if (!this.isStandalone) {
      this.disposable.registerSubscription(
        this.eventBus.subscribe("server:state:update", (state) => {
          this.applyServerState(state);
        })
      );
    }
  }

  async setupNetworking() {
    try {
      const clientId = this.stateStore.get('clientId');
      const clientType = this.stateStore.get('clientType') || 'control';

      this.networkClient = new NetworkClient(clientId, clientType, this.eventBus);

      // Listen for state updates
      this.networkClient.on(MESSAGE_TYPES.INITIAL_STATE_SYNC, (msg) => {
        log('initial state sync full state', msg.payload.fullState);
        log('[ClientWorld] Received INITIAL_STATE_SYNC, entities:', msg.payload.fullState.entityCount);

        try {
          this.applyFullState(msg.payload.fullState);
        } catch (err) {
          const error = new NetworkError('apply_initial_state', err);
          this.errorHandler.handle(error);
        }
      });

      this.networkClient.on(MESSAGE_TYPES.STATE_DELTA, (msg) => {
        log('[ClientWorld] Received STATE_DELTA:', msg.payload);

        try {
          this.applyStateDelta(msg.payload);
        } catch (err) {
          const error = new NetworkError('apply_state_delta', err);
          this.errorHandler.handle(error);
        }
      });

      this.networkClient.on(MESSAGE_TYPES.FULL_STATE_REFRESH, (msg) => {
        log('[ClientWorld] Received FULL_STATE_REFRESH');

        try {
          this.applyFullState(msg.payload.fullState);
        } catch (err) {
          const error = new NetworkError('apply_full_state', err);
          this.errorHandler.handle(error);
        }
      });

      // Connect to server
      const serverUrl = this.stateStore.get('serverUrl') || 'ws://localhost:8080';
      const accessToken = this.stateStore.get('accessToken');

      // Send access token in CLIENT_CONNECT payload

      await this.networkClient.connect(serverUrl, accessToken);
      log('Connected to network server');

    } catch (err) {
      const error = new NetworkError('setup_networking', err);
      this.errorHandler.handle(error);
      throw error;
    }
  }

  applyFullState(fullState) {
    try {
      if (!fullState || typeof fullState !== 'object') {
        throw new NetworkError(
          'apply_full_state',
          new Error('Invalid fullState parameter')
        );
      }

      if (!Array.isArray(fullState.entities)) {
        throw new NetworkError(
          'apply_full_state',
          new Error('fullState.entities must be an array')
        );
      }

      // Clear existing entities (keep lights, cameras, etc.)
      const entitiesToRemove = Array.from(this.entities).filter(e =>
        e.hasComponent(PrimitiveType)
      );

      entitiesToRemove.forEach(e => this.removeEntity(e));

      // Recreate entities from state
      fullState.entities.forEach((entityData, index) => {
        try {
          this.createObject({
            type: entityData.type,
            args: {
              position: entityData.position,
              entityId: entityData.id,
              createSnapPoints: false
            }
          });
        } catch (err) {
          // Log error but continue with other entities
          const error = new SimulationError(
            'apply_entity_from_state',
            err,
            { entityIndex: index, entityData }
          );
          this.errorHandler.handle(error);
        }
      });

      log(`Applied full state with ${fullState.entityCount} entities`);
    } catch (err) {
      const error = err instanceof NetworkError
        ? err
        : new NetworkError('apply_full_state', err, { fullState });

      this.errorHandler.handle(error);
      throw error;
    }
  }

  applyStateDelta(changes) {
    log(`[ClientWorld] Applying delta: ${changes.created?.length || 0} created, ` +
        `${changes.updated?.length || 0} updated, ${changes.deleted?.length || 0} deleted`);

    try {
      if (!changes || typeof changes !== 'object') {
        throw new NetworkError(
          'apply_state_delta',
          new Error('Invalid changes parameter')
        );
      }

      // Process created entities
      if (changes.created && changes.created.length > 0) {
        changes.created.forEach((entityData, index) => {
          const existing = Array.from(this.entities).find(e => e.id === entityData.id);
          if (existing) {
            log(`[ClientWorld] Entity ${entityData.id} already exists, skipping`);
            return;
          }

          try {
            const entity = this.createObject({
              type: entityData.type,
              args: {
                position: entityData.position,
                entityId: entityData.id,
                createSnapPoints: false
              }
            });

            this.eventBus.emit("objects:entity:created", { entity });
            log(`[ClientWorld] Created entity ${entity.id}`);
          } catch (err) {
            const error = new SimulationError(
              'apply_created_entity',
              err,
              { entityIndex: index, entityData }
            );
            this.errorHandler.handle(error);
          }
        });
      }

      // Process updated entities
      if (changes.updated && Array.isArray(changes.updated)) {
        changes.updated.forEach((updateData, index) => {
          try {
            const entity = Array.from(this.entities).find(e => e.id === updateData.id);
            if (!entity) {
              warn(`[ClientWorld] Cannot update entity ${updateData.id}: not found`);
              return;
            }

            const transform = entity.getComponent(Transform);
            if (transform) {
              if (updateData.position) {
                transform.position = { ...updateData.position };
              }
              if (updateData.rotation) {
                transform.rotation = { ...updateData.rotation };
              }
            }
          } catch (err) {
            const error = new SimulationError(
              'apply_updated_entity',
              err,
              { entityIndex: index, updateData }
            );
            this.errorHandler.handle(error);
          }
        });
      }

      // Process deleted entities
      if (changes.deleted && Array.isArray(changes.deleted)) {
        changes.deleted.forEach((entityId, index) => {
          try {
            const entity = Array.from(this.entities).find(e => e.id === entityId);
            if (!entity) {
              warn(`[ClientWorld] Cannot delete entity ${entityId}: not found`);
              return;
            }

            this.removeEntity(entity);
            log(`[ClientWorld] Removed entity ${entityId}`);
          } catch (err) {
            const error = new SimulationError(
              'apply_deleted_entity',
              err,
              { entityIndex: index, entityId }
            );
            this.errorHandler.handle(error);
          }
        });
      }
    } catch (err) {
      const error = err instanceof NetworkError
        ? err
        : new NetworkError('apply_state_delta', err, { changes });

      this.errorHandler.handle(error);
      throw error;
    }
  }

  async placeObjectViaNetwork(primitiveType, position) {
    if (!this.networkClient) {
      const error = new NetworkError(
        'place_object',
        new Error('Network client not initialized')
      );
      this.errorHandler.handle(error);
      throw error;
    }

    if (!this.networkClient.isConnected) {
      const error = new NetworkError(
        'place_object',
        new Error('Not connected to server')
      );
      this.errorHandler.handle(error);
      throw error;
    }

    try {
      log(`[ClientWorld] Placing object: type=${primitiveType}, position=`, position);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        { primitiveType, position },
        5000
      );

      log('[ClientWorld] Object placement acknowledged');
      return ack;
    } catch (err) {
      const error = new NetworkError('place_object', err, { primitiveType, position });
      this.errorHandler.handle(error);

      this.eventBus.emit('network:error', {
        operation: 'place_object',
        error: error.message,
        userMessage: 'Failed to place object. Please check your connection.'
      });

      throw error;
    }
  }

  async removeObjectViaNetwork(entityId) {
    if (!this.networkClient) {
      const error = new NetworkError(
        'remove_object',
        new Error('Network client not initialized')
      );
      this.errorHandler.handle(error);
      throw error;
    }

    if (!this.networkClient.isConnected) {
      const error = new NetworkError(
        'remove_object',
        new Error('Not connected to server')
      );
      this.errorHandler.handle(error);
      throw error;
    }

    try {
      log(`[ClientWorld] Removing object: entityId=${entityId}`);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.REMOVE_OBJECT,
        { entityId },
        5000
      );

      log('[ClientWorld] Object removal acknowledged');
      return ack;
    } catch (err) {
      const error = new NetworkError('remove_object', err, { entityId });
      this.errorHandler.handle(error);

      this.eventBus.emit('network:error', {
        operation: 'remove_object',
        error: error.message,
        userMessage: 'Failed to remove object. Please check your connection.'
      });

      throw error;
    }
  }

  /**
   * Override: Add rendering to update loop
   */
  start() {
    // Start simulation loop
    if (this.isStandalone) {
      super.start(); // Run simulation logic
    }

    // Start rendering loop (always runs for clients)
    this.renderer.setAnimationLoop(() => {
      // Orbit controls only active when CameraChoreographySystem has not taken ownership.
      // CameraState.orbitControlsEnabled is written each frame by CameraChoreographySystem.
      this.orbitControls.forEach(controls => {
        if (controls.enabled !== false) {
          controls.update();
        }
      });

      // Update simulation if standalone and running
      if (this.isStandalone && this.stateStore.get("worldRunning")) {
        this.timer.update();
        this.update(this.timer.getDelta());
      }

      // Always render
      this.renderViewCollection(this.viewCollection);
    });
  }

  async stop() {
    await this.disconnect();
    await super.stop();
  }

  async disconnect() {
    // Clean up all event subscriptions
    this.disposable.dispose();

    this.orbitControls.forEach(controls => {
      if (controls && controls.dispose) {
        controls.dispose();
      }
    });

    this.orbitControls = [];
    // Disconnect network client
    if (this.networkClient) {
      this.networkClient.dispose();
      this.networkClient = null;
    }

    if (this.viewSystem && this.viewCollection) {
      const scenes = this.viewSystem.getScenesFromViewCollection(this.viewCollection);
      scenes.forEach(scene => {
        if (scene && this.grid) {
          scene.remove(this.grid);
        }
      });
    }

    // Dispose grid resources
    if (this.grid) {
      if (this.grid.geometry) {
        this.grid.geometry.dispose();
      }
      if (this.grid.material) {
        this.grid.material.dispose();
      }
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }

  /**
   * Override: Add rendering systems check
   */
  addSystem(system) {
    // Check if this system should run on client
    const runOn = system.constructor.runOn || ['server', 'client'];

    if (!runOn.includes('client')) {
      log(`Skipping system ${system.constructor.name} - not configured for client`);
      return;
    }

    return super.addSystem(system);
  }

  renderViewCollection(viewCollection) {
    const viewCollectionComp = viewCollection.getComponent(ViewCollection);

    viewCollectionComp.views.forEach((view) => {
      const viewComp = view.getComponent(View);
      const vp = viewComp.viewport;

      this.renderer.setViewport(vp.x, vp.y, vp.width, vp.height);
      this.renderer.setScissor(vp.x, vp.y, vp.width, vp.height);
      this.renderer.setScissorTest(true);

      const scene = this.sceneCollection.get(viewComp.sceneId);
      const camera = this.cameraCollection.get(viewComp.cameraId);

      this.renderer.render(scene, camera);
    });

    this.renderer.setScissorTest(false);
  }

  /**
   * Connect to remote server
   * Transitions from standalone to client mode
   */
  connectToServer(serverUrl) {
    log("Connecting to server:", serverUrl);
    this.isStandalone = false;
    this.isAuthoritative = false;

    // Stop local simulation
    super.stop();

    // Set up WebSocket to server
    // This will be implemented in Phase 3
  }

  /**
   * Switch back to standalone mode
   */
  disconnectFromServer() {
    log("Disconnecting from server, returning to standalone mode");
    this.isStandalone = true;
    this.isAuthoritative = true;

    // Restart local simulation
    super.start();
  }
}

export { ClientWorld };
