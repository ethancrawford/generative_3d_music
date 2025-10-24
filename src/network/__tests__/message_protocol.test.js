import { describe, it, expect } from 'vitest';
import {
  MESSAGE_TYPES,
  CLIENT_TYPES,
  COMMAND_REJECTION_REASONS,
  createMessage,
  validateMessage,
  serializeMessage,
  deserializeMessage,
  isCommandMessage,
  isBroadcastMessage,
  generateClientId,
  generateAccessToken
} from '../message_protocol.js';

describe('Message Protocol', () => {
  describe('Message Constants', () => {
    it('is expected to have all required message types', () => {
      expect(MESSAGE_TYPES.CLIENT_CONNECT).toBeDefined();
      expect(MESSAGE_TYPES.STATE_DELTA).toBeDefined();
      expect(MESSAGE_TYPES.PLACE_OBJECT).toBeDefined();
      expect(MESSAGE_TYPES.COMMAND_ACK).toBeDefined();
      expect(MESSAGE_TYPES.HEARTBEAT).toBeDefined();
    });

    it('is expected to have all required client types', () => {
      expect(CLIENT_TYPES.DISPLAY).toBe('display');
      expect(CLIENT_TYPES.CONTROL).toBe('control');
      expect(CLIENT_TYPES.STANDALONE).toBe('standalone');
    });

    it('is expected to have rejection reasons', () => {
      expect(COMMAND_REJECTION_REASONS.INVALID_COMMAND).toBeDefined();
      expect(COMMAND_REJECTION_REASONS.SERVER_ERROR).toBeDefined();
    });
  });

  describe('createMessage()', () => {
    it('is expected to create a message with all required fields', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      expect(msg.type).toBe(MESSAGE_TYPES.HEARTBEAT);
      expect(msg.clientId).toBeNull();
      expect(msg.timestamp).toBeDefined();
      expect(msg.sequenceNumber).toBeNull();
      expect(msg.payload).toEqual({});
    });

    it('is expected to include clientId and sequenceNumber when provided', () => {
      const msg = createMessage(MESSAGE_TYPES.PLACE_OBJECT, { x: 1 }, 'client-1', 42);
      expect(msg.clientId).toBe('client-1');
      expect(msg.sequenceNumber).toBe(42);
    });

    it('is expected to have a recent timestamp', () => {
      const before = Date.now();
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      const after = Date.now();
      expect(msg.timestamp).toBeGreaterThanOrEqual(before);
      expect(msg.timestamp).toBeLessThanOrEqual(after);
    });
  });

  describe('validateMessage()', () => {
    it('is expected to accept a valid message', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to reject non-object', () => {
      const result = validateMessage('not an object');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('object');
    });

    it('is expected to reject message without type', () => {
      const result = validateMessage({ timestamp: Date.now(), clientId: null, sequenceNumber: null, payload: {} });
      expect(result.valid).toBe(false);
      expect(result.error).toContain('type');
    });

    it('is expected to not reject message with invalid type', () => {
      const msg = createMessage('INVALID_TYPE', {});
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to reject message without timestamp', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      delete msg.timestamp;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('timestamp');
    });

    it('is expected to reject message with zero or negative timestamp', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      msg.timestamp = 0;
      let result = validateMessage(msg);
      expect(result.valid).toBe(false);

      msg.timestamp = -1;
      result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });

    it('is expected to reject message without clientId property', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      delete msg.clientId;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('clientId');
    });

    it('is expected to accept message with null clientId', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {}, null);
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to accept message with string clientId', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {}, 'client-1');
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to reject message with non-string clientId (not null)', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      msg.clientId = 123;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });

    it('is expected to reject message without sequenceNumber property', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      delete msg.sequenceNumber;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('sequenceNumber');
    });

    it('is expected to accept message with null sequenceNumber', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {}, null, null);
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to accept message with positive integer sequenceNumber', () => {
      const msg = createMessage(MESSAGE_TYPES.PLACE_OBJECT, {}, 'client-1', 42);
      const result = validateMessage(msg);
      expect(result.valid).toBe(true);
    });

    it('is expected to reject message with zero sequenceNumber', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      msg.sequenceNumber = 0;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });

    it('is expected to reject message with negative sequenceNumber', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      msg.sequenceNumber = -1;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });

    it('is expected to reject message without payload property', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {});
      delete msg.payload;
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('payload');
    });

    it('is expected to reject message with null payload', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, null);
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });

    it('is expected to reject message with non-object payload', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, 'not an object');
      const result = validateMessage(msg);
      expect(result.valid).toBe(false);
    });
  });

  describe('serializeMessage() and deserializeMessage()', () => {
    it('is expected to serialise a message to JSON', () => {
      const msg = createMessage(MESSAGE_TYPES.HEARTBEAT, {}, 'client-1');
      const json = serializeMessage(msg);
      expect(typeof json).toBe('string');
      expect(json).toContain('HEARTBEAT');
      expect(json).toContain('client-1');
    });

    it('is expected to deserialise JSON back to message object', () => {
      const original = createMessage(MESSAGE_TYPES.PLACE_OBJECT, { x: 5 }, 'client-1', 42);
      const json = serializeMessage(original);
      const deserialised = deserializeMessage(json);
      expect(deserialised.type).toBe(original.type);
      expect(deserialised.clientId).toBe(original.clientId);
      expect(deserialised.sequenceNumber).toBe(original.sequenceNumber);
      expect(deserialised.payload).toEqual(original.payload);
    });

    it('is expected to handle complex payloads', () => {
      const payload = {
        position: { x: 1, y: 2, z: 3 },
        nested: {
          deep: [1, 2, 3]
        }
      };
      const msg = createMessage(MESSAGE_TYPES.PLACE_OBJECT, payload);
      const deserialised = deserializeMessage(serializeMessage(msg));
      expect(deserialised.payload).toEqual(payload);
    });

    it('is expected to throw on invalid JSON', () => {
      expect(() => deserializeMessage('not valid json')).toThrow();
    });
  });

  describe('isCommandMessage()', () => {
    it('is expected to identify command messages', () => {
      expect(isCommandMessage(MESSAGE_TYPES.PLACE_OBJECT)).toBe(true);
      expect(isCommandMessage(MESSAGE_TYPES.REMOVE_OBJECT)).toBe(true);
      expect(isCommandMessage(MESSAGE_TYPES.MODIFY_RULES)).toBe(true);
    });

    it('is expected to not identify non-command messages as commands', () => {
      expect(isCommandMessage(MESSAGE_TYPES.HEARTBEAT)).toBe(false);
      expect(isCommandMessage(MESSAGE_TYPES.STATE_DELTA)).toBe(false);
      expect(isCommandMessage(MESSAGE_TYPES.CLIENT_CONNECT)).toBe(false);
    });
  });

  describe('isBroadcastMessage()', () => {
    it('is expected to identify broadcast messages', () => {
      expect(isBroadcastMessage(MESSAGE_TYPES.STATE_DELTA)).toBe(true);
      expect(isBroadcastMessage(MESSAGE_TYPES.FULL_STATE_REFRESH)).toBe(true);
      expect(isBroadcastMessage(MESSAGE_TYPES.OSC_EVENT_RECEIVED)).toBe(true);
    });

    it('is expected to not identify non-broadcast messages as broadcasts', () => {
      expect(isBroadcastMessage(MESSAGE_TYPES.PLACE_OBJECT)).toBe(false);
      expect(isBroadcastMessage(MESSAGE_TYPES.HEARTBEAT)).toBe(false);
      expect(isBroadcastMessage(MESSAGE_TYPES.CLIENT_CONNECT)).toBe(false);
    });
  });

  describe('generateClientId()', () => {
    it('is expected to generate a UUID-like string', () => {
      const id = generateClientId();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
      expect(id).toContain('-');
    });

    it('is expected to generate unique IDs', () => {
      const id1 = generateClientId();
      const id2 = generateClientId();
      expect(id1).not.toBe(id2);
    });
  });

  describe('generateAccessToken()', () => {
    it('is expected to generate a random token string', () => {
      const token = generateAccessToken();
      expect(typeof token).toBe('string');
      expect(token.length).toBeGreaterThan(20);
    });

    it('is expected to generate unique tokens', () => {
      const token1 = generateAccessToken();
      const token2 = generateAccessToken();
      expect(token1).not.toBe(token2);
    });
  });
});
