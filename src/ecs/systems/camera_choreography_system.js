import * as THREE from 'three';
import debug from "debug";
import { System } from '../core/system.js';
import { CameraRef } from '../components/camera_ref.js';
import { CameraState, CAMERA_STRATEGIES } from '../components/camera_state.js';
import { MODES } from '../../state_store.js';
import { config } from '../../../config/default.js';

// ---------------------------------------------------------------------------
// Strategy constants (read from config with safe defaults)
// ---------------------------------------------------------------------------
const ORBIT_RADIUS    = config.rendering?.camera?.defaultDistance ?? 25;
const ORBIT_HEIGHT    = config.rendering?.camera?.defaultPosition?.y  ?? 6;
const SLOW_ORBIT_SPEED = config.rendering?.camera?.slowOrbitSpeed  ?? 0.15; // rad/s
const TRANSITION_DURATION = 2.0; // seconds for strategy transitions

const log = debug("app:cameraChoreographySystem");
log.log = console.log.bind(console);
log.enabled = true;
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Lerp a THREE.Vector3 toward a target in-place, returning the modified vector.
 * @param {THREE.Vector3} current
 * @param {THREE.Vector3} target
 * @param {number} t
 * @returns {THREE.Vector3}
 */
function lerpVec3(current, target, t) {
  current.lerp(target, t);
  return current;
}

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

/**
 * Drives camera movement according to the strategy stored in CameraState.
 *
 * Strategies:
 *   static      - Camera stays at its current position; no automated movement.
 *   slow_orbit  - Camera orbits the look-at point at a gentle constant speed.
 *   following   - Camera smoothly tracks the world origin (or a designated
 *                 focus point) from a configurable offset.
 *   focusing    - Camera eases in toward the look-at point from a closer
 *                 distance, useful for dramatic moments.
 *
 * Mode gating:
 *   In ARTIST mode the Three.js OrbitControls own the camera, so this system
 *   sets CameraState.orbitControlsEnabled = true and skips its own movement
 *   logic.  In MUSICIAN mode it takes ownership and disables OrbitControls.
 *
 * The system listens to 'scene:archetype:changed' on the EventBus to
 * automatically adopt the cameraStyle declared in the new archetype.
 */
export class CameraChoreographySystem extends System {
  /**
   * @param {import('../core/world.js').World} world
   * @param {import('../../event_bus.js').EventBus} eventBus
   * @param {import('../../state_store.js').StateStore} stateStore
   * @param {Map<string, import('../../domain/visual/SceneArchetype.js').SceneArchetype>} archetypeMap
   */
  constructor(world, eventBus, stateStore, archetypeMap = new Map()) {
    super(world);
    this.eventBus    = eventBus;
    this.stateStore  = stateStore;
    this.archetypeMap = archetypeMap;

    this.registerSubscription(
      eventBus.subscribe('scene:archetype:changed', this._onArchetypeChanged.bind(this))
    );
  }

  static get requiredComponents() {
    return [CameraRef, CameraState];
  }

  static get runOn() {
    return ['client'];
  }

  // ---------------------------------------------------------------------------
  // Per-frame update
  // ---------------------------------------------------------------------------

  /**
   * @param {number} deltaTime - Seconds since last frame
   */
  update(deltaTime) {
    const mode = this.stateStore.get('mode');
    const isArtistMode = mode === MODES.ARTIST;

    for (const entity of this.entities) {
      const cameraRef = entity.getComponent(CameraRef);
      const cameraState = entity.getComponent(CameraState);
      const camera = cameraRef.camera;

      if (!camera) continue;

      if (isArtistMode) {
        // Hand control back to OrbitControls
        cameraState.orbitControlsEnabled = true;
        continue;
      }

      // Musician Mode - this system drives the camera
      cameraState.orbitControlsEnabled = false;

      this._applyStrategy(camera, cameraState, deltaTime);
    }
  }

