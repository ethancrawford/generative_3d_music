import { WebSocketServer } from 'ws';
import debug from 'debug';
import { config } from '../../config/default.js';
import {
  MESSAGE_TYPES,
  createBroadcast,
  validateMessage,
  serializeMessage,
  deserializeMessage,
  createResponse,
  COMMAND_REJECTION_REASONS,
  CONNECTION_REJECTION_REASONS
} from '../../src/network/message_protocol.js';
import { ConnectedClient, CLIENT_STATES } from './connected_client.js';
import { NetworkError, ValidationError, SystemError } from '../../src/domain/errors.js';
import { ErrorHandler } from '../../src/utils/error_handler.js';
import { generateAccessToken } from '../utils/token_generator.js';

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
    this.errorHandler = new ErrorHandler(coreWorld.eventBus);
    this.registerDefaultCommands();
    // Use configured access token or generate one
    this.accessToken = config.development.useMockAuth
      ? config.development.mockAccessToken
      : (config.network.server.accessToken || generateAccessToken());

    log(`NetworkServer has accessToken ${this.accessToken}`);
  }

  registerDefaultCommands() {
    this.registerCommand(MESSAGE_TYPES.PLACE_OBJECT, (payload) => {
      try {
        console.log('[NetworkServer] PLACE_OBJECT command received');

        if (!payload || typeof payload !== 'object') {
          throw new ValidationError('payload', payload, 'Must be an object');
        }

        if (payload.primitiveType === undefined || payload.primitiveType === null) {
          throw new ValidationError('primitiveType', payload.primitiveType, 'Required field');
        }

        if (!payload.position || typeof payload.position !== 'object') {
          throw new ValidationError('position', payload.position, 'Must be an object with x, y, z');
        }
        this.coreWorld.eventBus.emit('objects:placement:preview', {
          type: payload.primitiveType,
          args: { position: payload.position }
        });
      } catch (err) {
        const error = err instanceof ValidationError
          ? err
          : new SystemError('NetworkServer', 'PLACE_OBJECT', err);

        this.errorHandler.handle(error);
        throw error;
      }
    });

    this.registerCommand(MESSAGE_TYPES.REMOVE_OBJECT, (payload) => {
      try {
        console.log('[NetworkServer] REMOVE_OBJECT command received');

        if (!payload || typeof payload !== 'object') {
          throw new ValidationError('payload', payload, 'Must be an object');
        }

        if (payload.entityId === undefined || payload.entityId === null) {
          throw new ValidationError('entityId', payload.entityId, 'Required field');
        }

        this.coreWorld.eventBus.emit('objects:single:remove', {
          id: payload.entityId
        });
      } catch (err) {
        const error = err instanceof ValidationError
          ? err
          : new SystemError('NetworkServer', 'REMOVE_OBJECT', err);

        this.errorHandler.handle(error);
        throw error;
      }
    });

    this.registerCommand(MESSAGE_TYPES.MODIFY_RULES, (payload) => {
      try {
      this.coreWorld.eventBus.emit('rules:modify', payload);
      } catch (err) {
        const error = new SystemError('NetworkServer', 'MODIFY_RULES', err);
        this.errorHandler.handle(error);
        throw error;
      }
    });
  }

  registerCommand(messageType, handler) {
    if (typeof handler !== 'function') {
      throw new ValidationError(
        'handler',
        typeof handler,
        `Command handler must be a function for type ${messageType}`
      );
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
          const error = new NetworkError('server_start', err);
          this.errorHandler.handle(error);

          if (!this.isRunning) {
            reject(error);
          }
        });

        this.startHeartbeatCheck();
        log(`Network server listening on port ${this.port}`);
        resolve();
      } catch (err) {
        this.isRunning = false;
        const error = new NetworkError('server_start', err);
        this.errorHandler.handle(error);
        reject(error);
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
    log('[NetworkServer] New connection');

    ws.on('message', (data) => {
      log('[NetworkServer] handling message:', data.toString());
      this.handleMessage(ws, data);
    });

    ws.on('close', (code, reason) => {
      log('[NetworkServer] closing connection:', { code, reason: reason.toString() });
      this.handleClientDisconnect(ws);
    });

    ws.on('error', (err) => {
      log('[NetworkServer] WebSocket error:', err);
    });
  }

  handleMessage(ws, data) {
    try {
      const message = deserializeMessage(data.toString());
      const validation = validateMessage(message);

      if (!validation.valid) {
        log('Invalid message received:', validation.error);

        const error = new ValidationError(
          'message',
          message,
          validation.error
        );
        this.errorHandler.handle(error);

        this.sendToWebSocket(
          ws, MESSAGE_TYPES.COMMAND_REJECTED, { reason: COMMAND_REJECTION_REASONS.INVALID_COMMAND, message: validation.error }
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
      const error = new NetworkError('handle_message', err);
      this.errorHandler.handle(error);
      log('Error handling message:', error);
    }
  }

  handleClientConnect(ws, message) {
    const clientId = message.clientId;
    const clientType = message.payload?.clientType;
    const accessToken = message.payload?.accessToken;

    log(`[handleClientConnect] clientId: ${clientId}, clientType: ${clientType}, accessToken: ${accessToken}`);
    log(`[handleClientConnect] Expected token: ${this.accessToken}`);
    // Validate clientId format
    if (!this.isValidClientId(clientId)) {
      log(`Invalid clientId format: ${clientId}`);
      this.sendToWebSocket(
        ws, MESSAGE_TYPES.CONNECTION_REJECTED, 
        { reason: CONNECTION_REJECTION_REASONS.INVALID_CLIENT_ID }
      );
      ws.close();
      return;
    }

    // Validate access token
    if (accessToken !== this.accessToken) {
      log(`Invalid access token from ${clientId}`);
      log(`  Received: ${accessToken}`);
      log(`  Expected: ${this.accessToken}`);
      this.sendToWebSocket(
        ws, MESSAGE_TYPES.CONNECTION_REJECTED, 
        { reason: CONNECTION_REJECTION_REASONS.INVALID_ACCESS_TOKEN }
      );
      ws.close();
      return;
    }

    log(`✅ Client ${clientId} authentication successful`);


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

    // Case 2: Old, already-skipped message.
    if (sequenceNumber <= client.lastInboundSequence) {
      warn(`[NetworkServer] Stale sequence from ${client.clientId}: got ${sequenceNumber}, expected > ${client.lastInboundSequence}`);
      this.sendToClient(client, MESSAGE_TYPES.COMMAND_REJECTED, {
        reason: COMMAND_REJECTION_REASONS.OUT_OF_ORDER,
        message: `Stale sequence number: ${sequenceNumber}`
      }, sequenceNumber);
      return;
    }

    try {
      const handler = this.commandHandlers.get(type);

      if (!handler) {
        warn(`[NetworkServer] Unknown command type: ${type}`);
        const error = new ValidationError(
          'messageType',
          type,
          'Unknown command type'
        );
        this.errorHandler.handle(error);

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
      const error = err instanceof ValidationError || err instanceof SystemError
        ? err
        : new NetworkError('handle_command', err, { commandType: type, clientId: client.clientId });

      this.errorHandler.handle(error);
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
    client.dispose();
    log(`Client disconnected and disposed: ${client.clientId}`);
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
    try {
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
          const error = new NetworkError('broadcast_to_client', err, { clientId: client.clientId });
          this.errorHandler.handle(error);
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
    } catch (err) {
      const error = new NetworkError('broadcast_state_delta', err, { delta });
      this.errorHandler.handle(error);
      console.error('[NetworkServer] Critical error in broadcast:', error);
    }
  }

  sendToClientById(clientId, messageType, payload) {
    const client = this.clients.get(clientId);
    if (!client) {
      log(`[NetworkServer] Client not found: ${clientId}`);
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
    if (typeof clientId !== 'string') {
      return false;
    }

    if (config.development.verbose && clientId.startsWith('test-client-')) {
      return true;
    }

    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId);
  }
}
