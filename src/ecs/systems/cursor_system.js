import { System } from "../core/system.js";
import { Vector3, Raycaster, Vector2 } from "three";
import { createCursor3D } from "../../factories/cursor_3d.js";
import { createInfiniteAxisGuides } from "../../factories/infinite_axis_guides.js";
import { MODES, TOOLS } from "../../state_store.js";
import { Disposable } from "../../utils/disposable.js";
import { getConfig } from "../../../config/default.js";

class CursorSystem extends System {
  constructor(world, stateStore, eventBus, viewSystem, sceneCollection, cameraCollection) {
    super(world);
    this.stateStore = stateStore;
    this.eventBus = eventBus;
    this.viewSystem = viewSystem;
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.raycaster = new Raycaster();
    this.mouse = new Vector2();
    this.cursorPosition = new Vector3();
    this.dragStartPosition = new Vector3();
    this.isDragging = false;
    this.isVisible = false;

    this.cursor3D = null;
    this.axisGuides = null;

    this.pulseSpeed = getConfig('interaction.cursor.pulseSpeed');
    this.pulseAmplitude = getConfig('interaction.cursor.pulseAmplitude');

    // Individual axis visibility control
    this.axisVisibility = {
      x: false,
      y: false,
      z: false
    };
    this.disposable = new Disposable();

    if (this.stateStore.get("currentTool") == TOOLS.CURSOR) {
      this.show();
    }
    this.setUpEventListeners();
  }

  static get requiredComponents() {
    return []; // This system manages its own objects
  }

  static get runOn() {
    return ['client'];
  }

  handleCursorMove(mouseData) {
    if (this.stateStore.get("currentTool") == TOOLS.CURSOR) {
      if (this.axisVisibility.x || this.axisVisibility.y || this.axisVisibility.z) {
        this.cursorPosition.copy(this.applyAxisConstraints(this.dragStartPosition, mouseData.worldPosition10));
      } else {
        this.cursorPosition.copy(mouseData.worldPosition10);
      }
      this.updateCursorPosition(this.cursorPosition);
      this.stateStore.set("cursorPosition", this.cursorPosition);
    }
  }

  applyAxisConstraints(startPosition, targetPosition) {
    const constrainedPosition = startPosition.clone();

    // Only allow movement along active axes
    if (this.axisVisibility.x) {
      constrainedPosition.x = targetPosition.x; // Free on X
    }
    if (this.axisVisibility.y) {
      constrainedPosition.y = targetPosition.y; // Free on Y
    }
    if (this.axisVisibility.z) {
      constrainedPosition.z = targetPosition.z; // Free on Z
    }

    return constrainedPosition;
  }

  setUpEventListeners() {
    this.disposable.registerDisposable(
      this.stateStore.subscribe("mode", (mode) => {
        (mode == MODES.USER) && (this.stateStore.get("currentTool") == TOOLS.CURSOR) ? this.show() : this.hide();
      })
    );

    this.disposable.registerDisposable(
      this.stateStore.subscribe("currentTool", (tool) => {
        (this.stateStore.get("mode") == MODES.USER) && (tool == TOOLS.CURSOR) ? this.show() : this.hide();
      })
    );

    this.disposable.registerSubscription(
      this.eventBus.subscribe('mouse:down', (mouseData) => {
        if (this.stateStore.get("currentTool") == TOOLS.CURSOR) {
          this.dragStartPosition.copy(mouseData.worldPosition10);
          this.axisGuides.position.copy(mouseData.worldPosition10);
          this.handleCursorMove(mouseData);
        }
      })
    );

    this.disposable.registerSubscription(
      this.eventBus.subscribe("mouse:drag", (mouseData) => {
        this.isDragging = true;
        this.handleCursorMove(mouseData);
      })
    );

    this.disposable.registerSubscription(
      this.eventBus.subscribe("mouse:drag:end", (_mouseData) => {
        this.isDragging = false;
        this.setAxisVisibility(false, false, false);
      })
    );

    this.disposable.registerSubscription(
      this.eventBus.subscribe("window:keydown", ({event}) => {
        this.onKeyDown(event);
      })
    );
  }

  onKeyDown(event) {
    // Toggle individual axes with X, Y, Z keys
    if (this.stateStore.get("mode") == MODES.USER &&
        this.stateStore.get("currentTool") == TOOLS.CURSOR &&
        this.isDragging) {
      switch(event.key.toLowerCase()) {
        case 'x':
          this.toggleAxis('x');
          break;
        case 'y':
          this.toggleAxis('y');
          break;
        case 'z':
          this.toggleAxis('z');
          break;
      }
    }
  }

  toggleAxis(axisName) {
    const wasActive = this.axisVisibility[axisName];

    this.axisVisibility.x = false;
    this.axisVisibility.y = false;
    this.axisVisibility.z = false;

    if(!wasActive) {
      this.axisVisibility[axisName] = true;
    }
    this.updateAxisVisibility();

    console.log(`${axisName.toUpperCase()}-axis guide: ${this.axisVisibility[axisName] ? 'ON' : 'OFF'}`);
  }

