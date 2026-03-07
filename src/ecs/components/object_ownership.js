import { Component } from '../core/component.js';

/**
 * Tracks ownership of visual objects by musical elements
 */
class ObjectOwnership extends Component {
  /**
   * @param {string} ownerId - ID of the musical element that spawned this (e.g., loop ID)
   * @param {string} persistence - 'loop', 'section', or 'performance'
   */
  constructor(ownerId = null, persistence = 'section') {
    super();
    this.ownerId = ownerId;
    this.persistence = persistence;
    this.spawnedAt = performance.now();
  }
}

export { ObjectOwnership };
