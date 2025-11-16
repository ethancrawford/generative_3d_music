// src/utils/error_handler.js

import debug from 'debug';
import { AppError } from '../domain/errors.js';

const log = debug('app:error');
log.log = console.error.bind(console);

/**
 * Central error handler
 */
export class ErrorHandler {
  constructor(eventBus = null) {
    this.eventBus = eventBus;
    this.errorLog = [];
    this.maxLogSize = 100;
    this.errorCounts = new Map(); // Track error frequency
    this.lastCleanup = Date.now();
    this.cleanupInterval = 60000; // Clean every minute
    this.maxErrorAge = 3600000; // Keep errors for 1 hour
  }

  /**
   * Handle an error consistently
   * @param {Error} error - The error to handle
   * @param {Object} context - Additional context
   * @returns {Error} The original error (for chaining/rethrowing)
   */
  handle(error, context = {}) {
    // Log the error
    this.logError(error, context);

    // Store in error log
    this.recordError(error, context);

    // Track error frequency
    this.trackErrorFrequency(error);

    // Emit error event
    if (this.eventBus) {
      this.eventBus.emit('app:error', {
        error: error instanceof AppError ? error.toJSON() : {
          name: error.name,
          message: error.message,
          stack: error.stack
        },
        context
      });
    }

    // In development, also log to console with stack trace
    if (process.env.NODE_ENV !== 'production') {
      console.error('❌ Error occurred:', error);
      if (Object.keys(context).length > 0) {
        console.error('📋 Context:', context);
      }
      if (error.stack) {
        console.error('📚 Stack trace:', error.stack);
      }
    }

    // Periodic cleanup of old errors
    const now = Date.now();
    if (now - this.lastCleanup > this.cleanupInterval) {
      this.pruneOldErrors();
      this.lastCleanup = now;
    }

    return error;
  }

  /**
   * Log error with debug
   */
  logError(error, context) {
    if (error instanceof AppError) {
      log(`[${error.name}] ${error.message}`, error.context, context);
    } else {
      log(`[${error.name}] ${error.message}`, context);
    }
  }

  /**
   * Record error for later analysis
   */
  recordError(error, context) {
    this.errorLog.push({
      timestamp: Date.now(),
      error: error instanceof AppError ? error.toJSON() : {
        name: error.name,
        message: error.message,
        stack: error.stack
      },
      context
    });

    // Trim log if too large
    if (this.errorLog.length > this.maxLogSize) {
      this.errorLog.shift();
    }
  }

  /**
   * Track error frequency for pattern detection
   */
  trackErrorFrequency(error) {
    const key = `${error.name}:${error.message}`;
    const count = this.errorCounts.get(key) || 0;
    this.errorCounts.set(key, count + 1);

    // Warn if same error occurs frequently
    if (count + 1 >= 10) {
      console.warn(`⚠️  Error "${error.name}" has occurred ${count + 1} times`);
    }
  }

  /**
   * Get recent errors
   */
  getRecentErrors(count = 10) {
    return this.errorLog.slice(-count);
  }

  /**
   * Get error frequency statistics
   */
  getErrorStats() {
    const stats = Array.from(this.errorCounts.entries())
      .map(([key, count]) => ({ error: key, count }))
      .sort((a, b) => b.count - a.count);

    return stats;
  }

  /**
   * Remove errors older than maxErrorAge
   */
  pruneOldErrors() {
    const cutoffTime = Date.now() - this.maxErrorAge;
    const sizeBefore = this.errorLog.length;

    // Remove old errors from log
    this.errorLog = this.errorLog.filter(entry => entry.timestamp > cutoffTime);

    // Also prune error counts for errors we no longer have in the log
    // Build set of error keys still in the log
    const activeErrorKeys = new Set();
    this.errorLog.forEach(entry => {
      const key = `${entry.error.name}:${entry.error.message}`;
      activeErrorKeys.add(key);
    });

    // Remove counts for errors no longer in log
    for (const [key] of this.errorCounts) {
      if (!activeErrorKeys.has(key)) {
        this.errorCounts.delete(key);
      }
    }

    const sizeAfter = this.errorLog.length;
    const removed = sizeBefore - sizeAfter;

    if (removed > 0) {
      console.log(`[ErrorHandler] Pruned ${removed} old errors (older than ${this.maxErrorAge / 1000}s)`);
    }
  }

  /**
   * Manually trigger cleanup and return stats
   */
  cleanup() {
    this.pruneOldErrors();

    return {
      errorLogSize: this.errorLog.length,
      uniqueErrorTypes: this.errorCounts.size,
      oldestError: this.errorLog.length > 0 ?
        new Date(this.errorLog[0].timestamp).toISOString() : null,
      newestError: this.errorLog.length > 0 ?
        new Date(this.errorLog[this.errorLog.length - 1].timestamp).toISOString() : null
    };
}

  /**
   * Clear error log
   */
  clearLog() {
    this.errorLog = [];
    this.errorCounts.clear();
    this.lastCleanup = Date.now(); // Reset cleanup timer
  }

  /**
   * Get total error count
   */
  getTotalErrorCount() {
    return this.errorLog.length;
  }
}

/**
 * Wrap an async function with error handling
 * @param {Function} fn - Async function to wrap
 * @param {ErrorHandler} errorHandler - Error handler instance
 * @param {Object} context - Additional context
 * @returns {Function} Wrapped function
 */
export const withErrorHandling = (fn, errorHandler, context = {}) => {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      errorHandler.handle(error, { ...context, args });
      throw error; // Re-throw after handling
    }
  };
};

/**
 * Wrap a sync function with error handling
 */
export const withErrorHandlingSync = (fn, errorHandler, context = {}) => {
  return (...args) => {
    try {
      return fn(...args);
    } catch (error) {
      errorHandler.handle(error, { ...context, args });
      throw error;
    }
  };
};

/**
 * Create a singleton error handler instance
 */
let globalErrorHandler = null;

export const getGlobalErrorHandler = () => {
  if (!globalErrorHandler) {
    globalErrorHandler = new ErrorHandler();
  }
  return globalErrorHandler;
};

export const setGlobalErrorHandler = (handler) => {
  globalErrorHandler = handler;
};
