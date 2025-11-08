import { Raycaster, Vector2 } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh";
import { Disposable } from "../utils/disposable.js";

class ViewportRightClickHandler extends Disposable {
  constructor(canvas, viewSystem, eventBus, world) {
    super();

    this.canvas = canvas;
    this.viewSystem = viewSystem;
    this.raycaster = new Raycaster();
    this.eventBus = eventBus;
    this.world = world;

    this.setUpEventListeners();
  }

  setUpEventListeners() {
    this.registerEventListener(
      this.canvas,
      'contextmenu',
      (event) => this.handleRightClick(event)
    );
  }

  handleRightClick(event) {
    event.preventDefault();

    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const clickedViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);
    if (clickedViewComponent) {
      this.removeObjectInView(clickedViewComponent, x, y);
    }
  }

  removeObjectInView(viewComponent, clickX, clickY) {
    // Convert to normalised coordinates within this specific viewport
    const normalizedX = ((clickX - viewComponent.viewport.x) / viewComponent.viewport.width) * 2 - 1;
    const normalizedY = -((clickY - viewComponent.viewport.y) / viewComponent.viewport.height) * 2 + 1;
    const camera = this.viewSystem.getCameraFromViewComponent(viewComponent);

    this.raycaster.setFromCamera(new Vector2(normalizedX, normalizedY), camera);

    const meshObjects = this.getMeshObjectsFromWorld();
    if (meshObjects.length === 0) {
      return;
    }
    const intersects = this.raycaster.intersectObjects(meshObjects, false);
    if (intersects.length > 0) {
      const intersectedMesh = intersects[0].object;
      const id = intersectedMesh.userData.entityId;
      if (id !== undefined) {
        console.log(`Right-clicked object with entity ID: ${id}`);
        this.eventBus.emit("objects:single:remove", { id });
      } else {
        console.warn("Intersected mesh has no entity ID in userData");
      }
    }
  }

  getMeshObjectsFromWorld() {
    const meshObjects = [];

    // Iterate through all entities in the world
    for (const entity of this.world.entities) {
      const threeMesh = entity.getComponent(ThreeMesh);

      if (threeMesh && threeMesh.mesh) {
        // Ensure the mesh has the entity ID stored in userData
        threeMesh.mesh.userData.entityId = entity.id;
        meshObjects.push(threeMesh.mesh);
      }
    }

    return meshObjects;
  }

  dispose() {
    this.raycaster = null;
    this.canvas = null;
    this.viewSystem = null;
    this.eventBus = null;
    this.world = null;

    super.dispose();
  }
}

export { ViewportRightClickHandler };
