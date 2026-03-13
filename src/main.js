if (import.meta.env.DEV) {
  localStorage.debug = 'app:*';
}
import * as THREE from 'three';
import { application } from "./stimulus_application.js";
// import debug from "debug";
import { config } from "../config/default.js";
import ModeController from "./controllers/mode_controller.js";
import PrimitivesController from "./controllers/primitives_controller.js";
import StatusController from "./controllers/status_controller.js";
import ToolsController from "./controllers/tools_controller.js";

import { Entity } from "./ecs/core/entity.js";
import { ClientWorld } from "./client_world.js";

import { SceneAssignment } from "./ecs/components/scene_assignment.js";
import { ThreeDirectionalLight } from "./ecs/components/three_directional_light.js";
import { ThreeDirectionalLightTarget } from "./ecs/components/three_directional_light_target.js";
import { ThreeAmbientLight } from "./ecs/components/three_ambient_light.js";
import { ThreeObject } from "./ecs/components/three_object.js";
import { ThreeLight } from "./ecs/components/three_light.js";
import { ThreeLightShadow } from "./ecs/components/three_light_shadow.js";
import { ThreePointLight } from "./ecs/components/three_point_light.js";
import { Transform } from "./ecs/components/transform.js";
import { View } from "./ecs/components/view.js";
import { ViewCollection } from "./ecs/components/view_collection.js";

import { OSCSystem } from "./ecs/systems/osc_system.js";
import { MetadataInterpreter } from "./domain/music/MetadataInterpreter.js";
import { MockOSCSender } from "./dev/MockOSCSender.js";
import { MetadataLogger } from "./dev/MetadataLogger.js";
// import { SceneSystem } from "./ecs/systems/scene_system.js";
import { ThreeDirectionalLightSystem } from "./ecs/systems/three_directional_light_system.js";
import { ThreeAmbientLightSystem } from "./ecs/systems/three_ambient_light_system.js";
import { ThreePointLightSystem } from "./ecs/systems/three_point_light_system.js";
import { TransformSystem } from './ecs/systems/transform_system.js';
import { BehaviourSystem } from './ecs/systems/behaviour_system.js';
import { DespawnAnimationSystem } from './ecs/systems/despawn_animation_system.js';
import { ViewSystem } from "./ecs/systems/view_system.js";
import { ThreeObjectCleanupSystem } from "./ecs/systems/three_object_cleanup_system.js";
import { SceneSystem } from "./ecs/systems/scene_system.js";
import { CursorSystem } from "./ecs/systems/cursor_system.js";
import { SnapPointSystem } from "./ecs/systems/snap_point_system.js";
import { ProceduralGenerationSystem } from './ecs/systems/procedural_generation_system.js';
import { ObjectOwnership } from './ecs/components/object_ownership.js';

import { EventBus } from "./event_bus.js";
import { createCamera } from "./factories/camera.js";
import { createScene } from "./factories/scene.js";
// import { SceneManager } from './scene_manager.js';
import { ViewportClickHandler } from "./event_handlers/viewport_click_handler.js";
import { ViewportRightClickHandler } from "./event_handlers/viewport_right_click_handler.js";
import { ViewportKeyHandler } from "./event_handlers/viewport_key_handler.js";
import { StateStore } from './state_store.js';
import { UserObjectPlacement } from "./user_object_placement.js";
import { PlacementPreview } from "./placement_preview.js";
// import { ObjectManager } from './object_manager.js';
import { ObjectLibrary } from './domain/visual/ObjectLibrary.js';
import objectDefinitions from './domain/visual/object-library.json';
import { SceneDirector } from './domain/visual/SceneDirector.js';
import archetypeDefinitions from './domain/visual/archetype-definitions.json';

import { NETWORK_MODES } from "./state_store.js";
import { startMemoryMonitoring, stopMemoryMonitoring } from "./utils/memory_monitor.js";
import { RulesEngine } from './domain/rules/RulesEngine.js';
import defaultRules from './domain/rules/default-rules.json';

let appInstance = null;

