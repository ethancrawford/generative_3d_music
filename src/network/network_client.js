import debug from 'debug';
import { config } from '../../config/default.js';
import { MESSAGE_TYPES, validateMessage, serializeMessage, deserializeMessage, createCommand } from './message_protocol.js';

const log = debug('app:network-client');
log.log = console.log.bind(console);

const CONNECTION_STATES = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting'
};

export class NetworkClient {
  constructor(clientId, clientType, eventBus) {
    this.clientId = clientId;
    this.clientType = clientType;
    this.eventBus = eventBus;
    this.ws = null;
    this.connectionState = CONNECTION_STATES.DISCONNECTED;
    this.sequenceNumber = 0;
    this.messageHandlers = new Map();
    this.pendingCommands = new Map();
    this.messageQueue = [];
    this.heartbeatInterval = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = config.network.client.maxReconnectAttempts;
    this.baseReconnectDelay = config.network.client.reconnectDelay;
    this.maxReconnectDelay = config.network.client.maxReconnectDelay;
    this.currentReconnectDelay = this.baseReconnectDelay;
    this.reconnectTimeoutId = null;
  }

  get isConnected() {
    return this.connectionState === CONNECTION_STATES.CONNECTED;
  }

  connect(serverUrl = 'ws://localhost:8080') {
    if (this.connectionState !== CONNECTION_STATES.DISCONNECTED &&
        this.connectionState !== CONNECTION_STATES.RECONNECTING) {
      return Promise.reject(new Error('Already connected or connecting'));
    }

    this.connectionState = CONNECTION_STATES.CONNECTING;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(serverUrl);

        this.ws.onopen = () => {
          log('WebSocket connected');
          this.connectionState = CONNECTION_STATES.CONNECTED;
          this.reconnectAttempts = 0;
          this.currentReconnectDelay = this.baseReconnectDelay;
          this.sendConnect();
          this.startHeartbeat();
          this.flushMessageQueue();

          // NEW: Emit connection state change
          if (this.eventBus) {
            this.eventBus.emit('network:connection:state', {
              state: CONNECTION_STATES.CONNECTED
            });
          }

          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message = deserializeMessage(event.data);
            this.handleMessage(message);
          } catch (err) {
            log('Error processing message:', err);
          }
        };

