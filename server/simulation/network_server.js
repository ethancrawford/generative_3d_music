import { WebSocketServer } from 'ws';
import debug from 'debug';
import { config } from '../../config/default.js';
import {
  MESSAGE_TYPES,
  generateAccessToken,
  createBroadcast,
  validateMessage,
  serializeMessage,
  deserializeMessage,
  createResponse,
  COMMAND_REJECTION_REASONS,
  CONNECTION_REJECTION_REASONS
} from '../../src/network/message_protocol.js';
import { ConnectedClient, CLIENT_STATES } from './connected_client.js';

const log = debug('app:network-server');
log.log = console.log.bind(console);
const warn = debug('app:network-server');
warn.log = console.warn.bind(console);

export class NetworkServer {
  constructor(coreWorld, port = 8080) {
    this.coreWorld = coreWorld;
    this.port = port || config.network.server.port;
    this.wss = null;
    this.clients = new Map(); // clientId -> { ws, clientType, state, lastHeartbeat, lastSequence, pendingAcks }
    this.wsToClientId = new Map(); // ws -> clientId (for quick lookup on disconnect)
    this.heartbeatCheckInterval = null;
    this.isRunning = false;
    this.commandHandlers = new Map();
    this.registerDefaultCommands();
    // Use configured access token or generate one
    this.accessToken = config.development.useMockAuth
      ? config.development.mockAccessToken
      : (config.network.server.accessToken || generateAccessToken());
  }

