import { WebSocketServer } from 'ws';
import debug from 'debug';
import { MESSAGE_TYPES, generateAccessToken, validateMessage, serializeMessage, deserializeMessage } from '../../src/network/message_protocol.js';

const log = debug('app:network-server');
log.log = console.log.bind(console);

const CLIENT_STATES = {
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTING: 'disconnecting',
  DISCONNECTED: 'disconnected'
};

const HEARTBEAT_TIMEOUT = 90000; // 90 seconds
const HEARTBEAT_CHECK_INTERVAL = 30000; // 30 seconds

export class NetworkServer {
  constructor(coreWorld, port = 8080) {
    this.coreWorld = coreWorld;
    this.port = port;
    this.wss = null;
    this.clients = new Map(); // clientId -> { ws, clientType, state, lastHeartbeat, lastSequence, pendingAcks }
    this.wsToClientId = new Map(); // ws -> clientId (for quick lookup on disconnect)
    this.heartbeatCheckInterval = null;
    this.isRunning = false;
    // Command registry - maps message type to handler function
    this.commandHandlers = new Map();
    this.registerDefaultCommands();
    this.accessToken = generateAccessToken();
  }

  // Register default commands
  registerDefaultCommands() {
    this.registerCommand(MESSAGE_TYPES.PLACE_OBJECT, (payload) => {
      console.log('[NetworkServer] PLACE_OBJECT command received');
      this.coreWorld.eventBus.emit('objects:placement:cursor', {
        type: payload.primitiveType,
        args: { position: payload.position }
      });
    });

    this.registerCommand(MESSAGE_TYPES.REMOVE_OBJECT, (payload) => {
      console.log('[NetworkServer] REMOVE_OBJECT command received');
      this.coreWorld.eventBus.emit('objects:single:remove', {
        id: payload.entityId
      });
    });

    this.registerCommand(MESSAGE_TYPES.MODIFY_RULES, (payload) => {
      this.coreWorld.eventBus.emit('rules:modify', payload);
    });
  }

  // Public method to register a command handler
  registerCommand(messageType, handler) {
    if (typeof handler !== 'function') {
      throw new Error(`Command handler must be a function for type ${messageType}`);
    }
    this.commandHandlers.set(messageType, handler);
    log(`Registered command handler for ${messageType}`);
  }

  start() {
    return new Promise((resolve, reject) => {
      try {
        this.wss = new WebSocketServer({ port: this.port });
        this.isRunning = true;

        this.wss.on('connection', (ws) => {
          log('New WebSocket connection attempt');
          this.handleNewConnection(ws);
        });

        this.wss.on('error', (err) => {
          log('WebSocket server error:', err);
          if (!this.isRunning) {
            reject(err);
          }
        });

        this.startHeartbeatCheck();
        log(`Network server listening on port ${this.port}`);
        resolve();
      } catch (err) {
        this.isRunning = false;
        reject(err);
      }
    });
  }

  handleNewConnection(ws) {
    ws.on('message', (data) => this.handleMessage(ws, data));
    ws.on('close', () => this.handleClientDisconnect(ws));
    ws.on('error', (err) => log('WebSocket error:', err));
  }

  handleMessage(ws, data) {
    try {
      const message = deserializeMessage(data.toString());
      const validation = validateMessage(message);

      if (!validation.valid) {
        log('Invalid message received:', validation.error);
        return;
      }

      // Route message based on type
      if (message.type === MESSAGE_TYPES.CLIENT_CONNECT) {
        this.handleClientConnect(ws, message);
      } else {
        const clientId = message.clientId;
        const client = this.clients.get(clientId);

        if (!client) {
          log(`Message from unknown client: ${clientId}`);
          return;
        }

        if (client.state !== CLIENT_STATES.CONNECTED) {
          log(`Message from non-connected client: ${clientId} (state: ${client.state})`);
          return;
        }

        if (message.type === MESSAGE_TYPES.HEARTBEAT) {
          this.handleHeartbeat(clientId);
        } else if (this.isCommand(message.type)) {
          this.handleCommand(clientId, message);
        } else {
          log(`Unhandled message type: ${message.type}`);
        }
      }
    } catch (err) {
      log('Error handling message:', err);
    }
  }