        this.ws.onclose = () => {
          log('WebSocket closed');
          this.connectionState = CONNECTION_STATES.DISCONNECTED;
          this.stopHeartbeat();
          this.cleanupConnection();

          // NEW: Emit disconnection
          if (this.eventBus) {
            this.eventBus.emit('network:connection:state', {
              state: CONNECTION_STATES.DISCONNECTED
            });
          }

          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          log('WebSocket error:', error);
          if (this.connectionState === CONNECTION_STATES.CONNECTING) {
            this.cleanupConnection();
            reject(error);
          }
        };
      } catch (err) {
        this.connectionState = CONNECTION_STATES.DISCONNECTED;
        reject(err);
      }
    });
  }

  attemptReconnect() {
    if (this.connectionState === CONNECTION_STATES.CONNECTED) {
      return;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      log('Max reconnection attempts reached');
      this.connectionState = CONNECTION_STATES.DISCONNECTED;

      // NEW: Emit connection failed
      if (this.eventBus) {
        this.eventBus.emit('network:connection:failed', {
          attempts: this.reconnectAttempts
        });
      }
      return;
    }

    this.reconnectAttempts++;
    this.connectionState = CONNECTION_STATES.RECONNECTING;

    // NEW: Emit reconnecting state
    if (this.eventBus) {
      this.eventBus.emit('network:connection:state', {
        state: CONNECTION_STATES.RECONNECTING,
        attempt: this.reconnectAttempts,
        maxAttempts: this.maxReconnectAttempts
      });
    }

    log(`Reconnecting in ${this.currentReconnectDelay}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

    this.reconnectTimeoutId = setTimeout(async () => {
      try {
        await this.connect();
      } catch (err) {
        log('Reconnection failed:', err);
        this.currentReconnectDelay = Math.min(
          this.currentReconnectDelay * 2,
          this.maxReconnectDelay
        );
        this.attemptReconnect();
      }
    }, this.currentReconnectDelay);
  }

  // Mock connection for testing/standalone mode
  connectMock(mockHandler) {
    if (this.connectionState !== CONNECTION_STATES.DISCONNECTED) {
      return Promise.reject(new Error('Already connected or connecting'));
    }

    this.mockHandler = mockHandler;
    this.connectionState = CONNECTION_STATES.CONNECTED;
    this.reconnectAttempts = 0;
    this.currentReconnectDelay = this.baseReconnectDelay;
    this.sendConnect();
    this.startHeartbeat();
    this.flushMessageQueue();
    return Promise.resolve();
  }

  sendConnect() {
    this.send(MESSAGE_TYPES.CLIENT_CONNECT, {
      clientType: this.clientType,
      accessToken: null,
      appVersion: '1.0.0'
    });
  }

  send(messageType, payload) {
    const sequenceNumber = ++this.sequenceNumber;
    const message = createCommand(messageType, payload, this.clientId, sequenceNumber);

    const validation = validateMessage(message);
    if (!validation.valid) {
      throw new Error(`Invalid message: ${validation.error}`);
    }

    // Queue message if not yet connected
    if (!this.isConnected && this.connectionState !== CONNECTION_STATES.CONNECTING) {
      log(`Queueing message (${messageType}) - not yet connected`);
      this.messageQueue.push({ messageType, payload, sequenceNumber });
      return sequenceNumber;
    }

    this.sendMessage(message);
    return sequenceNumber;
  }

  sendMessage(message) {
    if (this.mockHandler) {
      // Mock mode: handle locally
      this.mockHandler(message);
    } else if (this.isConnected && this.ws) {
      // Real mode: send over WebSocket
      this.ws.send(serializeMessage(message));
    } else if (!this.isConnected && this.connectionState !== CONNECTION_STATES.CONNECTING) {
      throw new Error('Not connected to server');
    }
  }

  flushMessageQueue() {
    if (this.messageQueue.length === 0) {
      return;
    }

    log(`Flushing ${this.messageQueue.length} queued messages`);
    const queue = this.messageQueue;
    this.messageQueue = [];

    for (const { messageType, payload } of queue) {
      try {
        this.send(messageType, payload);
      } catch (err) {
        log(`Error flushing queued message (${messageType}):`, err);
      }
    }
  }

  // Register a handler for a specific message type
  on(messageType, handler) {
    if (!this.messageHandlers.has(messageType)) {
      this.messageHandlers.set(messageType, []);
    }
    this.messageHandlers.get(messageType).push(handler);
  }

  handleMessage(message) {
    const validation = validateMessage(message);
    if (!validation.valid) {
      log('Received invalid message:', message, validation.error);
      return;
    }

    // Handle acknowledgements for pending commands
    if (message.type === MESSAGE_TYPES.COMMAND_ACK && message.sequenceNumber) {
      const pending = this.pendingCommands.get(message.sequenceNumber);
      if (pending) {
        clearTimeout(pending.timeout);
        pending.resolve(message);
        this.pendingCommands.delete(message.sequenceNumber);
        return;
      }
    }

    if (message.type === MESSAGE_TYPES.COMMAND_REJECTED && message.sequenceNumber) {
      const pending = this.pendingCommands.get(message.sequenceNumber);
      if (pending) {
        clearTimeout(pending.timeout);
        pending.reject(new Error(message.message));
        this.pendingCommands.delete(message.sequenceNumber);
        return;
      }
    }

    // Call registered handlers
    const handlers = this.messageHandlers.get(message.type) || [];
    for (const handler of handlers) {
      try {
        handler(message);
      } catch (err) {
        log(`Error in message handler for ${message.type}:`, err);
      }
    }
  }

  // Send a command and wait for acknowledgement
  async sendCommand(messageType, payload, timeoutMs = 5000) {
    const timeout = timeoutMs || config.network.client.commandTimeout;
    const sequenceNumber = this.send(messageType, payload);

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingCommands.delete(sequenceNumber);
        reject(new Error(`Command timeout: ${messageType}`));
      }, timeout);

      this.pendingCommands.set(sequenceNumber, { resolve, reject, timeout: timeoutId });
    });
  }

  startHeartbeat(intervalMs = 30000) {
    const interval = intervalMs || config.network.client.heartbeatInterval;
    this.stopHeartbeat();
    this.heartbeatInterval = setInterval(() => {
      if (this.isConnected) {
        try {
          this.send(MESSAGE_TYPES.HEARTBEAT, {});
        } catch (err) {
          log('Error sending heartbeat:', err);
        }
      }
    }, interval);
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  rejectPendingCommands(reason = 'Client disconnected') {
    for (const [seqNum, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(reason));
    }
    this.pendingCommands.clear();
  }

  cleanupConnection() {
    this.stopHeartbeat();
    this.rejectPendingCommands('Connection closed');
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.close();
      }
      this.ws = null;
    }
    this.connectionState = CONNECTION_STATES.DISCONNECTED;
  }

  async disconnect() {
    log('Disconnecting client');

    // Clear any pending reconnection attempt
    if (this.reconnectTimeoutId) {
      clearTimeout(this.reconnectTimeoutId);
      this.reconnectTimeoutId = null;
    }

    this.cleanupConnection();
    this.messageQueue = [];
    this.reconnectAttempts = 0;
    this.currentReconnectDelay = this.baseReconnectDelay;
  }
}
