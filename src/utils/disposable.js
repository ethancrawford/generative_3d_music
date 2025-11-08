/**
 * Base class for objects that need cleanup
 * Provides automatic tracking and disposal of resources
 */
export class Disposable {
  constructor() {
    this._isDisposed = false;
    this._disposables = [];
  }

  /**
   * Check if already disposed
   */
  get isDisposed() {
    return this._isDisposed;
  }

  /**
   * Register a disposable resource
   * @param {Object|Function} disposable - Object with dispose() method or cleanup function
   * @returns {Object|Function} The disposable (for chaining)
   */
  registerDisposable(disposable) {
    if (this._isDisposed) {
      throw new Error('Cannot register disposable on disposed object');
    }
    this._disposables.push(disposable);
    return disposable;
  }

  /**
   * Register an event listener for automatic cleanup
   * @param {EventTarget} target - DOM element or event target
   * @param {string} event - Event name
   * @param {Function} handler - Event handler
   * @param {Object} options - Event listener options
   * @returns {Function} The handler (for reference)
   */
  registerEventListener(target, event, handler, options) {
    if (this._isDisposed) {
      throw new Error('Cannot register event listener on disposed object');
    }

    target.addEventListener(event, handler, options);

    this._disposables.push({
      dispose: () => target.removeEventListener(event, handler, options)
    });

    return handler;
  }

  /**
   * Register a subscription (returns unsubscribe function)
   * @param {Function} unsubscribe - Function to call on disposal
   * @returns {Function} The unsubscribe function
   */
  registerSubscription(unsubscribe) {
    if (this._isDisposed) {
      throw new Error('Cannot register subscription on disposed object');
    }

    if (typeof unsubscribe !== 'function') {
      throw new Error('Subscription must be a function');
    }

    this._disposables.push({ dispose: unsubscribe });
    return unsubscribe;
  }

  /**
   * Register a timer for automatic cleanup
   * @param {number} timerId - setTimeout or setInterval ID
   * @param {string} type - 'timeout' or 'interval'
   * @returns {number} The timer ID
   */
  registerTimer(timerId, type = 'timeout') {
    if (this._isDisposed) {
      throw new Error('Cannot register timer on disposed object');
    }

    const clearFn = type === 'interval' ? clearInterval : clearTimeout;
    
    this._disposables.push({
      dispose: () => clearFn(timerId)
    });

    return timerId;
  }

  /**
   * Dispose of all resources
   */
  dispose() {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;

    // Dispose in reverse order (LIFO - last in, first out)
    for (let i = this._disposables.length - 1; i >= 0; i--) {
      const disposable = this._disposables[i];
      try {
        if (typeof disposable.dispose === 'function') {
          disposable.dispose();
        } else if (typeof disposable === 'function') {
          disposable();
        }
      } catch (error) {
        console.error('Error during disposal:', error);
      }
    }

    this._disposables = [];
  }
}

/**
 * Helper to ensure disposal on error
 * @param {Disposable} resource - Resource to dispose
 * @param {Function} fn - Function to execute
 * @returns {Promise} Result of fn
 */
export const using = async (resource, fn) => {
  try {
    return await fn(resource);
  } finally {
    if (resource && typeof resource.dispose === 'function') {
      resource.dispose();
    }
  }
};

/**
 * Helper to create a disposable wrapper around a resource
 * @param {Function} createFn - Function that creates the resource
 * @param {Function} disposeFn - Function that cleans up the resource
 * @returns {Disposable} Wrapped resource
 */
export const createDisposable = (createFn, disposeFn) => {
  const disposable = new Disposable();
  disposable.resource = createFn();
  disposable.registerDisposable({ dispose: () => disposeFn(disposable.resource) });
  return disposable;
};
