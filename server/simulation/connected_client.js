import { serializeMessage } from '../../src/network/message_protocol.js';
import { getConfig } from '../../config/default.js';

const CLIENT_STATES = {
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTING: 'disconnecting',
  DISCONNECTED: 'disconnected'
};

class ConnectedClient {
  constructor(clientId, clientType, ws) {
    // Identity
    this.clientId = clientId;
    this.clientType = clientType;
    this.ws = ws;

    // Connection state
    this.state = CLIENT_STATES.CONNECTING;
    this.connectedAt = Date.now();
    this.lastHeartbeat = Date.now();

    this.heartbeatTimeout = getConfig('network.heartbeat.timeout');

    // Messaging state (bidirectional tracking)
    this.lastInboundSequence = 0;   // Last sequence we received from client
    this.processedSequences = new Set();
    this.maxProcessedSequences = 100; // Keep last N for duplicate detection

    // Player state (queue/turn management)
    this.isInQueue = false;
    this.isActivePlayer = false;
  }

  // ========================================================================
  // Connection Management
  // ========================================================================

  /**
   * Check if client is still alive based on heartbeat
   */
  isAlive() {
    return Date.now() - this.lastHeartbeat < this.heartbeatTimeout;
  }

  /**
   * Update last heartbeat timestamp
   */
  markHeartbeat() {
    this.lastHeartbeat = Date.now();
  }

  /**
   * Get time since last heartbeat in milliseconds
   */
  getTimeSinceHeartbeat() {
    return Date.now() - this.lastHeartbeat;
  }

  // ========================================================================
  // Message Sending
  // ========================================================================

  /**
   * Send a message to this client
   * @param {Object} message - Already constructed message object
   * @returns {boolean} Success
   */
  send(message) {
    if (!this.ws || this.ws.readyState !== 1) { // WebSocket.OPEN
      return false;
    }

    try {
      this.ws.send(serializeMessage(message));
      return true;
    } catch (err) {
      console.error(`Error sending to client ${this.clientId}:`, err);
      return false;
    }
  }

  hasProcessedSequence(sequenceNumber) {
    return this.processedSequences.has(sequenceNumber);
  }

  markSequenceProcessed(sequenceNumber) {
    this.processedSequences.add(sequenceNumber);
    this.lastInboundSequence = Math.max(this.lastInboundSequence, sequenceNumber);

    // Cleanup old sequences
    if (this.processedSequences.size > this.maxProcessedSequences) {
      const sorted = Array.from(this.processedSequences).sort((a, b) => a - b);
      const toRemove = sorted.slice(0, sorted.length - this.maxProcessedSequences);
      toRemove.forEach(seq => this.processedSequences.delete(seq));
    }
  }

  // ========================================================================
  // Sequence Tracking
  // ========================================================================

  /**
   * Check if an inbound sequence number is valid (not duplicate/out-of-order)
   * @param {number} sequenceNumber
   * @returns {boolean}
   */
  isValidInboundSequence(sequenceNumber) {
    if (!sequenceNumber || (this.lastInboundSequence == 0)) return true; // Non-sequenced messages always valid
    return sequenceNumber === this.lastInboundSequence + 1;
  }

  // ========================================================================
  // State Checks
  // ========================================================================

  /**
   * Check if client is fully connected and ready
   */
  isConnected() {
    return this.state === CLIENT_STATES.CONNECTED;
  }

  /**
   * Check if client can send commands (connected and WebSocket open)
   */
  canSendCommands() {
    return this.isConnected() && this.ws && this.ws.readyState === 1;
  }

  // ========================================================================
  // Cleanup
  // ========================================================================

  /**
   * Prepare client for disconnection
   */
  prepareDisconnect() {
    this.state = CLIENT_STATES.DISCONNECTING;
    this.processedSequences.clear();
  }

  /**
   * Close the WebSocket connection
   */
  close() {
    this.prepareDisconnect();

    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.close();
      } catch (err) {
        console.error(`Error closing WebSocket for ${this.clientId}:`, err);
      }
    }

    this.state = CLIENT_STATES.DISCONNECTED;
    this.ws = null;
  }

  // ========================================================================
  // Debug/Info
  // ========================================================================

  /**
   * Get human-readable info about this client
   */
  getInfo() {
    return {
      clientId: this.clientId,
      clientType: this.clientType,
      state: this.state,
      connectedFor: Date.now() - this.connectedAt,
      lastHeartbeat: this.getTimeSinceHeartbeat(),
      isAlive: this.isAlive(),
      inboundSeq: this.lastInboundSequence,
      isInQueue: this.isInQueue,
      isActivePlayer: this.isActivePlayer
    };
  }
}

export { ConnectedClient, CLIENT_STATES };
