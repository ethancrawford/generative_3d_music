import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Disposable, using, createDisposable } from '../disposable.js';

describe('Disposable', () => {
  let disposable;

  beforeEach(() => {
    disposable = new Disposable();
  });

  describe('basic functionality', () => {
    it('is expected to track and dispose resources', () => {
      const mockDispose = vi.fn();

      disposable.registerDisposable({ dispose: mockDispose });

      expect(disposable.isDisposed).toBe(false);
      disposable.dispose();
      expect(disposable.isDisposed).toBe(true);
      expect(mockDispose).toHaveBeenCalledOnce();
    });

    it('is expected to handle multiple disposables', () => {
      const dispose1 = vi.fn();
      const dispose2 = vi.fn();
      const dispose3 = vi.fn();

      disposable.registerDisposable({ dispose: dispose1 });
      disposable.registerDisposable({ dispose: dispose2 });
      disposable.registerDisposable({ dispose: dispose3 });

      disposable.dispose();

      expect(dispose1).toHaveBeenCalledOnce();
      expect(dispose2).toHaveBeenCalledOnce();
      expect(dispose3).toHaveBeenCalledOnce();
    });

    it('is expected to dispose in reverse order (LIFO)', () => {
      const order = [];

      disposable.registerDisposable({ dispose: () => order.push(1) });
      disposable.registerDisposable({ dispose: () => order.push(2) });
      disposable.registerDisposable({ dispose: () => order.push(3) });

      disposable.dispose();

      expect(order).toEqual([3, 2, 1]);
    });

    it('is expected to handle function disposables', () => {
      const mockFn = vi.fn();

      disposable.registerDisposable(mockFn);
      disposable.dispose();

      expect(mockFn).toHaveBeenCalledOnce();
    });
  });

  describe('event listeners', () => {
    it('is expected to clean up event listeners', () => {
      const target = document.createElement('div');
      const handler = vi.fn();

      disposable.registerEventListener(target, 'click', handler);

      // Trigger event
      target.click();
      expect(handler).toHaveBeenCalledOnce();

      // Dispose
      disposable.dispose();

      // Event should no longer trigger
      target.click();
      expect(handler).toHaveBeenCalledOnce(); // Still just once
    });

    it('is expected to handle event listener options', () => {
      const target = document.createElement('div');
      const handler = vi.fn();

      disposable.registerEventListener(target, 'click', handler, { once: true });

      target.click();
      expect(handler).toHaveBeenCalledOnce();

      disposable.dispose(); // Should not throw
    });

    it('is expected to return the handler for reference', () => {
      const target = document.createElement('div');
      const handler = vi.fn();

      const returnedHandler = disposable.registerEventListener(target, 'click', handler);

      expect(returnedHandler).toBe(handler);
    });
  });

  describe('subscriptions', () => {
    it('is expected to register and call unsubscribe functions', () => {
      const unsubscribe = vi.fn();

      disposable.registerSubscription(unsubscribe);
      disposable.dispose();

      expect(unsubscribe).toHaveBeenCalledOnce();
    });

    it('is expected to throw if subscription is not a function', () => {
      expect(() => {
        disposable.registerSubscription('not a function');
      }).toThrow('Subscription must be a function');
    });

    it('is expected to return the unsubscribe function', () => {
      const unsubscribe = vi.fn();
      const returned = disposable.registerSubscription(unsubscribe);

      expect(returned).toBe(unsubscribe);
    });
  });

  describe('timers', () => {
    it('is expected to clear timeout on dispose', () => {
      vi.useFakeTimers();

      const callback = vi.fn();
      const timerId = setTimeout(callback, 1000);

      disposable.registerTimer(timerId, 'timeout');
      disposable.dispose();

      vi.advanceTimersByTime(1000);
      expect(callback).not.toHaveBeenCalled();

      vi.useRealTimers();
    });

    it('is expected to clear interval on dispose', () => {
      vi.useFakeTimers();

      const callback = vi.fn();
      const timerId = setInterval(callback, 100);

      disposable.registerTimer(timerId, 'interval');
      disposable.dispose();

      vi.advanceTimersByTime(500);
      expect(callback).not.toHaveBeenCalled();

      vi.useRealTimers();
    });

    it('is expected to return the timer ID', () => {
      const timerId = setTimeout(() => {}, 1000);
      const returned = disposable.registerTimer(timerId);

      expect(returned).toBe(timerId);

      disposable.dispose();
      clearTimeout(timerId); // Cleanup
    });
  });

  describe('error handling', () => {
    it('is expected to continue disposing even if one disposal throws', () => {
      const dispose1 = vi.fn();
      const dispose2 = vi.fn(() => { throw new Error('Disposal error'); });
      const dispose3 = vi.fn();

      disposable.registerDisposable({ dispose: dispose1 });
      disposable.registerDisposable({ dispose: dispose2 });
      disposable.registerDisposable({ dispose: dispose3 });

      // Should not throw
      expect(() => disposable.dispose()).not.toThrow();

      // All should have been called
      expect(dispose1).toHaveBeenCalled();
      expect(dispose2).toHaveBeenCalled();
      expect(dispose3).toHaveBeenCalled();
    });

    it('is expected to log errors during disposal', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      disposable.registerDisposable({
        dispose: () => { throw new Error('Test error'); }
      });

      disposable.dispose();

      expect(consoleSpy).toHaveBeenCalledWith(
        'Error during disposal:',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });
  });

  describe('state management', () => {
    it('is expected to prevent registration after disposal', () => {
      disposable.dispose();

      expect(() => {
        disposable.registerDisposable({ dispose: () => {} });
      }).toThrow('Cannot register disposable on disposed object');
    });

    it('is expected to allow multiple dispose calls', () => {
      const mockDispose = vi.fn();
      disposable.registerDisposable({ dispose: mockDispose });

      disposable.dispose();
      disposable.dispose(); // Second call

      expect(mockDispose).toHaveBeenCalledOnce(); // Only once
    });

    it('is expected to clear disposables after disposal', () => {
      disposable.registerDisposable({ dispose: () => {} });
      disposable.dispose();

      expect(disposable._disposables).toEqual([]);
    });
  });
});

describe('using helper', () => {
  it('is expected to dispose resource after function completes', async () => {
    const resource = new Disposable();
    const disposeSpy = vi.spyOn(resource, 'dispose');

    await using(resource, async (r) => {
      expect(r).toBe(resource);
      expect(disposeSpy).not.toHaveBeenCalled();
    });

    expect(disposeSpy).toHaveBeenCalledOnce();
  });

  it('is expected to dispose resource even if function throws', async () => {
    const resource = new Disposable();
    const disposeSpy = vi.spyOn(resource, 'dispose');

    await expect(
      using(resource, async () => {
        throw new Error('Test error');
      })
    ).rejects.toThrow('Test error');

    expect(disposeSpy).toHaveBeenCalledOnce();
  });

  it('is expected to return function result', async () => {
    const resource = new Disposable();

    const result = await using(resource, async () => {
      return 42;
    });

    expect(result).toBe(42);
  });
});

describe('createDisposable helper', () => {
  it('is expected to create wrapped disposable resource', () => {
    const createFn = vi.fn(() => ({ data: 'test' }));
    const disposeFn = vi.fn();

    const disposable = createDisposable(createFn, disposeFn);

    expect(createFn).toHaveBeenCalledOnce();
    expect(disposable.resource).toEqual({ data: 'test' });

    disposable.dispose();

    expect(disposeFn).toHaveBeenCalledWith({ data: 'test' });
  });
});
