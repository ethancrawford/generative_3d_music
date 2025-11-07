// src/domain/__tests__/errors.test.js

import { describe, it, expect } from 'vitest';
import {
  AppError,
  SimulationError,
  NetworkError,
  ValidationError,
  ResourceError,
  ConfigurationError,
  EntityError,
  SystemError,
  OSCError
} from '../errors.js';

describe('Error Classes', () => {
  describe('AppError', () => {
    it('is expected to create error with message and context', () => {
      const error = new AppError('Test error', { foo: 'bar' });

      expect(error.name).toBe('AppError');
      expect(error.message).toBe('Test error');
      expect(error.context.foo).toBe('bar');
      expect(error.timestamp).toBeDefined();
      expect(error.stack).toBeDefined();
    });

    it('is expected to serialize to JSON', () => {
      const error = new AppError('Test error', { foo: 'bar' });
      const json = error.toJSON();

      expect(json.name).toBe('AppError');
      expect(json.message).toBe('Test error');
      expect(json.context.foo).toBe('bar');
      expect(json.timestamp).toBeDefined();
      expect(json.stack).toBeDefined();
    });

    it('is expected to work with empty context', () => {
      const error = new AppError('Test error');
      expect(error.context).toEqual({});
    });
  });

  describe('SimulationError', () => {
    it('is expected to create error with operation and cause', () => {
      const cause = new Error('Something broke');
      const error = new SimulationError('create_object', cause, { type: 'cube' });

      expect(error.name).toBe('SimulationError');
      expect(error.context.operation).toBe('create_object');
      expect(error.context.type).toBe('cube');
      expect(error.message).toContain('create_object');
      expect(error.message).toContain('Something broke');
    });

    it('is expected to handle string cause', () => {
      const error = new SimulationError('test_op', 'Simple error message');
      expect(error.message).toContain('Simple error message');
    });

    it('is expected to serialize to JSON', () => {
      const cause = new Error('Test');
      const error = new SimulationError('test', cause, { foo: 'bar' });
      const json = error.toJSON();

      expect(json.name).toBe('SimulationError');
      expect(json.context.foo).toBe('bar');
      expect(json.context.operation).toBe('test');
      expect(json.timestamp).toBeDefined();
    });
  });

  describe('NetworkError', () => {
    it('is expected to create error with operation and cause', () => {
      const cause = new Error('Connection failed');
      const error = new NetworkError('connect', cause);

      expect(error.name).toBe('NetworkError');
      expect(error.context.operation).toBe('connect');
      expect(error.message).toContain('connect');
      expect(error.message).toContain('Connection failed');
    });

    it('is expected to include context', () => {
      const error = new NetworkError('send', new Error('Test'), { clientId: '123' });
      expect(error.context.clientId).toBe('123');
    });
  });

  describe('ValidationError', () => {
    it('is expected to create error with field and reason', () => {
      const error = new ValidationError('username', 'abc', 'Must be at least 5 characters');

      expect(error.name).toBe('ValidationError');
      expect(error.context.fieldName).toBe('username');
      expect(error.context.value).toBe('abc');
      expect(error.context.reason).toBe('Must be at least 5 characters');
      expect(error.message).toContain('username');
      expect(error.message).toContain('Must be at least 5 characters');
    });

    it('is expected to handle null value', () => {
      const error = new ValidationError('field', null, 'Required');
      expect(error.context.value).toBeNull();
    });
  });

  describe('ResourceError', () => {
    it('is expected to create error with resource details', () => {
      const error = new ResourceError('mesh', 'cube-123', 'dispose');

      expect(error.name).toBe('ResourceError');
      expect(error.context.resourceType).toBe('mesh');
      expect(error.context.resourceId).toBe('cube-123');
      expect(error.context.operation).toBe('dispose');
      expect(error.message).toContain('mesh');
      expect(error.message).toContain('cube-123');
      expect(error.message).toContain('dispose');
    });
  });

  describe('ConfigurationError', () => {
    it('is expected to create error with config path and reason', () => {
      const error = new ConfigurationError('network.port', 'Must be between 1024-65535');

      expect(error.name).toBe('ConfigurationError');
      expect(error.context.configPath).toBe('network.port');
      expect(error.context.reason).toBe('Must be between 1024-65535');
      expect(error.message).toContain('network.port');
    });
  });

  describe('EntityError', () => {
    it('is expected to create error with entity details', () => {
      const error = new EntityError(42, 'remove', 'Entity not found');

      expect(error.name).toBe('EntityError');
      expect(error.context.entityId).toBe(42);
      expect(error.context.operation).toBe('remove');
      expect(error.context.reason).toBe('Entity not found');
      expect(error.message).toContain('42');
      expect(error.message).toContain('remove');
    });
  });

  describe('SystemError', () => {
    it('is expected to create error with system details', () => {
      const cause = new Error('Update failed');
      const error = new SystemError('RenderSystem', 'update', cause);

      expect(error.name).toBe('SystemError');
      expect(error.context.systemName).toBe('RenderSystem');
      expect(error.context.operation).toBe('update');
      expect(error.message).toContain('RenderSystem');
      expect(error.message).toContain('update');
      expect(error.message).toContain('Update failed');
    });
  });

  describe('OSCError', () => {
    it('is expected to create error with OSC operation', () => {
      const cause = new Error('Connection lost');
      const error = new OSCError('send_message', cause);

      expect(error.name).toBe('OSCError');
      expect(error.context.operation).toBe('send_message');
      expect(error.message).toContain('send_message');
      expect(error.message).toContain('Connection lost');
    });
  });
});

describe('Error Cause Chain', () => {
  it('is expected to preserve native cause property', () => {
    const rootCause = new Error('Root cause');
    const error = new SimulationError('test_op', rootCause);

    expect(error.cause).toBe(rootCause);
    expect(error.cause.message).toBe('Root cause');
  });

  it('is expected to support nested cause chains', () => {
    const rootCause = new Error('Root');
    const midError = new NetworkError('connect', rootCause);
    const topError = new SimulationError('init', midError);

    expect(topError.cause).toBe(midError);
    expect(topError.cause.cause).toBe(rootCause);
  });

  it('is expected to serialize cause chain to JSON', () => {
    const rootCause = new Error('Root cause');
    const error = new SimulationError('test', rootCause, { extra: 'data' });
    const json = error.toJSON();

    expect(json.cause).toBeDefined();
    expect(json.cause.name).toBe('Error');
    expect(json.cause.message).toBe('Root cause');
    expect(json.context.extra).toBe('data');
    expect(json.context.operation).toBe('test');
  });

  it('is expected to handle non-Error causes', () => {
    const error = new NetworkError('send', 'Simple string error');
    expect(error.cause).toBe('Simple string error');

    const json = error.toJSON();
    expect(json.cause).toBe('Simple string error');
  });
});
