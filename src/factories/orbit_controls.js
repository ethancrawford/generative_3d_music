import * as THREE from "three"; 
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getConfig } from "../../config/default.js";

function createOrbitControls(camera, domElement) {
  const config = {
    enableDamping: getConfig('rendering.orbitControls.enableDamping'),
    dampingFactor: getConfig('rendering.orbitControls.dampingFactor'),
    screenSpacePanning: getConfig('rendering.orbitControls.screenSpacePanning'),
  };

  const orbitControls = new OrbitControls(camera, domElement);
  orbitControls.target.set(0, 0, 0);
  orbitControls.mouseButtons = {
    LEFT: null, // We'll handle this manually
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.ROTATE
  };

  orbitControls.enableDamping = config.enableDamping;
  orbitControls.dampingFactor = config.dampingFactor;
  orbitControls.screenSpacePanning = config.screenSpacePanning;

  return orbitControls;
}

export { createOrbitControls };
