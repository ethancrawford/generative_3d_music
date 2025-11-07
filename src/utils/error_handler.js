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
   * Clear error log
   */
  clearLog() {
    this.errorLog = [];
    this.errorCounts.clear();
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
