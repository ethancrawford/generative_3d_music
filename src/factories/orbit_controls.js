import * as THREE from "three"; 
import { OrbitControls } from "three/examples/jsm/Addons.js";

function createOrbitControls(camera, domElement) {
  const orbitControls = new OrbitControls(camera, domElement);
  orbitControls.target.set(0, 0, 0);
  orbitControls.mouseButtons = {
      LEFT: null, // We'll handle this manually
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE
  };
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.05;
  orbitControls.screenSpacePanning = false;
  return orbitControls;
}

export { createOrbitControls };
