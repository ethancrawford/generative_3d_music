import { PerspectiveCamera } from 'three';

function createCamera(aspect) {
  const camera = new PerspectiveCamera(50, aspect, 0.01, 1000);
  camera.position.set(3, 2.4, 3);
  camera.lookAt(0, 0, 0);
  return camera;
}

export { createCamera };