  handleClientConnect(ws, message) {
    const clientId = message.clientId;
    const clientType = message.payload?.clientType;
    const accessToken = message.payload?.accessToken;

    // Validate clientId format
    if (!this.isValidClientId(clientId)) {
      log(`Invalid clientId format: ${clientId}`);
      this.sendRawToWebSocket(ws, MESSAGE_TYPES.CONNECTION_REJECTED, {
        reason: 'INVALID_CLIENT_ID',
        message: 'Invalid client ID format'
      });
      ws.close();
      return;
    }

    // Validate access token
    if (accessToken !== this.accessToken) {
      log(`Invalid access token from ${clientId}`);
      this.sendRawToWebSocket(ws, MESSAGE_TYPES.CONNECTION_REJECTED, {
        reason: 'INVALID_ACCESS_TOKEN',
        message: 'Invalid or missing access token'
      });
      ws.close();
      return;
    }

    // Check for duplicate connection
    if (this.clients.has(clientId)) {
      log(`Client already connected: ${clientId}, closing old connection`);
      const existingClient = this.clients.get(clientId);
      this.closeClientConnection(clientId, existingClient);
    }

    this.clients.set(clientId, {
      ws,
      clientType,
      state: CLIENT_STATES.CONNECTED,
      lastHeartbeat: Date.now(),
      lastSequence: 0,
      pendingAcks: new Map() // sequenceNumber -> { timestamp, payload }
    });

    this.wsToClientId.set(ws, clientId);

    log(`Client connected: ${clientId} (${clientType})`);

    // Send connection acceptance
    this.sendToClient(clientId, MESSAGE_TYPES.CONNECTION_ACCEPTED, {
      serverId: 'server-1',
      syncToken: 'token-' + Date.now()
    });

    // Send initial state
    try {
      const initialState = this.coreWorld.getSerializableState();
      this.sendToClient(clientId, MESSAGE_TYPES.INITIAL_STATE_SYNC, { fullState: initialState });
    } catch (err) {
      log(`Error sending initial state to ${clientId}:`, err);
      this.closeClientConnection(clientId);
    }
  }

  handleHeartbeat(clientId) {
    const client = this.clients.get(clientId);
    if (client) {
      client.lastHeartbeat = Date.now();
      this.sendToClient(clientId, MESSAGE_TYPES.HEARTBEAT_ACK, {});
    }
  }

  handleCommand(clientId, message) {
    const { type, sequenceNumber, payload } = message;
    const client = this.clients.get(clientId);

    if (!client) {
      return;
    }

    // Detect duplicate or out-of-order commands
    if (sequenceNumber && sequenceNumber <= client.lastSequence) {
      log(`Duplicate or out-of-order command from ${clientId}: seq ${sequenceNumber}, last ${client.lastSequence}`);
      this.sendToClient(clientId, MESSAGE_TYPES.COMMAND_ACK, {}, sequenceNumber);
      return;
    }

    if (sequenceNumber) {
      client.lastSequence = sequenceNumber;
    }

    try {
      const handler = this.commandHandlers.get(type);

      if (!handler) {
        this.sendToClient(clientId, MESSAGE_TYPES.COMMAND_REJECTED, {
          reason: 'INVALID_COMMAND',
          message: `Unknown command type: ${type}`
        }, sequenceNumber);
        return;
      }

      // Execute the handler
      handler.call(this, payload, clientId, message);
      this.sendToClient(clientId, MESSAGE_TYPES.COMMAND_ACK, {}, sequenceNumber);
    } catch (err) {
      log(`Error handling command from ${clientId}:`, err);
      this.sendToClient(clientId, MESSAGE_TYPES.COMMAND_REJECTED, {
        reason: 'SERVER_ERROR',
        message: err.message
      }, sequenceNumber);
    }
  }

  handleClientDisconnect(ws) {
    const clientId = this.wsToClientId.get(ws);
    if (!clientId) {
      return;
    }

    this.closeClientConnection(clientId);
  }

