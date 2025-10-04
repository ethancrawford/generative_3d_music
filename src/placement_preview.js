import { Vector3 } from "three";
import { ObjectSnapping } from "./object_snapping.js";
import { primitiveFactories } from "./factories/primitives.js";
import { PLACEMENT_METHODS, PRIMITIVES } from "./state_store.js";

class PlacementPreview {
  constructor(stateStore, eventBus, world, sceneCollection) {
    this.world = world;  // Access to entities for snapping
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.sceneCollection = sceneCollection;
    this.previewObject = null;
    // this.objectSnapping = new ObjectSnapping(world, stateStore);
    // this.gridSnapping = new GridSnapping(stateStore);
    // ...
    this.setupEventListeners();
  }

  setupEventListeners() {
    this.eventBus.subscribe("mouse:enter", (_mouseData) => {
      if (this.stateStore.get("placementMethod") === PLACEMENT_METHODS.PREVIEW) {
        this.updatePreviewObject(this.stateStore.get("selectedPrimitive"));
      }
    });
    this.eventBus.subscribe("mouse:move", (mouseData) => {
      if (this.stateStore.get("placementMethod") === PLACEMENT_METHODS.PREVIEW) {
        // this.dragStartPosition.copy(mouseData.worldPosition10);
        // this.axisGuides.position.copy(mouseData.worldPosition10);
        this.updatePreviewPosition(mouseData);
      }
    });
    this.eventBus.subscribe("mouse:leave", (_mouseData) => {
      if (this.stateStore.get("placementMethod") === PLACEMENT_METHODS.PREVIEW) {
        // this.dragStartPosition.copy(mouseData.worldPosition10);
        // this.axisGuides.position.copy(mouseData.worldPosition10);
        this.removePreviewObject();
      }
    });
  }

  updatePreviewObject(primitive) {
    this.removePreviewObject();

    const { factories } = primitiveFactories[primitive] || primitiveFactories[PRIMITIVES.CUBE];
    this.previewObject = factories["basic"]({ materialArgs: { transparent: true, opacity: 0.8 }, position: new Vector3(0, 0, 0) });
    for (const [_id, scene] of this.sceneCollection) {
      scene.add(this.previewObject);
    }
  }

  updatePreviewPosition(mouseData) {
    // Apply snapping constraints
    // position = this.gridSnapping.apply(position);
    // position = this.objectSnapping.apply(position, this.ghostMesh);

    this.previewObject.position.copy(mouseData.worldPosition10);
  }

  removePreviewObject() {
    if (this.previewObject) {
      // Remove from all scenes
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.previewObject);
      }

      // Cleanup
      this.previewObject.geometry.dispose();
      this.previewObject.material.dispose();
      this.previewObject = null;
    }
  }
}

export { PlacementPreview };
