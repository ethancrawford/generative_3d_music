import debug from 'debug';
import { config } from '../../config/default.js';
import { MESSAGE_TYPES, validateMessage, serializeMessage, deserializeMessage, createCommand } from './message_protocol.js';
import { NetworkError } from '../domain/errors.js';
import { Disposable } from '../utils/disposable.js';

const log = debug('app:network-client');
log.log = console.log.bind(console);

const CONNECTION_STATES = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting'
};

export class NetworkClient extends Disposable {
  constructor(clientId, clientType, eventBus) {
    super();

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
    this.accessToken = null;
  }

  get isConnected() {
    return this.connectionState === CONNECTION_STATES.CONNECTED;
  }

  connect(serverUrl = 'ws://localhost:8080', accessToken = null) {
    if (this.connectionState !== CONNECTION_STATES.DISCONNECTED &&
        this.connectionState !== CONNECTION_STATES.RECONNECTING) {
      return Promise.reject(
        new NetworkError('connect', new Error('Already connected or connecting'))
      );
    }

    this.connectionState = CONNECTION_STATES.CONNECTING;
    this.accessToken = accessToken;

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
            if (this.eventBus) {
              this.eventBus.emit('network:error', {
                operation: 'process_message',
                error: err.message
              });
            }
          }
        };

        this.ws.onclose = () => {
          log('WebSocket closed');
          this.connectionState = CONNECTION_STATES.DISCONNECTED;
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
            const networkError = new NetworkError('connect', error);

            if (this.eventBus) {
              this.eventBus.emit('network:error', {
                operation: 'connect',
                error: networkError.message
              });
            }

            reject(networkError);
          }
        };
      } catch (err) {
        this.connectionState = CONNECTION_STATES.DISCONNECTED;
        const networkError = new NetworkError('connect', err);

        if (this.eventBus) {
          this.eventBus.emit('network:error', {
            operation: 'connect',
            error: networkError.message
          });
        }

        reject(networkError);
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
        this.eventBus.emit('network:error', {
          operation: 'reconnect',
          error: 'Maximum reconnection attempts reached',
          userMessage: 'Could not connect to server. Please check your connection and try again.'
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

    this.registerTimer(
      setTimeout(async () => {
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
      }, this.currentReconnectDelay)
    );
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
      accessToken: this.accessToken,
      appVersion: '1.0.0'
    });
  }

  send(messageType, payload) {
    const sequenceNumber = ++this.sequenceNumber;
    const message = createCommand(messageType, payload, this.clientId, sequenceNumber);

    const validation = validateMessage(message);
    if (!validation.valid) {
      throw new NetworkError(
        'send',
        new Error(`Invalid message: ${validation.error}`),
        { messageType, payload }
      );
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
      throw new NetworkError('send_message', new Error('Not connected to server'));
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
        if (this.eventBus) {
          this.eventBus.emit('network:error', {
            operation: 'flush_message_queue',
            error: err.message,
            context: { messageType }
          });
        }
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
      if (this.eventBus) {
        this.eventBus.emit('network:error', {
          operation: 'handle_message',
          error: `Invalid message: ${validation.error}`,
          context: { messageType: message?.type }
        });
      }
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
        const error = new NetworkError(
          'command_rejected',
          new Error(message.payload?.message || 'Command rejected by server'),
          {
            sequenceNumber: message.sequenceNumber,
            reason: message.payload?.reason
          }
        );
        pending.reject(error);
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
        if (this.eventBus) {
          this.eventBus.emit('network:error', {
            operation: 'message_handler',
            error: err.message,
            context: { messageType: message.type }
          });
        }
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
        const error = new NetworkError(
          'command_timeout',
          new Error(`Command timeout: ${messageType}`),
          { messageType, timeout }
        );
        reject(error);
      }, timeout);

      this.pendingCommands.set(sequenceNumber, { resolve, reject, timeout: timeoutId });
    });
  }

  startHeartbeat(intervalMs = 30000) {
    const interval = intervalMs || config.network.client.heartbeatInterval;
    const id = setInterval(() => {
      if (this.isConnected) {
        try {
          this.send(MESSAGE_TYPES.HEARTBEAT, {});
        } catch (err) {
          log('Error sending heartbeat:', err);
        }
      }
    }, interval);

    this.heartbeatInterval = this.registerTimer(id, 'interval');
  }

  rejectPendingCommands(reason = 'Client disconnected') {
    for (const [seqNum, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timeout);
      const error = new NetworkError(
        'pending_command_rejected',
        new Error(reason),
        { sequenceNumber: seqNum }
      );
      pending.reject(error);
    }
    this.pendingCommands.clear();
  }

  clearTimers() {
    // Manually clear timers from Disposable's tracking
    // but don't call dispose() which would prevent reconnection

    for (let i = this._disposables.length - 1; i >= 0; i--) {
      const disposable = this._disposables[i];
      try {
        if (typeof disposable.dispose === 'function') {
          disposable.dispose();
        } else if (typeof disposable === 'function') {
          disposable();
        }
      } catch (error) {
        console.error('Error clearing timer:', error);
      }
    }
    this._disposables = [];

    this.heartbeatInterval = null;
    this.reconnectTimeoutId = null;
  }

  cleanupConnection() {
    this.rejectPendingCommands('Connection closed');
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        try {
          this.ws.close();
        } catch (err) {
          log('Error closing WebSocket:', err);
        }
      }
      this.ws = null;
    }
    this.connectionState = CONNECTION_STATES.DISCONNECTED;
  }

  async disconnect() {
    log('Disconnecting client');

    this.clearTimers();
    this.cleanupConnection();
    this.messageQueue = [];
    this.reconnectAttempts = 0;
    this.currentReconnectDelay = this.baseReconnectDelay;
    this.messageHandlers.clear();
    this.pendingCommands.clear();
  }

  dispose() {
    if (this._isDisposed) {
      return;
    }

    log('Disposing network client permanently');

    // Disconnect first
    this.disconnect();

    // Then mark as disposed
    super.dispose();
  }
}
