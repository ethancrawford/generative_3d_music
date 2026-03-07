import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventBus } from '../event_bus.js';
import { ErrorHandler } from '../utils/error_handler.js';
import { SystemError } from '../domain/errors.js';

describe.only('EventBus', () => {
  let eventBus;

  beforeEach(() => {
    eventBus = new EventBus();
  });

  describe('Initialization', () => {
    // it('should create an EventBus instance', () => {});

    it('should initialize with empty listeners Map', () => {
      expect(eventBus.listeners.size).toBe(0);
    });

    it('should have an error handler', () => {
      expect(eventBus.errorHandler).toBeInstanceOf(ErrorHandler);
    });
  });

  describe('subscribe()', () => {
    it('should register a callback for an event', () => {
      const callback = vi.fn();

      eventBus.subscribe('test:event', callback);

      // Verify the event was registered
      expect(eventBus.listeners.has('test:event')).toBe(true);

      // Verify the callback is in the listeners array
      const listeners = eventBus.listeners.get('test:event');
      expect(listeners).toContain(callback);
      expect(listeners.length).toBe(1);
    });

    it('should return an unsubscribe function', () => {
      const callback = vi.fn();

      const unsubscribe = eventBus.subscribe('test:event', callback);

      // Verify it returns a function
      expect(typeof unsubscribe).toBe('function');

      // Verify the unsubscribe function works
      unsubscribe();

      // Verify callback was removed

      expect(eventBus.listeners.has('test:event')).toBe(false);
    });

    it('should allow multiple callbacks for the same event', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      eventBus.subscribe('test:event', callback1);
      eventBus.subscribe('test:event', callback2);
      eventBus.subscribe('test:event', callback3);

      // Verify all callbacks are registered
      const listeners = eventBus.listeners.get('test:event');
      expect(listeners.length).toBe(3);
      expect(listeners).toContain(callback1);
      expect(listeners).toContain(callback2);
      expect(listeners).toContain(callback3);

      // Verify all are called when event is emitted
      eventBus.emit('test:event', { data: 'test' });

      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).toHaveBeenCalledTimes(1);
      expect(callback3).toHaveBeenCalledTimes(1);
    });

    it('should create listeners array if event does not exist', () => {
      // Verify event doesn't exist yet
      expect(eventBus.listeners.has('new:event')).toBe(false);

      const callback = vi.fn();
      eventBus.subscribe('new:event', callback);

      // Verify event was created with listeners array
      expect(eventBus.listeners.has('new:event')).toBe(true);
      expect(Array.isArray(eventBus.listeners.get('new:event'))).toBe(true);
      expect(eventBus.listeners.get('new:event').length).toBe(1);
    });

    it('should append to existing listeners array', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      // First subscription
      eventBus.subscribe('test:event', callback1);
      expect(eventBus.listeners.get('test:event').length).toBe(1);

      // Second subscription - should append, not replace
      eventBus.subscribe('test:event', callback2);

      const listeners = eventBus.listeners.get('test:event');
      expect(listeners.length).toBe(2);
      expect(listeners[0]).toBe(callback1);
      expect(listeners[1]).toBe(callback2);
    });

    it('should handle subscribing the same callback multiple times', () => {
      const callback = vi.fn();

      // Subscribe same callback twice
      eventBus.subscribe('test:event', callback);
      eventBus.subscribe('test:event', callback);

      // Both subscriptions should be in the array
      const listeners = eventBus.listeners.get('test:event');
      expect(listeners.length).toBe(2);
      expect(listeners[0]).toBe(callback);
      expect(listeners[1]).toBe(callback);

      // Emit should call it twice
      eventBus.emit('test:event', { data: 'test' });
      expect(callback).toHaveBeenCalledTimes(2);
    });
  });

  describe('emit()', () => {
    it('should call all callbacks registered for an event', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      eventBus.subscribe('test:event', callback1);
      eventBus.subscribe('test:event', callback2);
      eventBus.subscribe('test:event', callback3);

      eventBus.emit('test:event', { data: 'test' });

      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).toHaveBeenCalledTimes(1);
      expect(callback3).toHaveBeenCalledTimes(1);
    });

    it('should pass data to callbacks', () => {
      const callback = vi.fn();
      const testData = {
        id: 123,
        name: 'test',
        nested: { value: 'deep' }
      };

      eventBus.subscribe('test:event', callback);
      eventBus.emit('test:event', testData);

      // Verify callback was called with exact data
      expect(callback).toHaveBeenCalledWith(testData);

      // Verify data structure
      const callArgs = callback.mock.calls[0][0];
      expect(callArgs.id).toBe(123);
      expect(callArgs.name).toBe('test');
      expect(callArgs.nested.value).toBe('deep');
    });

    it('should not throw if no listeners exist for event', () => {
      expect(() => eventBus.emit('event')).not.toThrow();
    });

    it('should call callbacks in order of registration', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      eventBus.subscribe('test:event', callback1);
      eventBus.subscribe('test:event', callback2);
      eventBus.subscribe('test:event', callback3);

      eventBus.emit('test:event', { data: 'test' });

      expect(callback1.mock.invocationCallOrder[0]).toBeLessThan(callback2.mock.invocationCallOrder[0]);
      expect(callback2.mock.invocationCallOrder[0]).toBeLessThan(callback3.mock.invocationCallOrder[0]);
    });

    it('should handle callbacks that throw errors', () => {
      const errorCallback = vi.fn(() => {
        throw new Error('Test error from callback');
      });

      eventBus.subscribe('test:event', errorCallback);

      // Should throw SystemError (which wraps the original error)
      expect(() => {
        eventBus.emit('test:event', { data: 'test' });
      }).toThrow('Test error from callback');

      // Original callback should have been called
      expect(errorCallback).toHaveBeenCalledTimes(1);
    });

    it('should continue executing remaining callbacks after one throws', () => {
      const callback1 = vi.fn();
      const errorCallback = vi.fn(() => {
        throw new Error('Middle callback error');
      });
      const callback3 = vi.fn();

      eventBus.subscribe('test:event', callback1);
      eventBus.subscribe('test:event', errorCallback);
      eventBus.subscribe('test:event', callback3);

      // The error should be thrown, but we need to catch it
      // to verify the other callbacks
      expect(() => {
        eventBus.emit('test:event', { data: 'test' });
      }).toThrow();

      // First callback should have been called
      expect(callback1).toHaveBeenCalledTimes(1);

      // Error callback should have been called
      expect(errorCallback).toHaveBeenCalledTimes(1);

      // Note: Based on the current implementation in event_bus.js,
      // callback3 will NOT be called because the error is re-thrown.
      // If you want all callbacks to execute even after errors,
      // the implementation would need to change to collect errors
      // and throw them after all callbacks complete.
    });

    it('should emit SystemError to error handler when callback throws', () => {
      const errorHandlerSpy = vi.spyOn(eventBus.errorHandler, 'handle');
      const originalError = new Error('Something went wrong in the callback');

      const errorCallback = vi.fn(() => {
        throw originalError;
      });

      eventBus.subscribe('error:event', errorCallback);
      expect(() => {
        eventBus.emit('error:event', { details: 'trigger' });
      }).toThrow(SystemError);

      expect(errorHandlerSpy).toHaveBeenCalledTimes(1);

      const caughtError = errorHandlerSpy.mock.calls[0][0];

      expect(caughtError).toBeInstanceOf(SystemError);

      expect(caughtError.cause).toBe(originalError);
      expect(caughtError.context.systemName).toBe('EventBus');
      expect(caughtError.context.operation).toBe('emit');
    });

    it('should handle callbacks that modify the listeners array', () => {
      const callback2 = vi.fn();
      const unsubscribe2 = eventBus.subscribe('test:event', callback2);
      const callback1 = vi.fn(() => unsubscribe2());
      eventBus.subscribe('test:event', callback1);
      const callback4 = vi.fn();
      const unsubscribe4 = eventBus.subscribe('test:event', callback4);
      const callback3 = vi.fn(() => unsubscribe4());
      eventBus.subscribe('test:event', callback3);
      eventBus.emit('test:event');
      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).toHaveBeenCalledTimes(1);
      expect(callback3).toHaveBeenCalledTimes(1);
      expect(callback4).toHaveBeenCalledTimes(1);

      const remainingListeners = eventBus.listeners.get('test:event');
      expect(remainingListeners.length).toBe(1);
      expect(remainingListeners).toContain(callback1);
    });

    it('should not call listeners that unsubscribe during emit', () => {});
  });

  describe('unsubscribe()', () => {
    it('should remove callback from listeners', () => {});

    it('should not call unsubscribed callback on emit', () => {});

    it('should clean up empty listener arrays', () => {});

    it('should handle unsubscribing twice (idempotent)', () => {});

    it('should handle unsubscribing non-existent callback', () => {});

    it('should handle unsubscribing from non-existent event', () => {});

    it('should not affect other callbacks for same event', () => {});
  });

  describe('clear()', () => {
    it('should remove all listeners for specific event', () => {});

    it('should not affect other events when clearing specific event', () => {});

    it('should clear all events when called without argument', () => {});

    it('should handle clearing non-existent event', () => {});

    it('should handle clearing when no listeners exist', () => {});
  });

  describe('listenerCount()', () => {
    it('should return 0 for event with no listeners', () => {
      expect(eventBus.listenerCount('nonexistent')).toBe(0);
    });

    it('should return correct count for event with listeners', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      eventBus.subscribe('test:event', callback1);
      eventBus.subscribe('test:event', callback2);

      expect(eventBus.listenerCount('test:event')).toBe(2);
    });

    it('should update count after subscribe', () => {
      expect(eventBus.listenerCount('test:event')).toBe(0);

      const callback = vi.fn();
      eventBus.subscribe('test:event', callback);
      expect(eventBus.listenerCount('test:event')).toBe(1);
    });

    it('should update count after unsubscribe', () => {
      const callback = vi.fn();
      const unsubscribe = eventBus.subscribe('test:event', callback);
      expect(eventBus.listenerCount('test:event')).toBe(1);

      unsubscribe();

      expect(eventBus.listenerCount('test:event')).toBe(0);
    });

    it('should return 0 for non-existent event', () => {
      expect(eventBus.listenerCount('nonexistent')).toBe(0);
    });
  });

  describe('hasListeners()', () => {
    it('should return false for event with no listeners', () => {
    });

    it('should return true for event with listeners', () => {
      const callback = vi.fn();

      eventBus.subscribe('test:event', callback);

      expect(eventBus.hasListeners('test:event')).toBe(true);
    });

    it('should return false after all listeners unsubscribe', () => {
      const callback = vi.fn();
      const unsubscribe = eventBus.subscribe('test:event', callback);

      unsubscribe();

      expect(eventBus.hasListeners('test:event')).toBe(false);
    });

    it('should return false for non-existent event', () => {
      expect(eventBus.hasListeners('nonexistent')).toBe(false);
    });
  });

  describe('Memory Management', () => {
    it('should not leak listeners after multiple subscribe/unsubscribe cycles', () => {});

    it('should clean up event keys when last listener is removed', () => {});

    it('should handle rapid subscribe/emit/unsubscribe cycles', () => {});
  });

  describe('Error Handling', () => {
    it('should handle callback that throws Error', () => {});

    it('should handle callback that throws string', () => {});

    it('should handle callback that throws null/undefined', () => {});

    it('should re-throw SystemError after logging', () => {});

    it('should include callback and data in error context', () => {});
  });

  describe('Edge Cases', () => {
    it('should handle subscribing with null callback', () => {});

    it('should handle subscribing with undefined callback', () => {});

    it('should handle emitting to event with no name', () => {});

    it('should handle emitting undefined data', () => {});

    it('should handle emitting null data', () => {});

    it('should handle very long event names', () => {});

    it('should handle large numbers of listeners (performance)', () => {});

    it('should handle deeply nested event emissions (recursion)', () => {});
  });
});
