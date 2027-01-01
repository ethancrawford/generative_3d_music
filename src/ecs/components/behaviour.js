import { Component } from "../core/component.js";

/**
 * Supported behaviour types:
 *
 *   slow_rotate  - continuous rotation around a given axis
 *   float        - gentle sinusoidal oscillation along the Y axis
 *   pulse        - sinusoidal scale oscillation (breathe in/out)
 *
 * Each behaviour type reads its own subset of `params`; unused params
 * are simply ignored, so a single component can carry parameters for
 * multiple types without conflict.
 *
 * The `modulation` object is written to by BehaviourSystem when the
 * rules engine requests a temporary override (e.g. increase speed on
 * high energy).  Set to null to revert to base params.
 */
export class Behaviour extends Component {
  /**
   * @param {string}  type    - 'slow_rotate' | 'float' | 'pulse'
   * @param {Object}  params  - behaviour-specific parameters (see below)
   *
   * slow_rotate params:
   *   axis  {string}  'x' | 'y' | 'z'   (default 'y')
   *   speed {number}  radians/sec        (default 0.5)
   *
   * float params:
   *   amplitude {number}  world-units    (default 0.3)
   *   speed     {number}  cycles/sec     (default 0.4)
   *
   * pulse params:
   *   amplitude {number}  fraction of base scale  (default 0.15)
   *   speed     {number}  cycles/sec              (default 0.6)
   *
   * @param {number} [phase] - where in its cycle to start, in radians. Random
   *   unless given, for variety.
   */
  constructor (type, params = {}, phase = Math.random() * Math.PI * 2) {
    super();
    this.type = type;
    this.params = { ...params };

    // Runtime modulation - written by BehaviourSystem on modify_object commands.
    // When set, BehaviourSystem merges this over params when reading effective values.
    this.modulation = null;

    // Internal phase accumulator - incremented each frame by BehaviourSystem.
    // Stored here so each entity has its own independent phase.
    this._phase = phase

    // Base scale captured on first update so pulse can oscillate around it.
    this._baseScale = null;

    // Base Y position captured on first update so float can oscillate around it.
    this._baseY = null;
  }

}
