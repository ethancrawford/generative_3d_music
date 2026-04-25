import { Component } from "../core/component.js";

/**
 * Supported despawn strategies:
 *
 *   fade_out  - opacity 1 ? 0, entity removed when fully transparent
 *   shrink    - uniform scale ? 0, entity removed when imperceptibly small
 *   fall      - combined downward translation + fade, for a toppling feel
 *
 * Pure data component - all logic lives in DespawnAnimationSystem.
 * The underscore-prefixed fields are written by the system on its first
 * update tick; they are not intended to be set by callers directly.
 */
export class DespawnAnimation extends Component {
  /**
   * @param {string} strategy  - 'fade_out' | 'shrink' | 'fall'
   * @param {number} duration  - animation length in seconds (default 2.0)
   */
  constructor(strategy = 'fade_out', duration = 2.0) {
    super();
    this.strategy     = strategy;
    this.duration     = duration;
    this.elapsed      = 0;

    // Written by DespawnAnimationSystem on its first update tick
    this._initialised  = false;
    this._initialScale = null;   // { x, y, z }
    this._initialY     = null;   // world-units
  }
}
