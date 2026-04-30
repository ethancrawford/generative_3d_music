import { PerspectiveCamera, OrthographicCamera } from 'three';
import { getConfig } from '../../config/default.js';

function createCamera({ projection = 'perspective', aspect } = {}) {
  let camera;
  if (projection === 'orthographic') {
    const config = getConfig('rendering.cameras.orthographic');

    camera = new OrthographicCamera(
      config.left * aspect,
      config.right * aspect,
      config.top,
      config.bottom,
      config.near,
      config.far
    );

    camera.lookAt(0, 0, 0);
    return camera;
  }

  const config = getConfig('rendering.cameras.perspective');
  camera = new PerspectiveCamera(
    config.fov,
    aspect, //window.innerWidth / window.innerHeight, // aspect ratio (dummy value)
    config.near,
    config.far
  );

  // move the camera back so we can view the scene
  camera.position.set(
    config.defaultPosition.x,
    config.defaultPosition.y,
    config.defaultPosition.z,
  );
  camera.lookAt(0, 0, 0);
  return camera;
}

export { createCamera };
