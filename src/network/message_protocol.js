// ============================================================================
// MESSAGE PROTOCOL - Constants, validation, and serialisation utilities
// ============================================================================

// Message type constants
const MESSAGE_TYPES = {
  // Connection
  CLIENT_CONNECT: 'CLIENT_CONNECT',
  CONNECTION_ACCEPTED: 'CONNECTION_ACCEPTED',
  CONNECTION_REJECTED: 'CONNECTION_REJECTED',
  INITIAL_STATE_SYNC: 'INITIAL_STATE_SYNC',

  // State updates
  STATE_DELTA: 'STATE_DELTA',
  FULL_STATE_REFRESH: 'FULL_STATE_REFRESH',

  // Commands
  PLACE_OBJECT: 'PLACE_OBJECT',
  REMOVE_OBJECT: 'REMOVE_OBJECT',
  MODIFY_RULES: 'MODIFY_RULES',

  // Acknowledgements
  COMMAND_ACK: 'COMMAND_ACK',
  COMMAND_REJECTED: 'COMMAND_REJECTED',

  // OSC events
  OSC_EVENT_RECEIVED: 'OSC_EVENT_RECEIVED',

  // Queue (Phase 4+)
  PLAYER_QUEUE_UPDATED: 'PLAYER_QUEUE_UPDATED',

  // Health
  HEARTBEAT: 'HEARTBEAT',
  HEARTBEAT_ACK: 'HEARTBEAT_ACK'
};

const CLIENT_TYPES = {
  DISPLAY: 'display',
  CONTROL: 'control',
  STANDALONE: 'standalone'
};

const COMMAND_REJECTION_REASONS = {
  INVALID_POSITION: 'INVALID_POSITION',
  OBJECT_NOT_FOUND: 'OBJECT_NOT_FOUND',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  SERVER_ERROR: 'SERVER_ERROR',
  OUT_OF_ORDER: 'OUT_OF_ORDER',
  INVALID_COMMAND: 'INVALID_COMMAND',
  INVALID_CLIENT_ID: 'INVALID_CLIENT_ID',
  SERVER_FULL: 'SERVER_FULL',
  VERSION_MISMATCH: 'VERSION_MISMATCH'
};

const CONNECTION_REJECTION_REASONS = {
  INVALID_CLIENT_ID: 'INVALID_CLIENT_ID',
  SERVER_FULL: 'SERVER_FULL',
  VERSION_MISMATCH: 'VERSION_MISMATCH',
  INVALID_ACCESS_TOKEN: 'INVALID_ACCESS_TOKEN'
};

// ============================================================================
// Message Creation
// ============================================================================

/**
 * Create a message with consistent envelope structure
 * @param {string} type - Message type from MESSAGE_TYPES
 * @param {object} payload - Message-specific data
 * @param {string|null} clientId - Client identifier (null for server broadcast)
 * @param {number|null} sequenceNumber - Command sequence number (null for non-commands)
 * @returns {object} Message object
 */
function createMessage(type, payload, clientId = null, sequenceNumber = null) {
  return {
    type,
    clientId,
    timestamp: Date.now(),
    sequenceNumber,
    payload
  };
}

function createBroadcast(type, payload) {
  return createMessage(type, payload, null, null);
}

function createCommand(type, payload, clientId, sequenceNumber) {
  return createMessage(type, payload, clientId, sequenceNumber);
}

function createResponse(type, payload, sequenceNumber = null) {
  return createMessage(type, payload, null, sequenceNumber);
}

// ============================================================================
// Message Validation
// ============================================================================

/**
 * Validate that a message has the correct structure
 * @param {*} msg - Message to validate
 * @returns {object} { valid: boolean, error: string|null }
 */
