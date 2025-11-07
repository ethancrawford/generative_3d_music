/**
 * Base error for all application errors
 * Uses standard Error.cause (ES2022) for error chaining
 */
export class AppError extends Error {
  constructor(message, options = {}) {
    // Separate the standard 'cause' from custom context
    const { cause, ...context } = options;

    // Call native Error constructor with cause
    super(message, { cause });

    // Set name for instanceof checks
    this.name = this.constructor.name;

    // Store custom context
    this.context = context;

    // Add timestamp
    this.timestamp = Date.now();

    // Clean V8 stack trace (if available)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Serialize error for logging/transmission
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      // Serialize the cause chain
      ...(this.cause && {
        cause: this.cause instanceof Error ? {
          name: this.cause.name,
          message: this.cause.message,
          stack: this.cause.stack,
          // Recurse for nested causes
          ...(this.cause.cause && {
            cause: this.cause instanceof AppError
              ? this.cause.toJSON().cause
              : { message: String(this.cause.cause) }
          })
        } : String(this.cause)
      }),
      context: this.context,
      timestamp: this.timestamp,
      stack: this.stack
    };
  }
}

/**
 * Simulation/world errors
 */
export class SimulationError extends AppError {
  constructor(operation, cause, context = {}) {
    const causeMessage = cause
      ? `: ${cause instanceof Error ? cause.message : cause}`
      : '';

    super(
      `Simulation failed during '${operation}'${causeMessage}`,
      { cause, operation, ...context }
    );
  }
}

/**
 * Network communication errors
 */
export class NetworkError extends AppError {
  constructor(operation, cause, context = {}) {
    const causeMessage = cause
      ? `: ${cause instanceof Error ? cause.message : cause}`
      : '';

    super(
      `Network operation '${operation}' failed${causeMessage}`,
      { cause, operation, ...context }
    );
  }
}

/**
 * Message validation errors
 */
export class ValidationError extends AppError {
  constructor(fieldName, value, reason, context = {}) {
    super(
      `Validation failed for '${fieldName}': ${reason}`,
      { fieldName, value, reason, ...context }
    );
  }
}

/**
 * Resource (mesh, geometry, etc.) errors
 */
export class ResourceError extends AppError {
  constructor(resourceType, resourceId, operation, context = {}) {
    super(
      `Resource error: ${operation} failed for ${resourceType} '${resourceId}'`,
      { resourceType, resourceId, operation, ...context }
    );
  }
}

/**
 * Configuration errors
 */
export class ConfigurationError extends AppError {
  constructor(configPath, reason, context = {}) {
    super(
      `Configuration error at '${configPath}': ${reason}`,
      { configPath, reason, ...context }
    );
  }
}

/**
 * Entity/Component errors
 */
export class EntityError extends AppError {
  constructor(entityId, operation, reason, context = {}) {
    super(
      `Entity ${entityId}: ${operation} failed - ${reason}`,
      { entityId, operation, reason, ...context }
    );
  }
}

/**
 * System errors (ECS systems)
 */
export class SystemError extends AppError {
  constructor(systemName, operation, cause, context = {}) {
    const causeMessage = cause
      ? `: ${cause instanceof Error ? cause.message : cause}`
      : '';

    super(
      `System '${systemName}' failed during ${operation}${causeMessage}`,
      { cause, systemName, operation, ...context }
    );
  }
}

/**
 * OSC communication errors
 */
export class OSCError extends AppError {
  constructor(operation, cause, context = {}) {
    const causeMessage = cause
      ? `: ${cause instanceof Error ? cause.message : cause}`
      : '';

    super(
      `OSC operation '${operation}' failed${causeMessage}`,
      { cause, operation, ...context }
    );
  }
}
