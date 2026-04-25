import { Component } from '../core/component.js';

/**
 * Holds a reference to the Three.js PerspectiveCamera this entity represents.
 * The camera itself is created by the factory (factories/camera.js) and passed
 * in at entity construction time - this component is purely a carrier.
 */
class CameraRef extends Component {
  /**
   * @param {import('three').PerspectiveCamera} camera
   */
  constructor(camera) {
    super();
    this.camera = camera;
  }
}

export { CameraRef };