  registerDefaultCommands() {
    this.registerCommand(MESSAGE_TYPES.PLACE_OBJECT, (payload) => {
      console.log('[NetworkServer] PLACE_OBJECT command received');
      this.coreWorld.eventBus.emit('objects:placement:preview', {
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

  async stop() {
    if (!this.isRunning) {
      return;
    }

    log('Shutting down network server');
    this.isRunning = false;

    this.stopHeartbeatCheck();

    // Gracefully disconnect all clients
    for (const client of this.clients.values()) {
      this.closeClientConnection(client);
    }

    if (this.wss) {
      await new Promise((resolve) => {
        this.wss.close(resolve);
      });
      this.wss = null;
    }
    this.clients.clear();
    this.wsToClientId.clear();
    log('Network server stopped');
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

        this.sendToWebSocket(
          ws, MESSAGE_TYPES.COMMAND_REJECTED, { reason: COMMAND_REJECTION_REASONS.INVALID_COMMAND }
        );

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

        this.routeMessage(client, message);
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
      this.sendToWebSocket(
        ws, MESSAGE_TYPES.CONNECTION_REJECTED, { reason: CONNECTION_REJECTION_REASONS.INVALID_CLIENT_ID }
      );
      ws.close();
      return;
    }

    // Validate access token
    if (accessToken !== this.accessToken) {
      log(`Invalid access token from ${clientId}`);
      this.sendToWebSocket(
        ws, MESSAGE_TYPES.CONNECTION_REJECTED, { reason: CONNECTION_REJECTION_REASONS.INVALID_ACCESS_TOKEN }
      );
      ws.close();
      return;
    }

    // Check for duplicate connection
    if (this.clients.has(clientId)) {
      log(`Client already connected: ${clientId}, closing old connection`);
      const existingClient = this.clients.get(clientId);
      this.closeClientConnection(existingClient);
    }

    const client = new ConnectedClient(clientId, clientType, ws);
    client.state = CLIENT_STATES.CONNECTED;

    this.clients.set(clientId, client);
    this.wsToClientId.set(ws, clientId);
    log(`Client connected: ${clientId} (${clientType})`);

    // Send connection acceptance
    this.sendToClient(client, MESSAGE_TYPES.CONNECTION_ACCEPTED, {
      serverId: 'server-1',
      syncToken: 'token-' + Date.now()
    });

    // Send initial state
    try {
      const initialState = this.coreWorld.getSerializableState();
      this.sendToClient(client, MESSAGE_TYPES.INITIAL_STATE_SYNC, { fullState: initialState });
    } catch (err) {
      log(`Error sending initial state to ${clientId}:`, err);
      this.closeClientConnection(client);
    }
  }

  routeMessage(client, message) {
    if (message.type == MESSAGE_TYPES.HEARTBEAT) {
        this.handleHeartbeat(client);
    } else {
        this.handleCommand(client, message);
    }
  }

  handleHeartbeat(client) {
    client.lastHeartbeat = Date.now();
    this.sendToClient(client, MESSAGE_TYPES.HEARTBEAT_ACK, {});
  }

  handleCommand(client, message) {
    const { type, sequenceNumber, payload } = message;

    // Case 1: Already processed (duplicate due to retry)
    if (client.hasProcessedSequence(sequenceNumber)) {
      log(`[NetworkServer] Duplicate command (seq: ${sequenceNumber}) from ${client.clientId}`);
      this.sendToClient(client, MESSAGE_TYPES.COMMAND_ACK, {}, sequenceNumber);
      return;
    }

    // Case 2: Out of order (gap in sequence numbers)
    if (!client.isValidInboundSequence(sequenceNumber)) {
      console.warn(`[NetworkServer] Out-of-order sequence from ${client.clientId}: got ${sequenceNumber}, expected > ${client.lastInboundSequence}`);
      this.sendToClient(client, MESSAGE_TYPES.COMMAND_REJECTED, {
        reason: COMMAND_REJECTION_REASONS.OUT_OF_ORDER,
        message: "Missing previous commands"
      }, sequenceNumber);
      return;
    }

    try {
      const handler = this.commandHandlers.get(type);

      if (!handler) {
        warn(`[NetworkServer] Unknown command type: ${type}`);
        this.sendToClient(client, MESSAGE_TYPES.COMMAND_REJECTED, {
          reason: COMMAND_REJECTION_REASONS.INVALID_COMMAND,
          message: `Unknown command type: ${type}`
        }, sequenceNumber);
        return;
      }

      // Execute the handler
      handler(payload);
      client.markSequenceProcessed(sequenceNumber);
      this.sendToClient(client, MESSAGE_TYPES.COMMAND_ACK, {}, sequenceNumber);
      log(`[NetworkServer] Executed ${type} from ${client.clientId}`);
    } catch (err) {
      console.error(`[NetworkServer] Error handling command from ${client.clientId}:`, err);
      this.sendToClient(client, MESSAGE_TYPES.COMMAND_REJECTED, {
        reason: COMMAND_REJECTION_REASONS.SERVER_ERROR,
        message: err.message
      }, sequenceNumber);
    }
  }

  handleClientDisconnect(ws) {
    const clientId = this.wsToClientId.get(ws);
    if (!clientId) {
      return;
    }

    const client = this.clients.get(clientId);

    this.closeClientConnection(client);
  }

  closeClientConnection(client) {
    // if (client.isActivePlayer) {
    //   this.coreWorld.playerQueue.endTurn();
    //   this.broadcastQueueStatus(this.coreWorld.playerQueue.getQueueStatus());
    // }

    // // Remove from queue if present
    // if (client.isInQueue) {
    //   this.coreWorld.playerQueue.removePlayer(client.clientId);
    //   this.broadcastQueueStatus(this.coreWorld.playerQueue.getQueueStatus());
    // }

    // Remove from maps
    if (client.ws) {
      this.wsToClientId.delete(client.ws);
    }

    this.clients.delete(client.clientId);
    client.close();
    log(`Client disconnected: ${client.clientId}`);
  }

  startHeartbeatCheck() {
    this.heartbeatCheckInterval = setInterval(() => {
      this.checkClientHeartbeats();
    }, config.network.heartbeat.interval);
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
        if (timeSinceHeartbeat > config.network.heartbeat.interval) {
          log(`Client heartbeat timeout: ${clientId} (${timeSinceHeartbeat}ms without heartbeat)`);
          deadClients.push(client);
        }
      }
    }

    // Close dead clients
    for (const client of deadClients) {
      this.closeClientConnection(client);
    }
  }

  broadcastStateDelta(delta) {
    const message = createBroadcast(MESSAGE_TYPES.STATE_DELTA, delta);
    const serialised = serializeMessage(message);
    const deadClients = [];
    let successCount = 0;

    for (const client of this.clients.values()) {
      if (client.state === CLIENT_STATES.CONNECTED && client.ws) {
        try {
          if (client.ws.readyState !== 1) { // WebSocket.OPEN
            deadClients.push(client);
            continue;
          }
          client.ws.send(serialised);
          successCount++;
        } catch (err) {
          console.error(`[NetworkServer] Error sending to client ${client.clientId}:`, err);
          deadClients.push(client);
        }
      }
    }

    // Clean up dead clients discovered during broadcast
    for (const client of deadClients) {
      this.closeClientConnection(client);
    }

    if (successCount > 0) {
      log(`[NetworkServer] Broadcast state delta to ${successCount} client(s)`);
    }
  }

  sendToClientById(clientId, messageType, payload) {
    const client = this.clients.get(clientId);
    if (!client) {
      console.log(`[NetworkServer] Client not found: ${clientId}`);
      return false;
    }
    return this.sendToClient(client, messageType, payload);
  }

  sendToClient(client, messageType, payload, sequenceNumber = null) {
    if (!client) {
      log(`Client not found: ${client.clientId}`);
      return false;
    }
    const message = createResponse(messageType, payload, sequenceNumber);

    return this.sendMessageToClient(client, message);
  }

  sendToWebSocket(ws, messageType, payload) {
    try {
      if (ws.readyState === 1) { // WebSocket.OPEN
        const message = createResponse(messageType, payload);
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
}
