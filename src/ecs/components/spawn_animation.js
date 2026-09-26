import { Component } from "../core/component.js";

/**
 * Drives a fade-in for a newly appeared mesh. Counterpart to
 * DespawnAnimation; driven by SpawnAnimationSystem the same way
 * DespawnAnimation is driven by DespawnAnimationSystem.
 */
export class SpawnAnimation extends Component {
  /**
   * @param {string} strategy - 'fade_in' (only strategy for now)
   * @param {number} duration - seconds
   */
  constructor(strategy = 'fade_in', duration = 1.0) {
    super();
    this.strategy = strategy;
    this.duration = duration;
    this.elapsed = 0;
  }
}
