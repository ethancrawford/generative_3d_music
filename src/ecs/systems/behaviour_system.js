import { System } from '../core/system.js';
import { Behaviour } from '../components/behaviour.js';
import { Transform } from '../components/transform.js';

/**
 * BehaviourSystem - drives per-object intrinsic animations.
 *
 * Each frame it iterates over every entity that carries a Behaviour
 * component and applies the appropriate animation to the entity's
 * Transform. On an assembly's root entity, that moves the whole assembly.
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
/** Roughly how long a change of speedScale takes to come through. */
const SPEED_SCALE_SECONDS = 0.5;

export class BehaviourSystem extends System {
  static get requiredComponents() {
    return [Behaviour, Transform];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      const behaviour = entity.getComponent(Behaviour);
      const transform = entity.getComponent(Transform);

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
      const speedScale = this._updateSpeedScale(behaviour, p.speedScale ?? 1, deltaTime);

      const strength = this._updateStrength(behaviour, deltaTime);

      switch (behaviour.type) {
        case 'slow_rotate':
          this._applyRotate(behaviour, transform, p, deltaTime * speedScale, strength);
          break;

        case 'float':
          this._applyFloat(behaviour, transform, p, deltaTime * speedScale, strength);
          break;

        case 'pulse':
          this._applyPulse(behaviour, transform, p, deltaTime * speedScale, strength);
          break;

        default:
          // Unknown behaviour type - silently skip so new types can be
          // introduced without crashing existing entities.
          break;
      }
    }
  }

  // -- private helpers --------------------------------------------------------

  /** Move a behaviour's speed scale towards the one asked for, and return it. */
  _updateSpeedScale(behaviour, target, deltaTime) {
    behaviour._speedScale += (target - behaviour._speedScale) * (1 - Math.exp(-deltaTime / SPEED_SCALE_SECONDS));
    return behaviour._speedScale;
  }

  /**
   * Move a behaviour towards running or resting, and return how strongly to
   * apply it: 0 at rest to 1 in full motion, easing at both ends.
   *
   * Turning gets faster or slower with this, and stops at whatever angle it
   * has reached. Floating and pulsing get larger or smaller, so they settle
   * back to where they started.
   * @param {Behaviour} behaviour
   * @param {number}    deltaTime
   * @returns {number}
   */
  _updateStrength(behaviour, deltaTime) {
    const { running, rampSeconds } = behaviour;
    const step = rampSeconds > 0 ? deltaTime / rampSeconds : 1;
    const level = Math.min(1, Math.max(0, behaviour._level + (running ? step : -step)));

    behaviour._level = level;
    return level * level * (3 - 2 * level);
  }

  /**
   * Rotate continuously around the specified axis.
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p         effective params
   * @param {number}    deltaTime
   */
  _applyRotate(behaviour, transform, p, deltaTime, strength) {
    const speed = p.speed ?? 0.5;
    const axis  = p.axis  ?? 'y';

    behaviour._phase += speed * deltaTime * strength;
    transform.rotation[axis] = behaviour._phase;
  }

  /**
   * Oscillate gently on the Y axis using a sine wave.
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p
   * @param {number}    deltaTime
   */
  _applyFloat(behaviour, transform, p, deltaTime, strength) {
    const amplitude = p.amplitude ?? 0.3;
    const speed     = p.speed     ?? 0.4;

    behaviour._phase += speed * deltaTime * Math.PI * 2;
    transform.position.y = behaviour._baseY + Math.sin(behaviour._phase) * amplitude * strength;
  }

  /**
   * Oscillate scale uniformly using a sine wave (breathe in/out).
   * @param {Behaviour} behaviour
   * @param {Transform} transform
   * @param {Object}    p
   * @param {number}    deltaTime
   */
  _applyPulse(behaviour, transform, p, deltaTime, strength) {
    const amplitude = p.amplitude ?? 0.15;
    const speed     = p.speed     ?? 0.6;

    behaviour._phase += speed * deltaTime * Math.PI * 2;
    const factor = 1 + Math.sin(behaviour._phase) * amplitude * strength;

    transform.scale.x = behaviour._baseScale.x * factor;
    transform.scale.y = behaviour._baseScale.y * factor;
    transform.scale.z = behaviour._baseScale.z * factor;
  }
}