  closeClientConnection(clientId, clientData = null) {
    const client = clientData || this.clients.get(clientId);
    if (!client) {
      return;
    }

    client.state = CLIENT_STATES.DISCONNECTING;

    // Clean up pending acks
    client.pendingAcks.clear();

    // Remove from maps
    if (client.ws) {
      this.wsToClientId.delete(client.ws);
      if (client.ws.readyState === 1) { // WebSocket.OPEN
        try {
          client.ws.close();
        } catch (err) {
          log(`Error closing WebSocket for ${clientId}:`, err);
        }
      }
    }

    this.clients.delete(clientId);
    log(`Client disconnected: ${clientId}`);
  }

  startHeartbeatCheck() {
    this.heartbeatCheckInterval = setInterval(() => {
      this.checkClientHeartbeats();
    }, HEARTBEAT_CHECK_INTERVAL);
  }

  stopHeartbeatCheck() {
    if (this.heartbeatCheckInterval) {
      clearInterval(this.heartbeatCheckInterval);
      this.heartbeatCheckInterval = null;
    }
  }

  checkClientHeartbeats() {
    const now = Date.now();
    const deadClients = [];

    for (const [clientId, client] of this.clients) {
      if (client.state === CLIENT_STATES.CONNECTED) {
        const timeSinceHeartbeat = now - client.lastHeartbeat;
        if (timeSinceHeartbeat > HEARTBEAT_TIMEOUT) {
          log(`Client heartbeat timeout: ${clientId} (${timeSinceHeartbeat}ms without heartbeat)`);
          deadClients.push(clientId);
        }
      }
    }

    // Close dead clients
    for (const clientId of deadClients) {
      this.closeClientConnection(clientId);
    }
  }

  broadcastStateDelta(delta) {
    const message = {
      type: MESSAGE_TYPES.STATE_DELTA,
      timestamp: Date.now(),
      payload: delta
    };

    const serialised = serializeMessage(message);
    const deadClients = [];

    for (const [clientId, client] of this.clients) {
      if (client.state === CLIENT_STATES.CONNECTED && client.ws) {
        try {
          if (client.ws.readyState !== 1) { // WebSocket.OPEN
            deadClients.push(clientId);
            continue;
          }
          // The above message sent here fails because it does not have clientId or sequenceNumber.
          client.ws.send(serialised);
        } catch (err) {
          log(`Error sending to client ${clientId}:`, err);
          deadClients.push(clientId);
        }
      }
    }

    // Clean up dead clients discovered during broadcast
    for (const clientId of deadClients) {
      this.closeClientConnection(clientId);
    }
  }

  sendToClient(clientId, messageType, payload, sequenceNumber = null) {
    const client = this.clients.get(clientId);
    if (!client) {
      log(`Client not found: ${clientId}`);
      return false;
    }

    const message = {
      type: messageType,
      clientId,
      timestamp: Date.now(),
      ...(sequenceNumber && { sequenceNumber }),
      payload
    };

    return this.sendMessageToClient(client, message);
  }

  sendRawToWebSocket(ws, messageType, payload) {
    const message = {
      type: messageType,
      timestamp: Date.now(),
      payload
    };

    try {
      if (ws.readyState === 1) { // WebSocket.OPEN
        ws.send(serializeMessage(message));
        return true;
      }
    } catch (err) {
      log('Error sending to WebSocket:', err);
    }
    return false;
  }

  sendMessageToClient(client, message) {
    try {
      if (client.ws && client.ws.readyState === 1) { // WebSocket.OPEN
        client.ws.send(serializeMessage(message));
        return true;
      }
    } catch (err) {
      log('Error sending message:', err);
      return false;
    }
    return false;
  }

  isCommand(messageType) {
    return this.commandHandlers.has(messageType);
  }


  isValidClientId(clientId) {
    // Basic validation: non-empty string, alphanumeric with hyphens/underscores
    return typeof clientId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(clientId);
  }

  async stop() {
    if (!this.isRunning) {
      return;
    }

    log('Shutting down network server');
    this.isRunning = false;

    this.stopHeartbeatCheck();

    // Gracefully disconnect all clients
    const clientIds = Array.from(this.clients.keys());
    for (const clientId of clientIds) {
      this.closeClientConnection(clientId);
    }

    if (this.wss) {
      await new Promise((resolve) => {
        this.wss.close(resolve);
      });
      this.wss = null;
    }

    this.wsToClientId.clear();
    log('Network server stopped');
  }
}
