if (import.meta.env.DEV) {
  localStorage.debug = 'app:*';
}
import * as THREE from 'three';
// import debug from "debug";
// import { SceneSystem } from "./ecs/systems/scene_system.js";
import { ObjectOwnership } from './ecs/components/object_ownership.js';

if (import.meta.env.DEV) {
  localStorage.debug = 'app:*';
}

import { application } from "./stimulus_application.js";
import { config } from "../config/default.js";

// UI controllers
import ModeController from "./controllers/mode_controller.js";
import PrimitivesController from "./controllers/primitives_controller.js";
import StatusController from "./controllers/status_controller.js";
import ToolsController from "./controllers/tools_controller.js";

// ECS core
import { Entity } from "./ecs/core/entity.js";
import { ClientWorld } from "./client_world.js";

// ECS components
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

// ECS systems
import { OSCSystem } from "./ecs/systems/osc_system.js";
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

// Domain services - Music
import { MetadataInterpreter } from "./domain/music/MetadataInterpreter.js";

// Domain services - Rules
import { RulesEngine } from './domain/rules/RulesEngine.js';
import defaultRules from './domain/rules/default-rules.json';

// Domain services - Visual
import { ObjectLibrary } from './domain/visual/ObjectLibrary.js';
import objectDefinitions from './domain/visual/object-library.json';
import { SceneDirector } from './domain/visual/SceneDirector.js';
import archetypeDefinitions from './domain/visual/archetype-definitions.json';

// Infrastructure
import { EventBus } from "./event_bus.js";
import { createCamera } from "./factories/camera.js";
import { createScene } from "./factories/scene.js";
import { StateStore, NETWORK_MODES } from './state_store.js';
import { startMemoryMonitoring, stopMemoryMonitoring } from "./utils/memory_monitor.js";

// Artist mode (Visual Mode) - user places objects
import { UserObjectPlacement } from "./user_object_placement.js";
import { PlacementPreview } from "./placement_preview.js";

// Input handlers
import { ViewportClickHandler } from "./event_handlers/viewport_click_handler.js";
import { ViewportRightClickHandler } from "./event_handlers/viewport_right_click_handler.js";
import { ViewportKeyHandler } from "./event_handlers/viewport_key_handler.js";

// Dev tools (tree-shaken in production)
import { MockOSCSender } from "./dev/MockOSCSender.js";
import { MetadataLogger } from "./dev/MetadataLogger.js";

let appInstance = null;

class App {
  constructor() {
    this.container = document.querySelector('#canvas-container');
    this.stateStore = new StateStore();
    this.eventBus = new EventBus();
    this.inputHandlers = [];

    // Expose globally for console access and Stimulus controllers
    window.app = this;

    // --- Rendering infrastructure ---
    const { sceneCollection, cameraCollection, mainViewCollection, viewCollections } =
      this._initialiseViewInfrastructure();

    // --- World ---
    this.world = this._initialiseWorld(sceneCollection, cameraCollection, mainViewCollection);

    // --- Domain services (Music -> Rules -> Visual) ---
    this._initialiseDomain();

    // --- ECS systems ---
    const viewSystem = this._initialiseSystems(sceneCollection, cameraCollection, viewCollections);

    // --- Artist mode infrastructure (Visual Mode) ---
    this._initialiseArtistMode(sceneCollection);

    // --- Input ---
    this._initialiseInput(viewSystem);

    // --- Dev tools ---
    if (import.meta.env.DEV) {
      this._initialiseDevTools(viewSystem);
    }

    // Finish world setup (requires viewSystem to be ready)
    this.world.setup(viewSystem);
    this.world.start();

    console.log('Generative 3D Music App initialised');
  }

  // ---------------------------------------------------------------------------
  // Initialisation helpers
  // ---------------------------------------------------------------------------