function validateMessage(msg) {
  // Must be an object
  if (!msg || typeof msg !== 'object') {
    return { valid: false, error: 'Message must be an object' };
  }

  // Type must exist and be a string
  if (!msg.type || typeof msg.type !== 'string') {
    return { valid: false, error: 'Missing or invalid message type' };
  }

  // Type must be non-empty
  if (msg.type.trim().length === 0) {
    return { valid: false, error: 'Message type cannot be empty' };
  }

  // Timestamp must be present and numeric
  if (!msg.timestamp || typeof msg.timestamp !== 'number' || msg.timestamp <= 0) {
    return { valid: false, error: 'Missing or invalid timestamp' };
  }

  // clientId must be present (can be null, string, but must exist)
  if (!msg.hasOwnProperty('clientId')) {
    return { valid: false, error: 'Missing clientId property' };
  }

  if (msg.clientId !== null && typeof msg.clientId !== 'string') {
    return { valid: false, error: 'clientId must be null or string' };
  }

  // sequenceNumber must be present (can be null, or positive integer)
  if (!msg.hasOwnProperty('sequenceNumber')) {
    return { valid: false, error: 'Missing sequenceNumber property' };
  }

  if (msg.sequenceNumber !== null && (!Number.isInteger(msg.sequenceNumber) || msg.sequenceNumber <= 0)) {
    return { valid: false, error: 'sequenceNumber must be null or positive integer' };
  }

  // payload must be present and be an object
  if (!msg.hasOwnProperty('payload')) {
    return { valid: false, error: 'Missing payload property' };
  }

  if (typeof msg.payload !== 'object' || msg.payload === null) {
    return { valid: false, error: 'payload must be an object' };
  }

  return { valid: true };
}

// ============================================================================
// Serialisation / Deserialisation
// ============================================================================

/**
 * Serialise a message to JSON string
 * @param {object} msg - Message object
 * @returns {string} JSON string
 */
function serializeMessage(msg) {
  try {
    return JSON.stringify(msg);
  } catch (err) {
    throw new Error(`Failed to serialize message: ${err.message}`);
  }
}

/**
 * Deserialise a JSON string to message object
 * @param {string} jsonStr - JSON string
 * @returns {object} Message object
 */
function deserializeMessage(jsonStr) {
  try {
    return JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(`Failed to deserialize message: ${err.message}`);
  }
}

// ============================================================================
// Helper Utilities
// ============================================================================

/**
 * Check if a message type is a command (requires sequence number and ACK)
 * @param {string} messageType - Message type to check
 * @returns {boolean}
 */
function isCommandMessage(messageType) {
  return [
    MESSAGE_TYPES.PLACE_OBJECT,
    MESSAGE_TYPES.REMOVE_OBJECT,
    MESSAGE_TYPES.MODIFY_RULES
  ].includes(messageType);
}

/**
 * Check if a message type is a broadcast (server → all clients)
 * @param {string} messageType - Message type to check
 * @returns {boolean}
 */
function isBroadcastMessage(messageType) {
  return [
    MESSAGE_TYPES.STATE_DELTA,
    MESSAGE_TYPES.FULL_STATE_REFRESH,
    MESSAGE_TYPES.OSC_EVENT_RECEIVED,
    MESSAGE_TYPES.PLAYER_QUEUE_UPDATED
  ].includes(messageType);
}

/**
 * Generate a simple UUID v4
 * @returns {string} UUID string
 */
function generateClientId() {
  return crypto.randomUUID();
}

/**
 * Generate a random access token for authentication
 * @returns {string} Random token
 */
function generateAccessToken() {
  return Math.random().toString(36).substring(2, 15) +
         Math.random().toString(36).substring(2, 15);
}

export {
  MESSAGE_TYPES,
  CLIENT_TYPES,
  COMMAND_REJECTION_REASONS,
  CONNECTION_REJECTION_REASONS,
  createMessage,
  createBroadcast,
  createCommand,
  createResponse,
  validateMessage,
  serializeMessage,
  deserializeMessage,
  isCommandMessage,
  isBroadcastMessage,
  generateClientId,
  generateAccessToken
};
