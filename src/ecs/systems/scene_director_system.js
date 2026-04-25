import { System } from '../core/system.js';

/**
 * ECS tick-adapter for the SceneDirector domain service.
 *
 * Responsibilities:
 *  - Call sceneDirector.update(deltaTime) every frame so archetype transitions
 *    progress correctly.
 *  - Detect when the active lighting mood changes and emit
 *    'scene:lighting:mood_changed' so LightingMoodSystem can react.
 *
 * This system has no requiredComponents - it operates on the SceneDirector
 * domain service directly rather than on ECS entities.
 *
 * Design note: we deliberately keep SceneDirector as a plain domain service
 * with no knowledge of the ECS.  This system is the narrow seam that connects
 * the two worlds without coupling them.
 */
export class SceneDirectorSystem extends System {
  /**
   * @param {import('../core/world.js').World} world
   * @param {import('../../event_bus.js').EventBus} eventBus
   * @param {import('../../domain/visual/SceneDirector.js').SceneDirector} sceneDirector
   */
  constructor(world, eventBus, sceneDirector) {
    super(world);
    this.eventBus = eventBus;
    this.sceneDirector = sceneDirector;

    // Track the last known mood so we only emit on actual changes
    this._lastMood = sceneDirector.getCurrentLightingMood();
  }

  /**
   * No entity filtering needed - this system drives a domain service.
   */
  static get requiredComponents() {
    return [];
  }

  static get runOn() {
    return ['client'];
  }

  /**
   * Called every frame by the world loop.
   * @param {number} deltaTime - Seconds since last frame
   */
  update(deltaTime) {
    if (!this.sceneDirector) return;

    // Advance the SceneDirector (progresses any in-flight archetype transition)
    this.sceneDirector.update(deltaTime);

    // Detect mood changes and notify the lighting system
    const currentMood = this.sceneDirector.getCurrentLightingMood();
    if (currentMood !== this._lastMood) {
      this.eventBus.emit('scene:lighting:mood_changed', {
        from: this._lastMood,
        to: currentMood,
      });
      this._lastMood = currentMood;
    }
  }

  dispose() {
    this.sceneDirector = null;
    this.eventBus = null;
    super.dispose();
  }
}