  /**
   * Create Three.js scenes, cameras, and the ECS view/collection entities.
   * @returns {{ sceneCollection, cameraCollection, mainViewCollection, viewCollections }}
   * @private
   */
  _initialiseViewInfrastructure() {
    const sceneCollection = new Map();
    const cameraCollection = new Map();
    const viewCollections = new Map();

    sceneCollection.set('main', createScene());
    cameraCollection.set('main', createCamera());

    const mainView = new Entity();
    mainView.addComponent(new View({
      viewId: 'main',
      sceneId: 'main',
      cameraId: 'main',
      viewport: {
        x: 0, y: 0,
        width: this.container.clientWidth,
        height: this.container.clientHeight
      }
    }));

    const mainViewCollection = new Entity();
    mainViewCollection.addComponent(new ViewCollection(true));
    mainViewCollection.getComponent(ViewCollection).views.push(mainView);

    viewCollections.set('main', mainViewCollection);

    return { sceneCollection, cameraCollection, mainViewCollection, viewCollections };
  }

  /**
   * Create and configure the ClientWorld.
   * @private
   */
  _initialiseWorld(sceneCollection, cameraCollection, mainViewCollection) {
    const networkMode = this.stateStore.get('networkMode');
    const world = new ClientWorld(
      this.container,
      this.stateStore,
      sceneCollection,
      cameraCollection,
      mainViewCollection,
      this.eventBus
    );
    world.isStandalone = networkMode === NETWORK_MODES.STANDALONE;
    return world;
  }

  /**
   * Initialise the Music -> Rules -> Visual domain service pipeline.
   * @private
   */
  _initialiseDomain() {
    // Music domain
    this.metadataInterpreter = new MetadataInterpreter(this.eventBus);

    // Visual domain - object library and scene director
    this.objectLibrary = new ObjectLibrary();
    this.objectLibrary.loadObjects(objectDefinitions);

    const defaultArchetype = config.scene?.defaultArchetype || 'geometric_void';
    this.sceneDirector = new SceneDirector(this.eventBus, this.objectLibrary, defaultArchetype);
    this.sceneDirector.loadArchetypes(archetypeDefinitions);

    // Rules domain
    this.rulesEngine = new RulesEngine(this.eventBus);
    this.rulesEngine.loadRules(defaultRules);
  }

  /**
   * Register all ECS systems with the world in execution order.
   * Returns the ViewSystem, which other setup steps depend on.
   * @private
   */
  _initialiseSystems(sceneCollection, cameraCollection, viewCollections) {
    const { world, eventBus, stateStore, metadataInterpreter, objectLibrary, sceneDirector } = this;

    const viewSystem = new ViewSystem(world, eventBus, sceneCollection, cameraCollection, viewCollections);

    // Note on ordering: DespawnAnimationSystem -> BehaviourSystem -> TransformSystem
    // ensures despawn has the final word on transforms before Three.js sync.
    world.addSystem(viewSystem);
    world.addSystem(new ThreeObjectCleanupSystem(world, sceneCollection));
    world.addSystem(new SceneSystem(world, eventBus, sceneCollection));
    world.addSystem(new ThreeAmbientLightSystem(world, sceneCollection));
    world.addSystem(new DespawnAnimationSystem(world));
    world.addSystem(new BehaviourSystem(world));
    world.addSystem(new TransformSystem(world));
    world.addSystem(new ThreeDirectionalLightSystem(world, sceneCollection));
    world.addSystem(new ThreePointLightSystem(world, sceneCollection));

    this.oscSystem = new OSCSystem(world, eventBus, stateStore, metadataInterpreter);
    world.addSystem(this.oscSystem);

    world.addSystem(new CursorSystem(world, stateStore, eventBus, viewSystem, sceneCollection, cameraCollection));
    world.addSystem(new SnapPointSystem(world, eventBus, sceneCollection));

    this.proceduralGenSystem = new ProceduralGenerationSystem(world, eventBus, objectLibrary, sceneDirector);
    world.addSystem(this.proceduralGenSystem);

    // Lights as ECS entities (registered after systems so systems can pick them up)
    this._initialiseLightEntities();

    return viewSystem;
  }