  // ---------------------------------------------------------------------------
  // Strategy dispatch
  // ---------------------------------------------------------------------------

  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {CameraState} state
   * @param {number} dt
   * @private
   */
  _applyStrategy(camera, state, dt) {
    switch (state.strategy) {
      case CAMERA_STRATEGIES.STATIC:
        // Nothing to do - camera stays put
        break;

      case CAMERA_STRATEGIES.SLOW_ORBIT:
        this._strategySlowOrbit(camera, state, dt);
        break;

      case CAMERA_STRATEGIES.FOLLOWING:
        this._strategyFollowing(camera, state, dt);
        break;

      case CAMERA_STRATEGIES.FOCUSING:
        this._strategyFocusing(camera, state, dt);
        break;

      default:
        // Unknown strategy - fall through to static behaviour
        break;
    }
  }

  /**
   * Slowly orbits the look-at point at a constant radius and height.
   * @private
   */
  _strategySlowOrbit(camera, state, dt) {
    state.orbitAngle = (state.orbitAngle + SLOW_ORBIT_SPEED * dt) % (Math.PI * 2);

    const x = Math.sin(state.orbitAngle) * ORBIT_RADIUS;
    const z = Math.cos(state.orbitAngle) * ORBIT_RADIUS;

    camera.position.set(x, ORBIT_HEIGHT, z);
    camera.lookAt(state.lookAt.x, state.lookAt.y, state.lookAt.z);
  }

  /**
   * Smoothly follows the look-at point from a fixed offset, easing in gently.
   * @private
   */
  _strategyFollowing(camera, state, dt) {
    const target = new THREE.Vector3(
      state.lookAt.x + ORBIT_RADIUS * 0.6,
      ORBIT_HEIGHT * 1.2,
      state.lookAt.z + ORBIT_RADIUS * 0.6,
    );
    const lerpSpeed = 1.5;
    lerpVec3(camera.position, target, Math.min(1, lerpSpeed * dt));
    camera.lookAt(state.lookAt.x, state.lookAt.y, state.lookAt.z);
  }

  /**
   * Eases the camera in to a closer vantage point - for dramatic moments.
   * @private
   */
  _strategyFocusing(camera, state, dt) {
    const closeDistance = ORBIT_RADIUS * 0.5;
    const target = new THREE.Vector3(
      state.lookAt.x + closeDistance * 0.7,
      ORBIT_HEIGHT * 0.8,
      state.lookAt.z + closeDistance * 0.7,
    );
    const lerpSpeed = 0.8;
    lerpVec3(camera.position, target, Math.min(1, lerpSpeed * dt));
    camera.lookAt(state.lookAt.x, state.lookAt.y, state.lookAt.z);
  }

  // ---------------------------------------------------------------------------
  // Event handlers
  // ---------------------------------------------------------------------------

  /**
   * Adopt the camera style declared in the new archetype.
   * @param {{ to?: string, archetype?: string }} payload
   * @private
   */
  _onArchetypeChanged(payload) {
    // Payload shape varies: instant change sends { from, to }, transition
    // completion sends { archetype }.
    const archetypeName = payload.to ?? payload.archetype;
    if (!archetypeName) return;

    const archetype = this.archetypeMap.get(archetypeName);
    if (!archetype) return;

    const newStrategy = archetype.cameraStyle ?? CAMERA_STRATEGIES.STATIC;

    for (const entity of this.entities) {
      const cameraState = entity.getComponent(CameraState);
      if (cameraState.strategy !== newStrategy) {
        cameraState.strategy = newStrategy;
        console.log(`[CameraChoreography] Strategy ? ${newStrategy} (archetype: ${archetypeName})`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Disposal
  // ---------------------------------------------------------------------------

  dispose() {
    this.eventBus    = null;
    this.stateStore  = null;
    this.archetypeMap = null;
    super.dispose();
  }
}
