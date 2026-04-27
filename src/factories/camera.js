import { PerspectiveCamera } from 'three';
import { getConfig } from '../../config/default.js';

function createCamera({ projection = 'perspective' } = {}) {
  let camera;
  if (projection === 'orthographic') {
    const config = getConfig('rendering.cameras.orthographic');
    const aspect = window.innerWidth / window.innerHeight;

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
