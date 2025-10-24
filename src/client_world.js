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
import { PrimitiveType } from "./ecs/components/primitive_type.js";
/**
 * ClientWorld - Wraps CoreWorld with rendering capabilities
 * This runs in the browser and adds Three.js rendering to the simulation
 */

const log = debug("app:client-world");
log.log = console.log.bind(console);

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
    super.initialiseEventListeners();

    // No additional logic events needed here
    // ECS rendering is handled in initialiseECSEventListeners
  }

  /**
   * ECS-specific event listeners for rendering
   */
  initialiseECSEventListeners(viewSystem) {
    // When objects are created, add their meshes to scenes
    this.eventBus.subscribe("objects:entity:created", ({ entity }) => {
      const mesh = entity.getComponent(ThreeMesh)?.mesh;
      if (!mesh) return;

      const scenes = viewSystem.getScenesFromViewCollection(this.viewCollection);
      scenes.forEach(scene => scene.add(mesh));
    });

    // Handle object removal from scenes
    this.eventBus.subscribe("scenes:multiple:objects:single:remove", ({ sceneIds, entityId }) => {
      const entity = Array.from(this.entities).find(e => e.id === entityId);
      if (!entity) return;

      const meshComp = entity.getComponent(ThreeMesh);
      if (!meshComp?.mesh) return;

      sceneIds.forEach(sceneId => {
        const scene = this.sceneCollection.get(sceneId);
        if (scene) {
          scene.remove(meshComp.mesh);
        }
      });
      // Clean up Three.js resources
      meshComp.mesh.geometry.dispose();
      if (meshComp.mesh.material) {
        if (Array.isArray(meshComp.mesh.material)) {
          meshComp.mesh.material.forEach(material => material.dispose());
        } else {
          meshComp.mesh.material.dispose();
        }
      }
    });

    // Update view collection
    this.eventBus.subscribe("view-collections:single:set", ({ viewCollection }) => {
      this.viewCollection = viewCollection;
    });

    // Listen for state updates from server (when not standalone)
    if (!this.isStandalone) {
      this.eventBus.subscribe("server:state:update", (state) => {
        this.applyServerState(state);
      });
    }
  }

  /**
   * Apply state update from server
   * Used when client is connected to remote server
   */
  applyServerState(state) {
    // This will be implemented in Phase 2
    // For now, just log
    log("Received server state update:", state);
  }

  async setupNetworking() {
    try {
      const clientId = this.stateStore.get('clientId');
      const clientType = this.stateStore.get('clientType') || 'control';

      this.networkClient = new NetworkClient(clientId, clientType);

      // Listen for state updates
      this.networkClient.on(MESSAGE_TYPES.INITIAL_STATE_SYNC, (msg) => {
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

  // NEW: Apply incremental state delta
  applyStateDelta(changes) {
    // If changes.created contains many entities, treat as full state
    log('[ClientWorld] Applying state delta:', changes);

    if (changes.created && changes.created.length > 0) {
      log('[ClientWorld] Creating', changes.created.length, 'entities');

      log('[ClientWorld] Entities applying:', this.entities.values());
      changes.created.forEach(entityData => {
        log('[ClientWorld] Entity data:', entityData);
        log('[ClientWorld] Type:', entityData.type, 'Position:', entityData.position);

        const existing = Array.from(this.entities).find(e => e.id === entityData.id);
        if (!existing) {
          log('[ClientWorld] Creating new entity...');
          const entity = this.createObject({
            type: entityData.type,
            args: {
              position: entityData.position,
              entityId: entityData.id
            }
          });
          log('[ClientWorld] Entity created with server ID:', entity.id);
        } else {
          log('[ClientWorld] Entity already exists:', entityData.id);
        }
      });

      log('[ClientWorld] Total entities now:', this.entities.size);
    }

    // Process updated entities (position changes, etc.)
    if (changes.updated && Array.isArray(changes.updated)) {
      changes.updated.forEach(updateData => {
        const entity = Array.from(this.entities).find(e => e.id === updateData.id);
        if (entity) {
          const transform = entity.getComponent(Transform);
          if (transform && updateData.position) {
            transform.position = { ...updateData.position };
          }
        }
      });
    }

    // Process deleted entities
    if (changes.deleted && Array.isArray(changes.deleted)) {
      changes.deleted.forEach(entityId => {
        const entity = Array.from(this.entities).find(e => e.id === entityId);
        if (entity) {
          this.removeEntity(entity);
        }
      });
    }

    log(`Applied state delta: ${changes.created?.length || 0} created, ` +
      `${changes.updated?.length || 0} updated, ${changes.deleted?.length || 0} deleted`);
  }

  /**
  * Send a place object command to the server
  * @param {number} primitiveType - Type of primitive (0=cube, 1=sphere, etc.)
  * @param {object} position - Position object { x, y, z }
  * @returns {Promise} Resolves when server acknowledges
  */
  async placeObjectViaNetwork(primitiveType, position) {
    if (!this.networkClient) {
      throw new Error('Network client not initialized');
    }

    if (!this.networkClient.isConnected) {
      throw new Error('Not connected to server');
    }

    try {
      log(`[ClientWorld] Sending PLACE_OBJECT command: type=${primitiveType}, position=`, position);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        { primitiveType, position }
      );

      log('[ClientWorld] PLACE_OBJECT acknowledged by server');
      return ack;
    } catch (err) {
      log('[ClientWorld] Error placing object via network:', err);
      throw err;
    }
  }

  /**
   * Send a remove object command to the server
   * @param {number} entityId - ID of the entity to remove
   * @returns {Promise} Resolves when server acknowledges
   */
  async removeObjectViaNetwork(entityId) {
    if (!this.networkClient) {
      throw new Error('Network client not initialized');
    }

    if (!this.networkClient.isConnected) {
      throw new Error('Not connected to server');
    }

    try {
      log(`[ClientWorld] Sending REMOVE_OBJECT command: entityId=${entityId}`);

      const ack = await this.networkClient.sendCommand(
        MESSAGE_TYPES.REMOVE_OBJECT,
        { entityId }
      );

      log('[ClientWorld] REMOVE_OBJECT acknowledged by server');
      return ack;
    } catch (err) {
      log('[ClientWorld] Error removing object via network:', err);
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
