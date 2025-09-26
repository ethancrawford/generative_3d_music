import { System } from "../core/system.js";
import { Vector3, Raycaster, Vector2 } from "three";
import { createCursor3D } from "../../factories/cursor_3d.js";
import { createInfiniteAxisGuides } from "../../factories/infinite_axis_guides.js";

class CursorSystem extends System {
  constructor(world, viewSystem, sceneCollection, cameraCollection) {
    super(world);
    this.viewSystem = viewSystem;
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.raycaster = new Raycaster();
    this.mouse = new Vector2();
    this.cursorPosition = new Vector3();
    this.isVisible = false;

    this.cursor3D = null;
    this.axisGuides = null;

    // Individual axis visibility control
    this.axisVisibility = {
      x: false,
      y: false,
      z: false
    };

    this.setupEventListeners();
  }

  static get requiredComponents() {
    return []; // This system manages its own objects
  }

  setupEventListeners() {
    // Listen for mouse movement to update cursor position
    window.addEventListener('mousemove', (event) => this.onMouseMove(event));

    // Listen for key presses to toggle axis guides
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.onKeyUp(event));
  }

  onMouseMove(event) {
    if (!this.isVisible) return;

    const canvas = this.world.renderer.domElement;
    const rect = canvas.getBoundingClientRect();

    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.updateCursorPosition();
  }

  onKeyDown(event) {
    // Show cursor when holding Shift
    if (event.key === 'Shift' && !this.isVisible) {
      this.show();
    }

    // Toggle individual axes with X, Y, Z keys (while Shift is held)
    if (this.isVisible) {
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

  onKeyUp(event) {
    // Hide cursor and all axis guides when releasing Shift
    if (event.key === 'Shift' && this.isVisible) {
      this.hide();
    }
  }

  toggleAxis(axisName) {
    this.axisVisibility[axisName] = !this.axisVisibility[axisName];
    this.updateAxisVisibility();

    console.log(`${axisName.toUpperCase()}-axis guide: ${this.axisVisibility[axisName] ? 'ON' : 'OFF'}`);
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
    this.axisGuides.visible = true;

    // Apply current axis visibility settings
    this.updateAxisVisibility();

    this.updateCursorPosition();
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

  updateCursorPosition() {
    // Get active camera (assuming single view for now)
    const camera = this.cameraCollection.get("main");
    if (!camera) return;

    // Cast ray to find 3D position
    this.raycaster.setFromCamera(this.mouse, camera);

    // Place cursor at fixed distance from camera (you could raycast against a plane instead)
    const direction = this.raycaster.ray.direction.clone();
    const distance = 10;
    this.cursorPosition.copy(camera.position).add(direction.multiplyScalar(distance));

    // Update cursor position
    if (this.cursor3D) {
      this.cursor3D.position.copy(this.cursorPosition);

      // Make cursor face camera
      this.cursor3D.lookAt(camera.position);
    }

    // Update axis guides shader uniforms
    if (this.axisGuides) {
      this.axisGuides.children.forEach(plane => {
        if (plane.material.uniforms) {
          plane.material.uniforms.viewPosition.value.copy(camera.position);
          plane.material.uniforms.cursorPosition.value.copy(this.cursorPosition);
        }
      });
    }
  }

  update(deltaTime) {
    if (this.isVisible && this.cursor3D) {
      // Animate cursor (subtle pulse)
      const time = Date.now() * 0.003;
      const scale = 1.0 + Math.sin(time) * 0.1;
      this.cursor3D.scale.setScalar(scale);

      // Update axis guides if they're visible
      if (this.axisGuides && this.axisGuides.visible) {
        this.updateCursorPosition();
      }
    }
  }

  getCursorPosition() {
    return this.cursorPosition.clone();
  }
}

export { CursorSystem };