  /**
   * Create the three default light entities: ambient, directional, and accent point light.
   * Light parameters are read from config so values stay in one place.
   * @private
   */
  _initialiseLightEntities() {
    const { world } = this;
    const lightCfg = config.rendering.lights;

    const ambientLight = world.createEntity();
    ambientLight
      .addComponent(new ThreeObject())
      .addComponent(new ThreeLight({ color: lightCfg.ambient.color, intensity: lightCfg.ambient.intensity }))
      .addComponent(new ThreeAmbientLight())
      .addComponent(new SceneAssignment(['main']));

    const { directional } = lightCfg;
    const directionalLight = world.createEntity();
    directionalLight
      .addComponent(new ThreeObject())
      .addComponent(new ThreeLight({ color: directional.color, intensity: directional.intensity }))
      .addComponent(new ThreeDirectionalLight())
      .addComponent(new ThreeDirectionalLightTarget())
      .addComponent(new ThreeLightShadow())
      .addComponent(new Transform(directional.position.x, directional.position.y, directional.position.z))
      .addComponent(new SceneAssignment(['main']));

    const { accent } = lightCfg;
    const accentLight = world.createEntity();
    accentLight
      .addComponent(new ThreeObject())
      .addComponent(new ThreeLight({ color: accent.color, intensity: accent.intensity }))
      .addComponent(new ThreePointLight({ distance: accent.distance }))
      .addComponent(new Transform(accent.position.x, accent.position.y, accent.position.z))
      .addComponent(new SceneAssignment(['main']));

    // Retain references so Phase 2 lighting system can find them if needed
    this.lightEntities = { ambientLight, directionalLight, accentLight };
  }

  /**
   * Initialise Artist Mode (Visual Mode) - the user-places-objects pathway.
   * Kept isolated so it can be extended or disabled independently of Musical Mode.
   * @private
   */
  _initialiseArtistMode(sceneCollection) {
    this.userObjectPlacement = new UserObjectPlacement(this.stateStore, this.eventBus);
    this.placementPreview = new PlacementPreview(this.stateStore, this.eventBus, this.world, sceneCollection);
  }

  /**
   * Attach viewport input handlers.
   * @private
   */
  _initialiseInput(viewSystem) {
    const canvas = this.world.renderer.domElement;
    this.inputHandlers.push(
      new ViewportClickHandler(canvas, viewSystem, this.eventBus),
      new ViewportRightClickHandler(canvas, viewSystem, this.eventBus, this.world),
      new ViewportKeyHandler(this.eventBus)
    );
  }

  /**
   * Initialise development-only tooling: mock OSC sender, metadata logger,
   * memory inspector, and console API exposure.
   * Everything in this method is tree-shaken from production builds.
   * @private
   */
  _initialiseDevTools(viewSystem) {
    this.mockOSC = new MockOSCSender(this.oscSystem);
    this.metadataLogger = new MetadataLogger(this.eventBus);

    // Expose domain objects on window for console access
    window.mockOSC = this.mockOSC;
    window.oscSystem = this.oscSystem;
    window.metadataLogger = this.metadataLogger;
    window.rulesEngine = this.rulesEngine;
    window.objectLibrary = this.objectLibrary;
    window.sceneDirector = this.sceneDirector;
    window.proceduralGenSystem = this.proceduralGenSystem;

    // Memory inspection helper
    window.app.memoryStats = async () => this._collectMemoryStats();

    // Debug event logging
    this.eventBus.subscribe('rules:commands:generated', ({ commands }) => {
      console.log(`[App] Rules generated ${commands.length} command(s):`, commands);
    });

    this._printDevConsoleGuide();
  }

