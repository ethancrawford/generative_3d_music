if (import.meta.env.DEV) {
  localStorage.debug = 'app:*';
}
import * as THREE from 'three';
import { application } from "./stimulus_application.js";
// import debug from "debug";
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
import { ThreeLight } from "./ecs/components/three_light.js";
import { ThreeLightShadow } from "./ecs/components/three_light_shadow.js";
import { ThreePointLight } from "./ecs/components/three_point_light.js";
import { Transform } from "./ecs/components/transform.js";
import { View } from "./ecs/components/view.js";
import { ViewCollection } from "./ecs/components/view_collection.js";

import { OSCSystem } from "./ecs/systems/osc_system.js";
// import { SceneSystem } from "./ecs/systems/scene_system.js";
import { ThreeDirectionalLightSystem } from "./ecs/systems/three_directional_light_system.js";
import { ThreeAmbientLightSystem } from "./ecs/systems/three_ambient_light_system.js";
import { ThreePointLightSystem } from "./ecs/systems/three_point_light_system.js";
import { TransformSystem } from './ecs/systems/transform_system.js';
import { ViewSystem } from "./ecs/systems/view_system.js";
import { EntityCleanupSystem } from "./ecs/systems/entity_cleanup_system.js";
import { SceneSystem } from "./ecs/systems/scene_system.js";
import { CursorSystem } from "./ecs/systems/cursor_system.js";
import { SnapPointSystem } from "./ecs/systems/snap_point_system.js";

import { EventBus } from "./event_bus.js";
import { createCamera } from "./factories/camera.js";
import { createScene } from "./factories/scene.js";
// import { OSCManager } from './osc_manager.js';
// import { SceneManager } from './scene_manager.js';
// import { UIManager } from './ui_manager.js';
import { ViewportClickHandler } from "./event_handlers/viewport_click_handler.js";
import { ViewportRightClickHandler } from "./event_handlers/viewport_right_click_handler.js";
import { ViewportKeyHandler } from "./event_handlers/viewport_key_handler.js";
import { StateStore } from './state_store.js';
import { UserObjectPlacement } from "./user_object_placement.js";
import { PlacementPreview } from "./placement_preview.js";
// import { ObjectManager } from './object_manager.js';
import { NETWORK_MODES } from "./state_store.js";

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

    const [ambientLight, directionalLight, accentLight] = this.initialiseLights();

    const viewSystem = new ViewSystem(this.world, this.eventBus, sceneCollection, cameraCollection, viewCollections);
    this.world.addSystem(viewSystem);
    this.world.addSystem(new EntityCleanupSystem(this.world, sceneCollection));
    this.world.addSystem(new SceneSystem(this.world, this.eventBus, sceneCollection));
    this.world.addSystem(new ThreeAmbientLightSystem(this.world, sceneCollection));
    this.world.addSystem(new TransformSystem(this.world));
    this.world.addSystem(new ThreeDirectionalLightSystem(this.world, sceneCollection));
    this.world.addSystem(new ThreePointLightSystem(this.world, sceneCollection));
    this.world.addSystem(new OSCSystem(this.world, this.eventBus));
    this.world.addSystem(new CursorSystem(this.world, this.stateStore, this.eventBus, viewSystem, sceneCollection, cameraCollection));
    this.world.addSystem(new SnapPointSystem(this.world, this.eventBus, sceneCollection));
    // this.rulesManager = new RulesManager();

    this.initializeManagers();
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
    ambientLight.addComponent(new ThreeLight({ colour: 0x808080, intensity: 0.8 }))
                .addComponent(new ThreeAmbientLight())
                .addComponent(new SceneAssignment([ "main" ]));
    const directionalLight = this.world.createEntity();
    directionalLight.addComponent(new ThreeLight({ color: 0xffffff, intensity: 1 }))
                    .addComponent(new ThreeDirectionalLight())
                    .addComponent(new ThreeDirectionalLightTarget())
                    .addComponent(new ThreeLightShadow())
                    .addComponent(new Transform(10, 10, 5))
                    .addComponent(new SceneAssignment([ "main" ]));

    const accentLight = this.world.createEntity();
    accentLight.addComponent(new ThreeLight({ color: 0x0066ff, intensity: 0.5 }))
               .addComponent(new ThreePointLight({ distance: 30 }))
               .addComponent(new Transform(-10, 5, 10))
               .addComponent(new SceneAssignment([ "main" ]));
    return [ ambientLight, directionalLight, accentLight ];
  }

  initializeManagers() {
    // Initialize Three.js scene
    // this.sceneManager = new SceneManager();

    // Initialize object management
    // this.objectManager = new ObjectManager(this.sceneManager);

    // Initialize OSC communication
    // this.oscManager = new OSCManager();
    this.oscSystem = new OSCSystem(this.world, this.eventBus);

    // Initialize UI management
    // this.uiManager = new UIManager(this);

    // Connect managers
    // this.objectManager.setOSCManager(this.oscManager);
    // this.oscManager.setObjectManager(this.objectManager);
  }

  setupEventListeners(canvas, viewSystem, eventBus) {
    // Need to figure out where to put eventListeners that set the current view.

    // Canvas click events for object placement
    new ViewportClickHandler(canvas, viewSystem, eventBus);
    new ViewportRightClickHandler(canvas, viewSystem, eventBus, this.world);
    new ViewportKeyHandler(eventBus);
    // Handle window resize
    // window.addEventListener('resize', () => {
    //   this.sceneManager.handleWindowResize();
    // });
  }
}

// Initialize the application when the DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new App();
  application.register("mode", ModeController);
  application.register("primitives", PrimitivesController);
  application.register("status", StatusController);
  application.register("tools", ToolsController);
  // application.register("world", WorldController);
});

