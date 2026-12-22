import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAutosave } from '../viewer/autosave.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const deferred = () => {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('createAutosave', () => {
  it('debounces: many quick changes make one save, 500 ms after the last', async () => {
    const save = vi.fn().mockResolvedValue();
    const statuses = [];
    const autosave = createAutosave({ save, onStatus: (s) => statuses.push(s) });

    autosave.changed();
    await vi.advanceTimersByTimeAsync(300);
    autosave.changed();
    await vi.advanceTimersByTimeAsync(300);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['dirty', 'saving', 'saved']);
    expect(autosave.hasUnsavedChanges).toBe(false);
  });

  it('never loses a change made while a write is in flight', async () => {
    const first = deferred();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue();
    const autosave = createAutosave({ save });

    autosave.changed();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);

    autosave.changed(); // during the first write
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.status).toBe('saved');
  });

  it('on failure keeps the change, reports failed, and retries on the next change', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue();
    const autosave = createAutosave({ save });

    autosave.changed();
    await vi.advanceTimersByTimeAsync(500);
    expect(autosave.status).toBe('failed');
    expect(autosave.hasUnsavedChanges).toBe(true);

    autosave.changed();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.status).toBe('saved');
  });

  it('flush saves immediately and resolves true; false if the write fails', async () => {
    const save = vi.fn().mockResolvedValue();
    const autosave = createAutosave({ save });
    autosave.changed();
    await expect(autosave.flush()).resolves.toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1); // the debounce timer was cancelled

    const failing = createAutosave({ save: vi.fn().mockRejectedValue(new Error('x')) });
    failing.changed();
    await expect(failing.flush()).resolves.toBe(false);
  });

  it('flush with nothing pending is a no-op', async () => {
    const save = vi.fn();
    const autosave = createAutosave({ save });
    await expect(autosave.flush()).resolves.toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it('flush waits for an in-flight write', async () => {
    const inflight = deferred();
    const save = vi.fn().mockReturnValue(inflight.promise);
    const autosave = createAutosave({ save });
    autosave.changed();
    await vi.advanceTimersByTimeAsync(500);

    let done = false;
    const flushed = autosave.flush().then((r) => { done = r; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    inflight.resolve();
    await flushed;
    expect(done).toBe(true);
  });

  it('works with the real global timers without invoking them as methods of another object', async () => {
    // Regression: `timers.setTimeout(...)` threw "Illegal invocation" in a real
    // browser, which unit tests with fake timers could not show. This stand-in
    // reproduces the browser's rule: calling it with any `this` but undefined/globalThis fails.
    const strict = function strictSetTimeout(fn, ms) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return setTimeout(fn, ms);
    };
    const save = vi.fn().mockResolvedValue();
    const autosave = createAutosave({ save, timers: { setTimeout: strict, clearTimeout } });
    autosave.changed();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