class App {
  constructor() {
    this.container = document.querySelector('#canvas-container');
    this.stateStore = new StateStore();
    this.eventBus = new EventBus();
    window.app = this;

    const [sceneCollection, cameraCollection, mainViewCollection, viewCollections] = this.initialiseViewRelatedObjects();
    const networkMode = this.stateStore.get('networkMode'); // 'standalone' by default
    const isStandalone = networkMode === NETWORK_MODES.STANDALONE;

    this.world = new ClientWorld(
      this.container,
      this.stateStore,
      sceneCollection,
      cameraCollection,
      mainViewCollection,
      this.eventBus
    );
    this.world.isStandalone = isStandalone;

    this.userObjectPlacement = new UserObjectPlacement(this.stateStore, this.eventBus);
    this.placementPreview = new PlacementPreview(this.stateStore, this.eventBus, this.world, sceneCollection);
    this.inputHandlers = [];

    this.objectLibrary = new ObjectLibrary();
    this.objectLibrary.loadObjects(objectDefinitions);

    const defaultArchetype = config.scene?.defaultArchetype || 'geometric_void';
    this.sceneDirector = new SceneDirector(
      this.eventBus,
      this.objectLibrary,
      defaultArchetype
    );
    this.sceneDirector.loadArchetypes(archetypeDefinitions);

    this.rulesEngine = new RulesEngine(this.eventBus);
    this.rulesEngine.loadRules(defaultRules);

    this.proceduralGenSystem = new ProceduralGenerationSystem(
      this.world,
      this.eventBus,
      this.objectLibrary,
      this.sceneDirector
    );
    this.world.addSystem(this.proceduralGenSystem);

    if (import.meta.env.DEV) {
      // Add memory inspection helper
      window.app.memoryStats = async () => {
        console.log('Checking memory...');

        // Try modern API first
        if (typeof performance !== 'undefined' && 
            typeof performance.measureUserAgentSpecificMemory === 'function') {
          try {
            const memory = await performance.measureUserAgentSpecificMemory();

            let totalBytes = 0;
            const breakdown = {};

            if (memory.breakdown) {
              for (const entry of memory.breakdown) {
                totalBytes += entry.bytes;
                const type = entry.types?.join('/') || 'unknown';
                breakdown[type] = (entry.bytes / 1024 / 1024).toFixed(2) + ' MB';
              }
            }

            const stats = {
              api: 'modern',
              total: (totalBytes / 1024 / 1024).toFixed(2) + ' MB',
              breakdown
            };

            console.log('Memory Stats (modern API):', stats);
            return stats;
          } catch (err) {
            console.warn('Modern API failed:', err.message);
          }
        }

        // Try legacy API
        if (typeof performance !== 'undefined' && performance.memory) {
          const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2) + ' MB';

          const stats = {
            api: 'legacy (deprecated)',
            used: mb(performance.memory.usedJSHeapSize),
            total: mb(performance.memory.totalJSHeapSize),
            limit: mb(performance.memory.jsHeapSizeLimit),
            percentage: ((performance.memory.usedJSHeapSize / performance.memory.jsHeapSizeLimit) * 100).toFixed(1) + '%'
          };

          console.log('Memory Stats (legacy API):', stats);
          return stats;
        }

        // Fallback: show app state
        const stats = {
          api: 'none',
          entities: this.world?.entities?.size || 0,
          systems: this.world?.systems?.size || 0,
          subscriptions: this.eventBus?.listeners?.size || 0,
          note: 'No memory API available - showing object counts'
        };

        console.log('App State:', stats);
        return stats;
      };
    }

    const [ambientLight, directionalLight, accentLight] = this.initialiseLights();

    const viewSystem = new ViewSystem(this.world, this.eventBus, sceneCollection, cameraCollection, viewCollections);
    this.world.addSystem(viewSystem);
    this.world.addSystem(new ThreeObjectCleanupSystem(this.world, sceneCollection));
    this.world.addSystem(new SceneSystem(this.world, this.eventBus, sceneCollection));
    this.world.addSystem(new ThreeAmbientLightSystem(this.world, sceneCollection));
    this.world.addSystem(new DespawnAnimationSystem(this.world));
    this.world.addSystem(new BehaviourSystem(this.world));
    this.world.addSystem(new TransformSystem(this.world));
    this.world.addSystem(new ThreeDirectionalLightSystem(this.world, sceneCollection));
    this.world.addSystem(new ThreePointLightSystem(this.world, sceneCollection));
    this.metadataInterpreter = new MetadataInterpreter(this.eventBus);
    this.oscSystem = new OSCSystem(this.world, this.eventBus, this.stateStore, this.metadataInterpreter);
    this.world.addSystem(this.oscSystem);
    this.world.addSystem(new CursorSystem(this.world, this.stateStore, this.eventBus, viewSystem, sceneCollection, cameraCollection));
    this.world.addSystem(new SnapPointSystem(this.world, this.eventBus, sceneCollection));
    // this.rulesManager = new RulesManager();

