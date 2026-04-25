import { Component } from '../core/component.js';

/**
 * Valid camera choreography strategy names.
 * These map directly to the cameraStyle values defined in archetype-definitions.json.
 */
export const CAMERA_STRATEGIES = Object.freeze({
  STATIC:     'static',
  SLOW_ORBIT: 'slow_orbit',
  FOLLOWING:  'following',
  FOCUSING:   'focusing',
});

/**
 * Holds the camera choreography state for a camera entity.
 *
 * CameraChoreographySystem reads and writes this component each frame.
 * ClientWorld reads orbitControlsEnabled to gate the Three.js OrbitControls.
 */
class CameraState extends Component {
  /**
   * @param {Object} [opts]
   * @param {string} [opts.strategy='static'] - Initial choreography strategy
   */
  constructor({ strategy = CAMERA_STRATEGIES.STATIC } = {}) {
    super();

    /** Active choreography strategy name */
    this.strategy = strategy;

    /**
     * When true, Three.js OrbitControls are active (Artist Mode).
     * When false, CameraChoreographySystem drives the camera (Musician Mode).
     */
    this.orbitControlsEnabled = true;

    // Transition state - written by CameraChoreographySystem
    this.isTransitioning  = false;
    this.transitionProgress = 0;
    this.transitionDuration = 0;
    this.transitionStartTime = null;

    // slow_orbit accumulator (radians)
    this.orbitAngle = 0;

    // Target look-at point (all strategies look at origin by default)
    this.lookAt = { x: 0, y: 0, z: 0 };
  }
}

export { CameraState };
