import { Clock } from "three";
import debug from "debug";
import { createOrbitControls } from "./factories/orbit_controls.js";
import { createRenderer } from "./factories/renderer.js";
import { primitiveFactories } from "./factories/primitives.js";
// import { Resizer } from "../../factories/resizer.js";
import { Active } from "./ecs/components/active.js";
import { Lifecycle } from "./ecs/components/lifecycle.js";
import { SceneAssignment } from "./ecs/components/scene_assignment.js";
import { SnapPoint } from "./ecs/components/snap_point.js";
import { Snappable } from "./ecs/components/snappable.js";
import { Transform } from "./ecs/components/transform.js";
import { ViewCollection } from "./ecs/components/view_collection.js";
import { View } from "./ecs/components/view.js";
import { Entity } from "./ecs/core/entity.js";
import { OSCEmitter } from "./ecs/components/osc_emitter.js";
import { ThreeMesh } from "./ecs/components/three_mesh.js";
import { infiniteGrid } from "./factories/grid.js";
import { TOOLS, PRIMITIVES } from "./state_store.js";
import { PrimitiveType } from "./ecs/components/primitive_type.js";

const log = debug("app:world");
log.log = console.log.bind(console);

class World {
  constructor(container, stateStore, sceneCollection, cameraCollection, viewCollection, eventBus) {
    this.entities = new Set();
    this.systems = new Set();
    this.stateStore = stateStore;
    this.eventBus = eventBus;
    this.renderer = createRenderer();
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.viewCollection = viewCollection;
    this.clock = new Clock();
    this.orbitControls = [];
    container.append(this.renderer.domElement);
    //const resizer = new Resizer(container, this.camera, this.renderer);
  }

  setup(viewSystem) {
    this.viewSystem = viewSystem;
    this.initialiseECSEventListeners(viewSystem);
    const views = viewSystem.getScenesAndCamerasFromViewCollection(this.viewCollection);
    views.forEach(([ scene, camera ]) => {
      scene.add(infiniteGrid);
      this.orbitControls.push(createOrbitControls(camera, this.renderer.domElement));
      return true;
    });

    this.performInitialSystemSetup();
  }

  performInitialSystemSetup() {
    // Run each system once to set up initial scene state (lights, etc.)
    for (const system of this.systems) {
      system.update(0); // Delta time 0 for setup
    }
  }

  initialiseECSEventListeners(viewSystem) {
    this.eventBus.subscribe("objects:placement:cursor", (createData) => {
      const entity = this.createObject(createData);
      const mesh = entity.getComponent(ThreeMesh).mesh;
      const scenes = viewSystem.getScenesFromViewCollection(this.viewCollection);
      scenes.forEach(scene => scene.add(mesh));
      this.eventBus.emit("objects:entity:created", { entity });
      this.eventBus.emit("objects:count:changed", this.countPrimitives());
    });
    this.eventBus.subscribe("objects:placement:preview", (createData) => {
      const entity = this.createObject(createData);
      const mesh = entity.getComponent(ThreeMesh).mesh;
      const scenes = viewSystem.getScenesFromViewCollection(this.viewCollection);
      scenes.forEach(scene => scene.add(mesh));
      this.eventBus.emit("objects:entity:created", { entity });
      this.eventBus.emit("objects:count:changed", this.countPrimitives());
    });
    this.eventBus.subscribe("objects:single:remove", (data) => {
      this.orbitControls.forEach(controls => controls.enabled = false);
      const success = this.removeObject(data);
      this.orbitControls.forEach(controls => controls.enabled = true);

      if (success) {
        this.eventBus.emit("objects:count:changed", this.countPrimitives());
      }
    });
    // Does this need to query ViewSystem to set by id?
    this.eventBus.subscribe("view-collections:single:set", ({ viewCollection }) => {
      this.viewCollection = viewCollection;
    });
  }

  createEntity(active = true) {
    let entity = new Entity().addComponent(new Lifecycle());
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
    // Check existing entities for this system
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
    let entity = this.createEntity().addComponent(new SceneAssignment([ "main" ]));
    const { factories, snapDefs } = primitiveFactories[type] || primitiveFactories[PRIMITIVES.CUBE];
    entity = factories['component'](entity, args).addComponent(new PrimitiveType(type))
                                  .addComponent(new OSCEmitter("/objects/single/update"))
                                  .addComponent(new Snappable());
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
      entity.getComponent(Snappable).snapPointEntityIds.push(snapPointEntity.id)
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
    // Remove from scene
    const meshComp = objectData.getComponent(ThreeMesh);
    const sceneIds = objectData.getComponent(SceneAssignment)?.sceneIds || [];

    this.eventBus.emit("scenes:multiple:objects:single:remove", { sceneIds, mesh: meshComp.mesh });

    // Clean up geometry and material if needed
    meshComp.mesh.geometry.dispose();
    if (meshComp.mesh.material) {
      if (Array.isArray(meshComp.mesh.material)) {
        meshComp.mesh.material.forEach(material => material.dispose());
      } else {
        meshComp.mesh.material.dispose();
      }
    }
    // Remove from our tracking
    this.removeEntity(objectData);

    // Send removal OSC message
    // if (this.oscManager) {
    // this.oscManager.sendMessage('/object/removed', {
    //   id: id,
    //   type: objectData.type,
    //   position: objectData.position
    // });

    log(`Removed object with ID ${id}`);
    return true;
  }

  countPrimitives() {
    return Array.from(this.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    ).length;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    this.renderer.setAnimationLoop(() => {
      this.orbitControls.forEach(controls => controls.update());
      if (this.stateStore.get("worldRunning")) {
        this.update(this.clock.getDelta());
      }
      this.renderViewCollection(this.viewCollection);
    });
  }

  // pause() {
  //   this.stateStore.set("worldRunning", false);
  // }

  // resume() {
  //   this.running = true;
  // }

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

  // stop() {
  //   // this.orbitControls.forEach(controls => controls.enabled = false);
  //   this.running = false;
  //   this.renderer.setAnimationLoop(null);
  // }

  update(deltaTime) {
    const now = Date.now();
    const dateNow = new Date(now);
    log('Updating world at', dateNow.toLocaleDateString(), dateNow.toLocaleTimeString());
    // Remove inactive entities
    for (const entity of this.entities) {
      const activeComp = entity.getComponent(Active);
      if (!activeComp) {
        this.removeEntity(entity);
      }
    }
    // this.orbitControls.forEach(controls => controls.update());
    // Update all systems
    for (const system of this.systems) {
      system.update(deltaTime);
    }
  }
}

export { World };