  /**
   * Collect memory statistics using the best available browser API.
   * @returns {Promise<Object>}
   * @private
   */
  async _collectMemoryStats() {
    console.log('Checking memory...');

    if (typeof performance !== 'undefined' &&
        typeof performance.measureUserAgentSpecificMemory === 'function') {
      try {
        const memory = await performance.measureUserAgentSpecificMemory();
        let totalBytes = 0;
        const breakdown = {};
        for (const entry of (memory.breakdown ?? [])) {
          totalBytes += entry.bytes;
          const type = entry.types?.join('/') || 'unknown';
          breakdown[type] = (entry.bytes / 1024 / 1024).toFixed(2) + ' MB';
        }
        const stats = { api: 'modern', total: (totalBytes / 1024 / 1024).toFixed(2) + ' MB', breakdown };
        console.log('Memory Stats (modern API):', stats);
        return stats;
      } catch (err) {
        console.warn('Modern memory API failed:', err.message);
      }
    }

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

    const stats = {
      api: 'none',
      entities: this.world?.entities?.size || 0,
      systems: this.world?.systems?.size || 0,
      subscriptions: this.eventBus?.listeners?.size || 0,
      note: 'No memory API available  showing object counts'
    };
    console.log('App State:', stats);
    return stats;
  }

  /**
   * Print the developer console quick-reference guide.
   * @private
   */
  _printDevConsoleGuide() {
    const hr = '='.repeat(60);
    console.log(hr);
    console.log('DEVELOPMENT MODE  Console API');
    console.log(hr);
    console.log('Musical Mode (Sonic Pi ? visuals):');
    console.log('  mockOSC.performanceStart()');
    console.log('  mockOSC.loopStart({ id: "test", intensity: 0.8 })');
    console.log('  mockOSC.runSimpleSequence()');
    console.log('');
    console.log('Artist Mode (user ? OSC):');
    console.log('  mockOSC.createObject({ type: "cube", x: 0, y: 1, z: 0 })');
    console.log('  mockOSC.testControlMessages()');
    console.log('');
    console.log('Domain stats:');
    console.log('  rulesEngine.getStats()');
    console.log('  sceneDirector.getState()');
    console.log('  proceduralGenSystem.getStats()');
    console.log('  objectLibrary.getStats()');
    console.log('  proceduralGenSystem.placementRegistry.getAvailableAlgorithms()');
    console.log('');
    console.log('Metadata:');
    console.log('  oscSystem.getMetadataStats()');
    console.log('  metadataLogger.getEvents()');
    console.log('');
    console.log('Memory:');
    console.log('  await app.memoryStats()');
    console.log(hr);
  }

  // ---------------------------------------------------------------------------
  // Disposal
  // ---------------------------------------------------------------------------

  /**
   * Release all resources. Called on page unload or manual teardown.
   */
  dispose() {
    console.log('[App] Starting cleanup...');

    // Dev tools first (no dependencies on world)
    this.metadataLogger?.destroy();
    this.metadataLogger = null;
    this.mockOSC?.stopSequence();
    this.mockOSC = null;

    // Domain services
    this.rulesEngine?.dispose();
    this.rulesEngine = null;
    this.sceneDirector?.dispose();
    this.sceneDirector = null;

    // World (also disposes all registered systems)
    this.world?.stop();

    // Input handlers
    this.inputHandlers.forEach(h => h.dispose?.());
    this.inputHandlers = [];

    // Artist Mode
    this.placementPreview?.dispose();
    this.placementPreview = null;
    this.userObjectPlacement?.dispose();
    this.userObjectPlacement = null;

    // Event bus and state
    this.eventBus?.clear();
    this.stateStore?.dispose();

    console.log('[App] Cleanup complete');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  appInstance = new App();

  // Register Stimulus controllers
  application.register('mode', ModeController);
  application.register('primitives', PrimitivesController);
  application.register('status', StatusController);
  application.register('tools', ToolsController);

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
