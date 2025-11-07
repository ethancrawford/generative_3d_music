// src/utils/__tests__/error_handler.test.js

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ErrorHandler, withErrorHandling, withErrorHandlingSync } from '../error_handler.js';
import { AppError, SimulationError } from '../../domain/errors.js';

describe('ErrorHandler', () => {
  let handler;
  let mockEventBus;

  beforeEach(() => {
    mockEventBus = {
      emit: vi.fn()
    };
    handler = new ErrorHandler(mockEventBus);
  });

  describe('handle', () => {
    it('is expected to log and record error', () => {
      const error = new Error('Test error');

      handler.handle(error, { foo: 'bar' });

      expect(handler.getTotalErrorCount()).toBe(1);
      const recent = handler.getRecentErrors(1);
      expect(recent[0].error.message).toBe('Test error');
      expect(recent[0].context.foo).toBe('bar');
    });

    it('is expected to emit error event', () => {
      const error = new SimulationError('test', new Error('Cause'));

      handler.handle(error);

      expect(mockEventBus.emit).toHaveBeenCalledWith('app:error', expect.objectContaining({
        error: expect.objectContaining({
        name: 'SimulationError',
          message: expect.stringContaining('test')
        })
      }));
    });

    it('is expected to return the error for chaining', () => {
      const error = new Error('Test');
      const result = handler.handle(error);

      expect(result).toBe(error);
    });

    it('is expected to handle AppError specially', () => {
      const error = new AppError('App error', { custom: 'data' });

      handler.handle(error);

      const recent = handler.getRecentErrors(1);
      expect(recent[0].error.context.custom).toBe('data');
    });

    it('is expected to track error frequency', () => {
      const error = new Error('Repeated error');

      for (let i = 0; i < 5; i++) {
        handler.handle(error);
      }

      const stats = handler.getErrorStats();
      expect(stats[0].count).toBe(5);
    });
  });

  describe('getRecentErrors', () => {
    it('is expected to return recent errors', () => {
      handler.handle(new Error('Error 1'));
      handler.handle(new Error('Error 2'));
      handler.handle(new Error('Error 3'));

      const recent = handler.getRecentErrors(2);
      expect(recent.length).toBe(2);
      expect(recent[1].error.message).toBe('Error 3');
    });

    it('is expected to default to 10 errors', () => {
      for (let i = 0; i < 15; i++) {
        handler.handle(new Error(`Error ${i}`));
      }

      const recent = handler.getRecentErrors();
      expect(recent.length).toBe(10);
    });
  });

  describe('getErrorStats', () => {
    it('is expected to return error frequency statistics', () => {
      handler.handle(new Error('Error A'));
      handler.handle(new Error('Error A'));
      handler.handle(new Error('Error A'));
      handler.handle(new Error('Error B'));
      handler.handle(new Error('Error B'));
      handler.handle(new Error('Error C'));

      const stats = handler.getErrorStats();

      expect(stats.length).toBe(3);
      expect(stats[0].count).toBe(3); // Error A
      expect(stats[1].count).toBe(2); // Error B
      expect(stats[2].count).toBe(1); // Error C
    });

    it('is expected to return empty array when no errors', () => {
      const stats = handler.getErrorStats();
      expect(stats).toEqual([]);
    });
  });

  describe('clearLog', () => {
    it('is expected to clear error log and stats', () => {
      handler.handle(new Error('Test 1'));
      handler.handle(new Error('Test 2'));

      expect(handler.getTotalErrorCount()).toBe(2);

      handler.clearLog();

      expect(handler.getTotalErrorCount()).toBe(0);
      expect(handler.getErrorStats()).toEqual([]);
    });
  });

  describe('maxLogSize', () => {
    it('is expected to trim log when exceeding max size', () => {
      handler.maxLogSize = 5;

      for (let i = 0; i < 10; i++) {
        handler.handle(new Error(`Error ${i}`));
      }

      expect(handler.getTotalErrorCount()).toBe(5);
      const recent = handler.getRecentErrors(5);
      expect(recent[4].error.message).toBe('Error 9'); // Latest error
    });
  });
});

describe('withErrorHandling', () => {
  let handler;

  beforeEach(() => {
    handler = new ErrorHandler();
  });

  it('is expected to wrap async function and handle errors', async () => {
    const fn = async () => {
      throw new Error('Async error');
    };

    const wrapped = withErrorHandling(fn, handler, { context: 'test' });

    await expect(wrapped()).rejects.toThrow('Async error');
    expect(handler.getTotalErrorCount()).toBe(1);
  });

  it('is expected to pass through successful results', async () => {
    const fn = async (x, y) => x + y;

    const wrapped = withErrorHandling(fn, handler);
    const result = await wrapped(2, 3);

    expect(result).toBe(5);
    expect(handler.getTotalErrorCount()).toBe(0);
  });

  it('is expected to include args in context', async () => {
    const fn = async (a, b) => {
      throw new Error('Test');
    };

    const wrapped = withErrorHandling(fn, handler);

    await expect(wrapped(1, 2)).rejects.toThrow();

    const recent = handler.getRecentErrors(1);
    expect(recent[0].context.args).toEqual([1, 2]);
  });
});

describe('withErrorHandlingSync', () => {
  let handler;

  beforeEach(() => {
    handler = new ErrorHandler();
  });

  it('is expected to wrap sync function and handle errors', () => {
    const fn = () => {
      throw new Error('Sync error');
    };

    const wrapped = withErrorHandlingSync(fn, handler);

    expect(() => wrapped()).toThrow('Sync error');
    expect(handler.getTotalErrorCount()).toBe(1);
  });

  it('is expected to pass through successful results', () => {
    const fn = (x, y) => x * y;

    const wrapped = withErrorHandlingSync(fn, handler);
    const result = wrapped(3, 4);

    expect(result).toBe(12);
    expect(handler.getTotalErrorCount()).toBe(0);
  });

  it('is expected to include args in context', () => {
    const fn = (a, b) => {
      throw new Error('Test');
    };

    const wrapped = withErrorHandlingSync(fn, handler);

    expect(() => wrapped(5, 6)).toThrow();

    const recent = handler.getRecentErrors(1);
    expect(recent[0].context.args).toEqual([5, 6]);
  });
});
