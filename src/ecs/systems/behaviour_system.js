import { System } from '../core/system.js';
import { Behaviour } from '../components/behaviour.js';
import { Transform } from '../components/transform.js';
import { ThreeMesh } from '../components/three_mesh.js';

/**
 * BehaviourSystem - drives per-object intrinsic animations.
 *
 * Each frame it iterates over every entity that carries a Behaviour
 * component and applies the appropriate animation to the entity's
 * Transform (and, for pulse, its mesh scale directly so Three.js picks
 * it up before TransformSystem runs).
 *
 * Execution order matters: BehaviourSystem should be added to the world
 * BEFORE TransformSystem so that the Transform mutations it makes are
 * flushed to the Three.js mesh in the same frame.
 *
 * Supported behaviour types
 * -------------------------
 *  slow_rotate  continuous rotation around one axis
 *  float        gentle sinusoidal Y-axis oscillation
 *  pulse        sinusoidal uniform scale oscillation
 */
export class BehaviourSystem extends System {
  static get requiredComponents() {
    return [Behaviour, Transform, ThreeMesh];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      const behaviour = entity.getComponent(Behaviour);
      const transform = entity.getComponent(Transform);
      const threeMesh = entity.getComponent(ThreeMesh);

      // Capture base values on first update
      if (behaviour._baseScale === null) {
        behaviour._baseScale = { ...transform.scale };
      }
      if (behaviour._baseY === null) {
        behaviour._baseY = transform.position.y;
      }

      const p = behaviour.modulation
        ? { ...behaviour.params, ...behaviour.modulation }
        : behaviour.params;

      switch (behaviour.type) {
        case 'slow_rotate':
          this._applyRotate(behaviour, transform, p, deltaTime);
          break;

        case 'float':
          this._applyFloat(behaviour, transform, p, deltaTime);
          break;

        case 'pulse':
          this._applyPulse(behaviour, transform, threeMesh, p, deltaTime);
          break;

        default:
          // Unknown behaviour type - silently skip so new types can be
          // introduced without crashing existing entities.
          break;
      }
    }
  }

  // -- private helpers --------------------------------------------------------

  /**
   * Rotate continuously around the specified axis.
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p         effective params
   * @param {number}    deltaTime
   */
  _applyRotate(behaviour, transform, p, deltaTime) {
    const speed = p.speed ?? 0.5;
    const axis  = p.axis  ?? 'y';

    behaviour._phase += speed * deltaTime;
    transform.rotation[axis] = behaviour._phase;
  }

  /**
   * Oscillate gently on the Y axis using a sine wave.
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p
   * @param {number}    deltaTime
   */
  _applyFloat(behaviour, transform, p, deltaTime) {
    const amplitude = p.amplitude ?? 0.3;
    const speed     = p.speed     ?? 0.4;

    behaviour._phase += speed * deltaTime * Math.PI * 2;
    transform.position.y = behaviour._baseY + Math.sin(behaviour._phase) * amplitude;
  }

  /**
   * Oscillate scale uniformly using a sine wave (breathe in/out).
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p
   * @param {number}    deltaTime
   */
  _applyPulse(behaviour, transform, _threeMesh, p, deltaTime) {
    const amplitude = p.amplitude ?? 0.15;
    const speed     = p.speed     ?? 0.6;

    behaviour._phase += speed * deltaTime * Math.PI * 2;
    const factor = 1 + Math.sin(behaviour._phase) * amplitude;

    transform.scale.x = behaviour._baseScale.x * factor;
    transform.scale.y = behaviour._baseScale.y * factor;
    transform.scale.z = behaviour._baseScale.z * factor;
  }
}
