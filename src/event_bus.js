import { SystemError } from "./domain/errors.js";
import { ErrorHandler } from './utils/error_handler.js';

class EventBus {
  constructor() {
    this.listeners = new Map();
    this.errorHandler = new ErrorHandler(this);
  }

  /**
   * Subscribe to an event
   * @param {string} event - Event name
   * @param {Function} callback - Event handler
   * @returns {Function} Unsubscribe function
   */
  subscribe(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }

    const callbacks = this.listeners.get(event);
    callbacks.push(callback);

    // Return unsubscribe function
    return () => {
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }

      // Clean up empty listener arrays
      if (callbacks.length === 0) {
        this.listeners.delete(event);
      }
    };
  }

  /**
   * Emit an event
   * @param {string} event - Event name
   * @param {*} data - Event data
   */
  emit(event, data) {
    if (!this.listeners || this.listeners.size === 0) {
      return;
    }

    if (this.listeners.has(event)) {
      // Create a copy to avoid issues if a handler modifies the array
      const callbacks = [...this.listeners.get(event)];
      callbacks.forEach(callback => {
        try {
          callback(data);
        } catch (err) {
          const error = new SystemError('EventBus', 'emit', err, { callback, data });
          this.errorHandler.handle(error);
          throw error;
        }
      });
    }
  }

  /**
   * Remove all listeners for an event (or all events)
   * @param {string} [event] - Optional event name
   */
  clear(event) {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  /**
   * Get count of listeners for an event
   * @param {string} event - Event name
   * @returns {number} Listener count
   */
  listenerCount(event) {
    return this.listeners.get(event)?.length || 0;
  }

  /**
   * Check if an event has any listeners
   * @param {string} event - Event name
   * @returns {boolean} True if event has listeners
   */
  hasListeners(event) {
    return this.listenerCount(event) > 0;
  }
}

export { EventBus };
