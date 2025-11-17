import debug from "debug";
import { Disposable } from "../../utils/disposable.js";

const log = debug("app:systems");
log.log = console.log.bind(console);
/**
 * Base class for all ECS systems
 *
 * Systems process entities that have specific component combinations.
 * This base class now extends Disposable to provide automatic resource management.
 *
 * Subclasses should:
 * 1. Define requiredComponents() static getter
 * 2. Implement update(deltaTime) for per-frame logic
 * 3. Override dispose() if they have resources to clean up (call super.dispose() at end)
 * 4. Use this.registerSubscription(), this.registerTimer(), etc. for automatic cleanup
 *
 * Example:
 * ```javascript
 * class MySystem extends System {
 *   constructor(world, eventBus) {
 *     super(world);
 *     this.eventBus = eventBus;
 *
 *     // Subscriptions auto-cleaned on dispose
 *     this.registerSubscription(
 *       eventBus.subscribe('event', handler)
 *     );
 *   }
 *
 *   static get requiredComponents() {
 *     return [Transform, MyComponent];
 *   }
 *
 *   update(deltaTime) {
 *     for (const entity of this.entities) {
 *       // Process entity
 *     }
 *   }
 *
 *   dispose() {
 *     // Custom cleanup
 *     this.myResource = null;
 *
 *     // Parent handles subscriptions, timers
 *     super.dispose();
 *   }
 * }
 * ```
 */
class System extends Disposable {
  constructor(world) {
    super();
    this.world = world;
    this.entities = new Set();
  }

  /**
   * Override this to specify which components entities must have
   * @returns {Array<Component>} Array of required component classes
   */
  static get requiredComponents() {
    return [];
  }

  /**
   * Add an entity to this system
   * @param {Entity} entity
   */
  addEntity(entity) {
    this.entities.add(entity);
    this.onEntityAdded(entity);
  }

  /**
   * Remove an entity from this system
   * @param {Entity} entity
   */
  removeEntity(entity) {
    this.entities.delete(entity);
    this.onEntityRemoved(entity);
  }

  /**
   * Called when an entity is added to this system
   * Override to perform setup on the entity
   * @param {Entity} entity
   */
  onEntityAdded(entity) {}

  /**
   * Called when an entity is removed from this system
   * Override to perform cleanup on the entity
   * @param {Entity} entity
   */
  onEntityRemoved(entity) {}

  /**
   * Update all entities in this system
   * Override to implement per-frame logic
   * @param {number} deltaTime - Time since last frame in seconds
   */
  update(deltaTime) {}

  /**
   * Clean up system resources
   *
   * Subclasses should override this if they have resources to clean up.
   * Always call super.dispose() at the end.
   *
   * Base implementation:
   * - Clears entity set
   * - Nulls world reference
   * - Calls Disposable.dispose() to clean up registered resources
   */
  dispose() {
    if (this._isDisposed) {
      return;
    }

    log(`[${this.constructor.name}] Disposing system`);

    // Clear entity references
    this.entities.clear();
    this.world = null;

    // Parent cleans up registered timers, subscriptions, event listeners
    super.dispose();
  }
}

export { System };
