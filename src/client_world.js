import debug from "debug";
import { NetworkClient } from './network/network_client.js';
import { MESSAGE_TYPES } from './network/message_protocol.js';
import { createOrbitControls } from "./factories/orbit_controls.js";
import { createRenderer } from "./factories/renderer.js";
import { infiniteGrid } from "./factories/grid.js";
import { CoreWorld } from "../server/simulation/core_world.js";
import { ViewCollection } from "./ecs/components/view_collection.js";
import { View } from "./ecs/components/view.js";
import { ThreeMesh } from "./ecs/components/three_mesh.js";
import { Transform } from "./ecs/components/transform.js";
import { PrimitiveType } from "./ecs/components/primitive_type.js";
import { SceneAssignment } from "./ecs/components/scene_assignment.js";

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
    this.orbitControls = [];
    this.networkClient = null;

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
      scene.add(infiniteGrid);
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
      this.eventBus.subscribe('objects:placement:cursor', async (createData) => {
        log('[ClientWorld] Intercepting placement:cursor - sending to server');
        try {
          await this.placeObjectViaNetwork(createData.type, createData.args.position);
        } catch (err) {
          console.error('[ClientWorld] Failed to place object:', err);
        }
      });

      this.eventBus.subscribe('objects:placement:preview', async (createData) => {
        console.log('[ClientWorld] Intercepting placement:preview - sending to server');
        try {
          await this.placeObjectViaNetwork(createData.type, createData.args.position);
        } catch (err) {
          console.error('[ClientWorld] Failed to place object:', err);
        }
      });

      this.eventBus.subscribe('objects:single:remove', async (data) => {
        log('[ClientWorld] Intercepting removal - sending to server');
        try {
          await this.removeObjectViaNetwork(data.id);
        } catch (err) {
          console.error('[ClientWorld] Failed to remove object:', err);
        }
      });
    }
  }

  /**
  * ECS-specific event listeners for rendering
  */
  initialiseECSEventListeners(viewSystem) {
    // When objects are created, add their meshes to scenes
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
    });

    // Update view collection
    this.eventBus.subscribe("view-collections:single:set", ({ viewCollection }) => {
      this.viewCollection = viewCollection;
      log('[ClientWorld] View collection updated');
    });

    // Listen for state updates from server (when not standalone)
    if (!this.isStandalone) {
      this.eventBus.subscribe("server:state:update", (state) => {
        this.applyServerState(state);
      });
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
        this.applyFullState(msg.payload.fullState);
      });

      this.networkClient.on(MESSAGE_TYPES.STATE_DELTA, (msg) => {
        log('[ClientWorld] Received STATE_DELTA:', msg.payload);
        this.applyStateDelta(msg.payload);
      });

      this.networkClient.on(MESSAGE_TYPES.FULL_STATE_REFRESH, (msg) => {
        log('[ClientWorld] Received FULL_STATE_REFRESH');
        this.applyFullState(msg.payload.fullState);
      });

      // Connect to server
      const serverUrl = this.stateStore.get('serverUrl') || 'ws://localhost:8080';
      const accessToken = this.stateStore.get('accessToken');

      // Send access token in CLIENT_CONNECT payload
      const originalSend = this.networkClient.send.bind(this.networkClient);
      this.networkClient.send = function(messageType, payload) {
        if (messageType === MESSAGE_TYPES.CLIENT_CONNECT) {
          payload.accessToken = accessToken;
        }
        return originalSend(messageType, payload);
      };

      await this.networkClient.connect(serverUrl);
      log('Connected to network server');

    } catch (err) {
      log('Failed to setup networking:', err);
      throw err;
    }
  }

  applyFullState(fullState) {
    // Clear existing entities (keep lights, cameras, etc.)
    const entitiesToRemove = Array.from(this.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    );

    entitiesToRemove.forEach(e => this.removeEntity(e));

    // Recreate entities from state
    fullState.entities.forEach(entityData => {
      this.createObject({
        type: entityData.type,
        args: {
          position: entityData.position
        }
      });
    });

    log(`Applied full state with ${fullState.entityCount} entities`);
  }

  applyStateDelta(changes) {
    log(`[ClientWorld] Applying delta: ${changes.created?.length || 0} created, ` +
        `${changes.updated?.length || 0} updated, ${changes.deleted?.length || 0} deleted`);

    try {
      // Process created entities
      if (changes.created && changes.created.length > 0) {
        changes.created.forEach(entityData => {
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
            log(`[ClientWorld] Failed to create entity ${entityData.id}:`, err);
          }
        });
      }

      // Process updated entities
      if (changes.updated && Array.isArray(changes.updated)) {
        changes.updated.forEach(updateData => {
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
            log(`[ClientWorld] Failed to update entity ${updateData.id}:`, err);
          }
        });
      }

      // Process deleted entities
      if (changes.deleted && Array.isArray(changes.deleted)) {
        changes.deleted.forEach(entityId => {
          try {
            const entity = Array.from(this.entities).find(e => e.id === entityId);
            if (!entity) {
              warn(`[ClientWorld] Cannot delete entity ${entityId}: not found`);
              return;
            }

            this.removeEntity(entity);
            log(`[ClientWorld] Removed entity ${entityId}`);
          } catch (err) {
            log(`[ClientWorld] Failed to remove entity ${entityId}:`, err);
          }
        });
      }
    } catch (err) {
      log('[ClientWorld] Error applying state delta:', err);
    }
  }

  async placeObjectViaNetwork(primitiveType, position) {
    if (!this.networkClient) {
      throw new Error('Network client not initialized');
    }

    if (!this.networkClient.isConnected) {
      log('[ClientWorld] Cannot place object: not connected to server');
      throw new Error('Not connected to server');
    }

    try {
      log(`[ClientWorld] Placing object: type=${primitiveType}, position=`, position);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        { primitiveType, position },
        5000 // 5 second timeout
      );

      log('[ClientWorld] Object placement acknowledged');
      return ack;
    } catch (err) {
      console.error('[ClientWorld] Failed to place object:', err);
      // Could emit a user-facing error event here
      this.eventBus.emit('network:error', {
        operation: 'place_object',
        error: err.message
      });
      throw err;
    }
  }

  async removeObjectViaNetwork(entityId) {
    if (!this.networkClient) {
      throw new Error('Network client not initialized');
    }

    if (!this.networkClient.isConnected) {
      log('[ClientWorld] Cannot remove object: not connected to server');
      throw new Error('Not connected to server');
    }

    try {
      log(`[ClientWorld] Removing object: entityId=${entityId}`);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.REMOVE_OBJECT,
        { entityId },
        5000 // 5 second timeout
      );

      log('[ClientWorld] Object removal acknowledged');
      return ack;
    } catch (err) {
      console.error('[ClientWorld] Failed to remove object:', err);
      this.eventBus.emit('network:error', {
        operation: 'remove_object',
        error: err.message
      });
      throw err;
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
      this.orbitControls.forEach(controls => controls.update());

      // Update simulation if standalone and running
      if (this.isStandalone && this.stateStore.get("worldRunning")) {
        this.update(this.clock.getDelta());
      }

      // Always render
      this.renderViewCollection(this.viewCollection);
    });
  }

  // Update disconnect on cleanup
  async disconnect() {
    if (this.networkClient) {
      await this.networkClient.disconnect();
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