  updateAxisConstraints(constraints) {
    this.axisVisibility = constraints;
    // TODO: I'm not 100% sure whether cursor system needs an internal axis visibility reference.
    // Can it work just using the stateStore?
    this.updateAxisVisibility();
  }

  setAxisVisibility(x = false, y = false, z = false) {
    this.axisVisibility = { x, y, z };
    this.updateAxisVisibility();
  }

  updateAxisVisibility() {
    if (!this.axisGuides) return;

    // Assuming axis guides are in order: X, Y, Z
    const [xAxisPlane, yAxisPlane, zAxisPlane] = this.axisGuides.children;

    if (xAxisPlane) xAxisPlane.visible = this.axisVisibility.x;
    if (yAxisPlane) yAxisPlane.visible = this.axisVisibility.y;
    if (zAxisPlane) zAxisPlane.visible = this.axisVisibility.z;
  }

  show() {
    this.isVisible = true;
    if (!this.cursor3D) {
      this.cursor3D = createCursor3D();
      this.axisGuides = createInfiniteAxisGuides();

      // Add to all scenes
      for (const [_id, scene] of this.sceneCollection) {
        scene.add(this.cursor3D);
        scene.add(this.axisGuides);
      }
    }

    this.cursor3D.visible = true;

    // Apply current axis visibility settings
    this.updateAxisVisibility();

    this.updateCursorPosition();
    this.axisGuides.position.copy(this.cursorPosition);
    this.axisGuides.visible = true;
  }

  hide() {
    this.isVisible = false;

    if (this.cursor3D) {
      this.cursor3D.visible = false;
    }
    if (this.axisGuides) {
      this.axisGuides.visible = false;
    }

    // Reset axis visibility when hiding
    this.axisVisibility = { x: false, y: false, z: false };
  }

  updateCursorPosition(initialPosition) {
    // Get active camera (assuming single view for now)
    const camera = this.cameraCollection.get("main");
    if (!camera) return;

    // // Cast ray to find 3D position
    // this.raycaster.setFromCamera(this.mouse, camera);

    // // Place cursor at fixed distance from camera (you could raycast against a plane instead)
    // const direction = this.raycaster.ray.direction.clone();
    // const distance = 10;
    // this.cursorPosition.copy(camera.position).add(direction.multiplyScalar(distance));

    // Update cursor position
    if (this.cursor3D) {
      this.cursor3D.position.copy(this.cursorPosition);

      // Make cursor face camera
      this.cursor3D.lookAt(camera.position);
    }
  }

  update(deltaTime) {
    const mode = this.stateStore.get("mode");
    if (mode != MODES.USER) {
      return;
    } else {
      if (this.cursor3D) {
        // Animate cursor (subtle pulse)
        const time = Date.now() * this.pulseSpeed;
        const scale = 1.0 + Math.sin(time) * this.pulseAmplitude;
        this.cursor3D.scale.setScalar(scale);

        // Update axis guides if they're visible
        if (this.axisGuides && this.axisGuides.visible) {
          this.updateCursorPosition();
        }
      }
    }
  }

  getCursorPosition() {
    return this.cursorPosition.clone();
  }

  dispose() {
    console.log('[CursorSystem] dispose() called');
    // Unsubscribe from all events
    this.disposable.dispose();

    // Remove and dispose visual objects
    if (this.cursor3D) {
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.cursor3D);
      }
      this.disposeObject3D(this.cursor3D);
      this.cursor3D = null;
    }

    if (this.axisGuides) {
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.axisGuides);
      }
      this.disposeObject3D(this.axisGuides);
      this.axisGuides = null;
    }

    // Clear references
    this.stateStore = null;
    this.eventBus = null;
    this.viewSystem = null;
    this.sceneCollection = null;
    this.cameraCollection = null;
    this.raycaster = null;
  }

  /**
   * Helper to properly dispose Three.js Object3D
   */
  disposeObject3D(object) {
    if (!object) return;

    object.traverse((child) => {
      if (child.geometry) {
        child.geometry.dispose();
      }

      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(mat => this.disposeMaterial(mat));
        } else {
          this.disposeMaterial(child.material);
        }
      }
    });
  }

  /**
   * Helper to properly dispose Three.js Material
   */
  disposeMaterial(material) {
    if (!material) return;

    // Dispose textures
    if (material.map) material.map.dispose();
    if (material.lightMap) material.lightMap.dispose();
    if (material.bumpMap) material.bumpMap.dispose();
    if (material.normalMap) material.normalMap.dispose();
    if (material.specularMap) material.specularMap.dispose();
    if (material.envMap) material.envMap.dispose();
    if (material.alphaMap) material.alphaMap.dispose();
    if (material.aoMap) material.aoMap.dispose();
    if (material.displacementMap) material.displacementMap.dispose();
    if (material.emissiveMap) material.emissiveMap.dispose();
    if (material.metalnessMap) material.metalnessMap.dispose();
    if (material.roughnessMap) material.roughnessMap.dispose();

    // Dispose the material itself
    material.dispose();
  }
}

export { CursorSystem };
