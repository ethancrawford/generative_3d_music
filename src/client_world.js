// src/client_world.js
import { createOrbitControls } from "./factories/orbit_controls.js";
import { createRenderer } from "./factories/renderer.js";
import { infiniteGrid } from "./factories/grid.js";
import { CoreWorld } from "../server/simulation/core_world.js";
import { ViewCollection } from "./ecs/components/view_collection.js";
import { View } from "./ecs/components/view.js";
import { ThreeMesh } from "./ecs/components/three_mesh.js";

/**
 * ClientWorld - Wraps CoreWorld with rendering capabilities
 * This runs in the browser and adds Three.js rendering to the simulation
 */
class ClientWorld extends CoreWorld {
  constructor(container, stateStore, sceneCollection, cameraCollection, viewCollection, eventBus) {
    super(stateStore, eventBus);

    // Rendering-specific properties
    this.renderer = createRenderer();
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.viewCollection = viewCollection;
    this.orbitControls = [];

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
    console.log("Received server state update:", state);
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

  /**
   * Override: Add rendering systems check
   */
  addSystem(system) {
    // Check if this system should run on client
    const runOn = system.constructor.runOn || ['server', 'client'];

    if (!runOn.includes('client')) {
      console.log(`Skipping system ${system.constructor.name} - not configured for client`);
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
    console.log("Connecting to server:", serverUrl);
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
    console.log("Disconnecting from server, returning to standalone mode");
    this.isStandalone = true;
    this.isAuthoritative = true;

    // Restart local simulation
    super.start();
  }
}

export { ClientWorld };
