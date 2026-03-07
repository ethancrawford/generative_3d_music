// ghost_object_system.js
import { System } from "../core/system.js";
import { Raycaster, Vector2, Vector3 } from "three";
import * as THREE from "three";

class PreviewObjectSystem extends System {
  constructor(world, stateStore, viewSystem, sceneCollection, cameraCollection, eventBus) {
    super(world);
    this.stateStore = stateStore;
    this.viewSystem = viewSystem;
    this.sceneCollection = sceneCollection;
    this.cameraCollection = cameraCollection;
    this.eventBus = eventBus;

    this.raycaster = new Raycaster();
    this.mouse = new Vector2();
    this.ghostMesh = null;
    this.isActive = false;

    this.setupEventListeners();
  }

  static get requiredComponents() {
    return []; // Manages its own objects
  }

  setupEventListeners() {
    // Listen for mouse movement to update ghost position
    window.addEventListener('mousemove', (event) => this.onMouseMove(event));

    // Listen for primitive selection changes
    this.eventBus.subscribe('ui:primitive:select', (primitive) => {
      this.updateGhostObject(primitive);
    });

    // Listen for tool changes
    this.eventBus.subscribe('app:state:tool:changed', ({ tool }) => {
      if (tool === 'object-placement-preview') {
        this.show();
      } else {
        this.hide();
      }
    });

    // Handle clicks to place the object
    this.eventBus.subscribe('mouse:click', (clickData) => {
      if (this.isActive && this.ghostMesh) {
        this.placeObject(clickData);
      }
    });
  }

  show() {
    this.isActive = true;
    const primitive = this.appState.getPrimitive();
    this.updateGhostObject(primitive);
  }

  hide() {
    this.isActive = false;
    this.removeGhostObject();
  }

  updateGhostObject(primitiveType) {
    if (!this.isActive) return;

    // Remove old ghost
    this.removeGhostObject();

    // Create new ghost mesh
    this.ghostMesh = this.createGhostMesh(primitiveType);

    // Add to all scenes
    for (const [_id, scene] of this.sceneCollection) {
      scene.add(this.ghostMesh);
    }
  }

  createGhostMesh(primitiveType) {
    let geometry;

    switch (primitiveType) {
      case 'cube':
        geometry = new THREE.BoxGeometry(2, 2, 2);
        break;
      case 'sphere':
        geometry = new THREE.SphereGeometry(1, 16, 16);
        break;
      case 'cylinder':
        geometry = new THREE.CylinderGeometry(1, 1, 2, 16);
        break;
      case 'cone':
        geometry = new THREE.ConeGeometry(1, 2, 16);
        break;
      case 'torus':
        geometry = new THREE.TorusGeometry(1, 0.4, 8, 16);
        break;
      default:
        geometry = new THREE.BoxGeometry(2, 2, 2);
    }

    // Semi-transparent material
    const material = new THREE.MeshBasicMaterial({
      color: 0x00ff88,
      transparent: true,
      opacity: 0.3,
      wireframe: false,
      depthWrite: false // Prevents z-fighting issues
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.isGhost = true;

    return mesh;
  }

  removeGhostObject() {
    if (this.ghostMesh) {
      // Remove from all scenes
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.ghostMesh);
      }

      // Cleanup
      this.ghostMesh.geometry.dispose();
      this.ghostMesh.material.dispose();
      this.ghostMesh = null;
    }
  }

  onMouseMove(event) {
    if (!this.isActive || !this.ghostMesh) return;

    const canvas = this.world.renderer.domElement;
    const rect = canvas.getBoundingClientRect();

    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.updateGhostPosition();
  }

  updateGhostPosition() {
    const camera = this.cameraCollection.get("main");
    if (!camera) return;

    this.raycaster.setFromCamera(this.mouse, camera);

    // Check for ground plane intersection
    const groundPlane = new THREE.Plane(new Vector3(0, 1, 0), 0);
    const intersectPoint = new Vector3();

    if (this.raycaster.ray.intersectPlane(groundPlane, intersectPoint)) {
      // Place on ground
      this.ghostMesh.position.copy(intersectPoint);
    } else {
      // Place at fixed distance from camera
      const direction = this.raycaster.ray.direction.clone();
      const distance = 10;
      this.ghostMesh.position.copy(camera.position).add(direction.multiplyScalar(distance));
    }

    // Optional: Add subtle rotation animation
    this.ghostMesh.rotation.y += 0.01;
  }

  placeObject(clickData) {
    // Place object at current ghost position
    const position = this.ghostMesh.position.clone();
    const primitiveType = this.appState.getPrimitive();

    this.eventBus.emit("objects:single:create", {
      type: primitiveType,
      args: {
        position,
        generatedByOSC: false
      }
    });

    console.log(`Placed ${primitiveType} at ghost position:`, position);
  }

  update(deltaTime) {
    if (this.isActive && this.ghostMesh) {
      // Subtle pulse animation
      const time = Date.now() * 0.002;
      const scale = 1.0 + Math.sin(time) * 0.05;
      this.ghostMesh.scale.setScalar(scale);
    }
  }
}

export { PreviewObjectSystem };
