import { PerspectiveCamera } from 'three';
import { getConfig } from '../../config/default.js';

function createCamera() {
  const config = {
    fov: getConfig('rendering.camera.fov'),
    near: getConfig('rendering.camera.near'),
    far: getConfig('rendering.camera.far'),
    position: getConfig('rendering.camera.defaultPosition'),
  };
  const camera = new PerspectiveCamera(
    config.fov,
    window.innerWidth / window.innerHeight, // aspect ratio (dummy value)
    config.near,
    config.far
  );

  // move the camera back so we can view the scene
  camera.position.set(
    config.position.x,
    config.position.y,
    config.position.z,
  );
  camera.lookAt(0, 0, 0);
  return camera;
}

export { createCamera };