    if (import.meta.env.DEV) {
      this.mockOSC = new MockOSCSender(this.oscSystem);
      this.metadataLogger = new MetadataLogger(this.eventBus);

      // Expose to window
      window.mockOSC = this.mockOSC;
      window.oscSystem = this.oscSystem;
      window.metadataLogger = this.metadataLogger;
      window.rulesEngine = this.rulesEngine;
      window.objectLibrary = this.objectLibrary;

      console.log('Object Library:');
      console.log('  objectLibrary.getStats()');
      console.log('  objectLibrary.query({ category: "geometric" })');
      console.log('  objectLibrary.getRandom({ tags: ["basic"] }, 3)');
      console.log('='.repeat(60));

      window.sceneDirector = this.sceneDirector;
      console.log('Scene Director:');
      console.log('  sceneDirector.getState()');
      console.log('  sceneDirector.getStats()');
      console.log('  sceneDirector.changeArchetype("organic_flow", 8.0)');
      console.log('='.repeat(60));

      window.proceduralGenSystem = this.proceduralGenSystem;
      console.log('Procedural Generation:');
      console.log('  proceduralGenSystem.getStats()');
      console.log('  proceduralGenSystem.placementManager.getAvailableAlgorithms()');
      console.log('='.repeat(60));

      console.log('DEVELOPMENT MODE: Mock OSC Sender Available');
      console.log('='.repeat(60));
      console.log('Musical Mode messages (new):');
      console.log('  mockOSC.performanceStart()');
      console.log('  mockOSC.loopStart({ id: "test", intensity: 0.8 })');
      console.log('  mockOSC.runSimpleSequence()');
      console.log('');
      console.log('Control messages (existing):');
      console.log('  mockOSC.createObject({ type: "cube", x: 0, y: 1, z: 0 })');
      console.log('  mockOSC.testControlMessages()');
      console.log('');
      console.log('Stats:');
      console.log('  oscSystem.getMetadataStats()');
      console.log('  metadataLogger.getEvents()');
      console.log('='.repeat(60));

      this.eventBus.subscribe('rules:commands:generated', ({ commands }) => {
        console.log(`[App] Rules generated ${commands.length} commands:`, commands);
      });
    }
    this.setupEventListeners(this.world.renderer.domElement, viewSystem, this.eventBus);

    // We can also set up ECS event listeners in the world now (we needed to wait until viewSystem was created).
    this.world.setup(viewSystem);
    this.world.start();
    console.log('Generative 3D Music App initialized');
  }

  initialiseMainViewCollection() {
    const mainView = this.initialiseView(
      {
        viewId: "main",
        sceneId: "main",
        cameraId: "main",
        viewport: { x: 0, y: 0, width: this.container.clientWidth, height: this.container.clientHeight }
      }
    );
    const mainViewCollection = this.initialiseViewCollection(true);
    const viewCollectionComp = mainViewCollection.getComponent(ViewCollection);
    viewCollectionComp.views.push(mainView);

    return mainViewCollection;
  }

  initialiseViewCollection(active) {
    const viewCollection = new Entity();
    viewCollection.addComponent(new ViewCollection(active));

    return viewCollection;
  }

  initialiseView({ viewId, sceneId, cameraId, viewport }) {
    const view = new Entity();
    view.addComponent(new View({ viewId, sceneId, cameraId, viewport }));

    return view;
  }

  initialiseViewRelatedObjects() {
    const sceneCollection = new Map();
    const cameraCollection = new Map();
    const viewCollections = new Map();

    sceneCollection.set("main", createScene());
    cameraCollection.set("main", createCamera());
    const mainViewCollection = this.initialiseMainViewCollection();
    viewCollections.set("main", mainViewCollection);

    // const sceneSystem = new SceneSystem(this.world, this.eventBus, sceneCollection);

    return [ sceneCollection, cameraCollection, mainViewCollection, viewCollections ];
  }

  initialiseLights() {
    const ambientLight = this.world.createEntity();
    ambientLight.addComponent(new ThreeObject())
                .addComponent(new ThreeLight({ colour: 0x808080, intensity: 0.8 }))
                .addComponent(new ThreeAmbientLight())
                .addComponent(new SceneAssignment([ "main" ]));
    const directionalLight = this.world.createEntity();
    directionalLight.addComponent(new ThreeObject())
                    .addComponent(new ThreeLight({ color: 0xffffff, intensity: 1 }))
                    .addComponent(new ThreeDirectionalLight())
                    .addComponent(new ThreeDirectionalLightTarget())
                    .addComponent(new ThreeLightShadow())
                    .addComponent(new Transform(10, 10, 5))
                    .addComponent(new SceneAssignment([ "main" ]));

    const accentLight = this.world.createEntity();
    accentLight.addComponent(new ThreeObject())
               .addComponent(new ThreeLight({ color: 0x0066ff, intensity: 0.5 }))
               .addComponent(new ThreePointLight({ distance: 30 }))
               .addComponent(new Transform(-10, 5, 10))
               .addComponent(new SceneAssignment([ "main" ]));
    return [ ambientLight, directionalLight, accentLight ];
  }

  setupEventListeners(canvas, viewSystem, eventBus) {
    // Need to figure out where to put eventListeners that set the current view.

    // Canvas click events for object placement
    this.inputHandlers.push(
      new ViewportClickHandler(canvas, viewSystem, eventBus),
      new ViewportRightClickHandler(canvas, viewSystem, eventBus, this.world),
      new ViewportKeyHandler(eventBus)
    );
    // Handle window resize
    // window.addEventListener('resize', () => {
    //   this.sceneManager.handleWindowResize();
    // });
  }

  /**
   * Clean up all resources when app is shutting down
   */
  dispose() {
    console.log('[App] Starting cleanup...');

    if (this.metadataLogger) {
      this.metadataLogger.destroy();
      this.metadataLogger = null;
    }

    if (this.mockOSC) {
      this.mockOSC.stopSequence();
      this.mockOSC = null;
    }

    if (this.rulesEngine) {
      this.rulesEngine.dispose();
      this.rulesEngine = null;
    }

    if (this.sceneDirector) {
      this.sceneDirector.dispose();
      this.sceneDirector = null;
    }

    // 1. Stop the world (also cleans up systems and subscriptions)
    if (this.world) {
      this.world.stop();
    }

    // 2. Dispose input handlers
    this.inputHandlers.forEach(handler => {
      if (handler.dispose) {
        handler.dispose();
      }
    });
    this.inputHandlers = [];

    // 3. Dispose placement preview
    if (this.placementPreview) {
      this.placementPreview.dispose();
      this.placementPreview = null;
    }

    // 4. Dispose user object placement
    if (this.userObjectPlacement) {
      this.userObjectPlacement.dispose();
      this.userObjectPlacement = null;
    }

    // 5. Clear event bus
    if (this.eventBus) {
      this.eventBus.clear();
    }

    // 6. Dispose state store
    if (this.stateStore) {
      this.stateStore.dispose();
    }

    console.log('[App] Cleanup complete');
  }
}

// Initialize the application when the DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  appInstance = new App();
  application.register("mode", ModeController);
  application.register("primitives", PrimitivesController);
  application.register("status", StatusController);
  application.register("tools", ToolsController);

  if (import.meta.env.DEV) {
    console.log('🔍 Memory monitoring enabled');
    startMemoryMonitoring(5000); // Sample every 5 seconds
  }
});

window.addEventListener('beforeunload', () => {
  if (appInstance && !appInstance._isDisposed) {
    if (import.meta.env.DEV) {
      console.log('[App] Page unloading, cleaning up...');
      stopMemoryMonitoring();
    }
    appInstance.dispose();
  }
});
