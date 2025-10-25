// server/simulation/__tests__/network_server.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkServer } from '../network_server.js';
import { CoreWorld } from '../core_world.js';
import { StateStore } from '../../../src/state_store.js';
import { EventBus } from '../../../src/event_bus.js';
import {
  MESSAGE_TYPES,
  createCommand,
  serializeMessage,
  deserializeMessage
} from '../../../src/network/message_protocol.js';

// Mock WebSocket for testing
class MockWebSocket {
  constructor() {
    this.readyState = 1; // OPEN
    this.sent = [];
    this.handlers = {};
  }

  send(data) {
    this.sent.push(data);
  }

  on(event, handler) {
    this.handlers[event] = handler;
  }

  close() {
    this.readyState = 3; // CLOSED
  }

  // Helper to simulate receiving a message
  receive(message) {
    if (this.handlers.message) {
      this.handlers.message(serializeMessage(message));
    }
  }

  // Helper to get last sent message
  getLastMessage() {
    if (this.sent.length === 0) return null;
    return deserializeMessage(this.sent[this.sent.length - 1]);
  }

  // Helper to get all sent messages
  getAllMessages() {
    return this.sent.map(data => deserializeMessage(data));
  }

  // Helper to clear sent messages
  clearSent() {
    this.sent = [];
  }
}

describe('NetworkServer', () => {
  let server;
  let coreWorld;
  let stateStore;
  let eventBus;

  beforeEach(() => {
    stateStore = new StateStore();
    eventBus = new EventBus();
    coreWorld = new CoreWorld(stateStore, eventBus);
    coreWorld.setup(false); // Don't start networking in CoreWorld

    server = new NetworkServer(coreWorld, 8080);

    // Don't actually start the WebSocket server in tests
    server.wss = {
      close: (callback) => callback(),
      on: vi.fn()
    };
  });

  afterEach(async () => {
    if (server.isRunning) {
      await server.stop();
    }
  });

  describe('Initialization', () => {
    it('is expected to create a NetworkServer instance', () => {
      expect(server).toBeDefined();
      expect(server instanceof NetworkServer).toBe(true);
    });

    it('is expected to have an access token', () => {
      expect(server.accessToken).toBeDefined();
      expect(typeof server.accessToken).toBe('string');
      expect(server.accessToken.length).toBeGreaterThan(10);
    });

    it('is expected to register default command handlers', () => {
      expect(server.commandHandlers.has(MESSAGE_TYPES.PLACE_OBJECT)).toBe(true);
      expect(server.commandHandlers.has(MESSAGE_TYPES.REMOVE_OBJECT)).toBe(true);
      expect(server.commandHandlers.has(MESSAGE_TYPES.MODIFY_RULES)).toBe(true);
    });

    it('is expected to start with no clients', () => {
      expect(server.clients.size).toBe(0);
    });
  });

  describe('Client Connection', () => {
    it('is expected to accept valid client connection', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);

      expect(server.clients.has('test-client-1')).toBe(true);
      const client = server.clients.get('test-client-1');
      expect(client.clientType).toBe('control');
      expect(client.ws).toBe(ws);
    });

    it('is expected to send CONNECTION_ACCEPTED on successful connect', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);

      const messages = ws.getAllMessages();
      const acceptMessage = messages.find(m => m.type === MESSAGE_TYPES.CONNECTION_ACCEPTED);

      expect(acceptMessage).toBeDefined();
      expect(acceptMessage.payload.serverId).toBeDefined();
      expect(acceptMessage.payload.syncToken).toBeDefined();
    });

    it('is expected to send INITIAL_STATE_SYNC after connection', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);

      const messages = ws.getAllMessages();
      const stateMessage = messages.find(m => m.type === MESSAGE_TYPES.INITIAL_STATE_SYNC);

      expect(stateMessage).toBeDefined();
      expect(stateMessage.payload.fullState).toBeDefined();
      expect(stateMessage.payload.fullState.entities).toBeDefined();
    });

    it('is expected to reject connection with invalid access token', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: 'wrong-token',
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);

      expect(server.clients.has('test-client-1')).toBe(false);
      expect(ws.readyState).toBe(3); // CLOSED
    });

    it('is expected to reject connection with invalid clientId format', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'invalid@client!id', // Invalid characters
        1
      );

      server.handleClientConnect(ws, connectMessage);

      expect(server.clients.has('invalid@client!id')).toBe(false);
      expect(ws.readyState).toBe(3); // CLOSED
    });

    it('is expected to close existing connection when duplicate clientId connects', () => {
      const ws1 = new MockWebSocket();
      const ws2 = new MockWebSocket();

      const connectMessage1 = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws1, connectMessage1);
      expect(ws1.readyState).toBe(1); // Still open

      const connectMessage2 = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws2, connectMessage2);

      expect(ws1.readyState).toBe(3); // First connection closed
      expect(ws2.readyState).toBe(1); // Second connection open
      expect(server.clients.size).toBe(1);
    });
  });

  describe('Heartbeat', () => {
    let client;
    let ws;

    beforeEach(() => {
      vi.useFakeTimers();
      ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);
      client = server.clients.get('test-client-1');
      ws.clearSent();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('is expected to update lastHeartbeat on HEARTBEAT message', () => {
      const initialHeartbeat = client.lastHeartbeat;

      vi.advanceTimersByTime(100);

      const heartbeatMessage = createCommand(
        MESSAGE_TYPES.HEARTBEAT,
        {},
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(heartbeatMessage));

      // Should be updated (even if same millisecond, will be >=)
      expect(client.lastHeartbeat).not.toBe(initialHeartbeat);
      expect(client.lastHeartbeat).toBeGreaterThanOrEqual(initialHeartbeat);
    });

    it('is expected to send HEARTBEAT_ACK in response to HEARTBEAT', () => {
      const heartbeatMessage = createCommand(
        MESSAGE_TYPES.HEARTBEAT,
        {},
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(heartbeatMessage));

      const ackMessage = ws.getLastMessage();
      expect(ackMessage.type).toBe(MESSAGE_TYPES.HEARTBEAT_ACK);
    });

    it('is expected to disconnect client after heartbeat timeout', () => {
      // Set heartbeat to long ago
      client.lastHeartbeat = Date.now() - 95000; // 95 seconds ago

      server.checkClientHeartbeats();

      expect(server.clients.has('test-client-1')).toBe(false);
      expect(ws.readyState).toBe(3); // CLOSED
    });
  });

  describe('Command Handling', () => {
    let client;
    let ws;

    beforeEach(() => {
      ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);
      client = server.clients.get('test-client-1');
      ws.clearSent();
    });

    it('is expected to execute PLACE_OBJECT command', () => {
      const commandMessage = createCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        {
          primitiveType: 0,
          position: { x: 5, y: 2, z: -3 }
        },
        'test-client-1',
        2
      );

      let eventReceived = false;
      eventBus.subscribe('objects:placement:preview', (data) => {
        eventReceived = true;
        expect(data.type).toBe(0);
        expect(data.args.position).toEqual({ x: 5, y: 2, z: -3 });
      });

      server.handleMessage(ws, serializeMessage(commandMessage));

      expect(eventReceived).toBe(true);
    });

    it('is expected to send COMMAND_ACK after successful command', () => {
      const commandMessage = createCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        {
          primitiveType: 0,
          position: { x: 0, y: 0, z: 0 }
        },
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      const ackMessage = ws.getLastMessage();
      expect(ackMessage.type).toBe(MESSAGE_TYPES.COMMAND_ACK);
      expect(ackMessage.sequenceNumber).toBe(2);
    });

    it('is expected to reject unknown command type', () => {
      const commandMessage = createCommand(
        'UNKNOWN_COMMAND',
        {},
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      const rejectMessage = ws.getLastMessage();
      expect(rejectMessage.type).toBe(MESSAGE_TYPES.COMMAND_REJECTED);
      expect(rejectMessage.sequenceNumber).toBe(2);
      expect(rejectMessage.payload.reason).toBe('INVALID_COMMAND');
    });

    it('is expected to handle duplicate sequence number', () => {
      const commandMessage = createCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        {
          primitiveType: 0,
          position: { x: 0, y: 0, z: 0 }
        },
        'test-client-1',
        2
      );

      // Send first time
      server.handleMessage(ws, serializeMessage(commandMessage));
      expect(ws.getAllMessages().length).toBe(1);

      ws.clearSent();

      // Send duplicate
      server.handleMessage(ws, serializeMessage(commandMessage));

      const ackMessage = ws.getLastMessage();
      expect(ackMessage.type).toBe(MESSAGE_TYPES.COMMAND_ACK);
      expect(ackMessage.sequenceNumber).toBe(2);

      // Should only execute once
      expect(client.processedSequences.has(2)).toBe(true);
    });

    it('is expected to reject out-of-order sequence', () => {
      // Simulate that we've already received sequence 1
      client.lastInboundSequence = 1;
      const commandMessage = createCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        {
          primitiveType: 0,
          position: { x: 0, y: 0, z: 0 }
        },
        'test-client-1',
        5 // Skipping sequences 2, 3, 4
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      const rejectMessage = ws.getLastMessage();
      expect(rejectMessage.type).toBe(MESSAGE_TYPES.COMMAND_REJECTED);
      expect(rejectMessage.sequenceNumber).toBe(5);
      expect(rejectMessage.payload.reason).toBe('OUT_OF_ORDER');
    });

    it('is expected to track processed sequences', () => {
      const commandMessage = createCommand(
        MESSAGE_TYPES.PLACE_OBJECT,
        {
          primitiveType: 0,
          position: { x: 0, y: 0, z: 0 }
        },
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      expect(client.hasProcessedSequence(2)).toBe(true);
      expect(client.lastInboundSequence).toBe(2);
    });

    it('is expected to update lastInboundSequence correctly', () => {
      for (let i = 2; i <= 5; i++) {
        const commandMessage = createCommand(
          MESSAGE_TYPES.PLACE_OBJECT,
          {
            primitiveType: 0,
            position: { x: 0, y: 0, z: 0 }
          },
          'test-client-1',
          i
        );

        server.handleMessage(ws, serializeMessage(commandMessage));
        expect(client.lastInboundSequence).toBe(i);
      }
    });
  });

  describe('Broadcasting', () => {
    let client1, client2, client3;
    let ws1, ws2, ws3;

    beforeEach(() => {
      // Connect three clients
      ws1 = new MockWebSocket();
      ws2 = new MockWebSocket();
      ws3 = new MockWebSocket();

      [ws1, ws2, ws3].forEach((ws, index) => {
        const connectMessage = createCommand(
          MESSAGE_TYPES.CLIENT_CONNECT,
          {
            clientType: 'control',
            accessToken: server.accessToken,
            appVersion: '1.0.0'
          },
          `test-client-${index + 1}`,
          1
        );

        server.handleClientConnect(ws, connectMessage);
      });

      client1 = server.clients.get('test-client-1');
      client2 = server.clients.get('test-client-2');
      client3 = server.clients.get('test-client-3');

      // Clear initial messages
      ws1.clearSent();
      ws2.clearSent();
      ws3.clearSent();
    });

    it('is expected to broadcast STATE_DELTA to all connected clients', () => {
      const delta = {
        created: [{ id: 1, type: 0, position: { x: 0, y: 0, z: 0 } }],
        updated: [],
        deleted: []
      };

      server.broadcastStateDelta(delta);

      expect(ws1.sent.length).toBe(1);
      expect(ws2.sent.length).toBe(1);
      expect(ws3.sent.length).toBe(1);

      const msg1 = ws1.getLastMessage();
      expect(msg1.type).toBe(MESSAGE_TYPES.STATE_DELTA);
      expect(msg1.clientId).toBeNull();
      expect(msg1.sequenceNumber).toBeNull();
      expect(msg1.payload).toEqual(delta);
    });

    it('is expected to not send to disconnected clients', () => {
      // Disconnect one client
      ws2.readyState = 3; // CLOSED

      const delta = {
        created: [],
        updated: [],
        deleted: []
      };

      server.broadcastStateDelta(delta);

      expect(ws1.sent.length).toBe(1);
      expect(ws2.sent.length).toBe(0); // No message sent
      expect(ws3.sent.length).toBe(1);
    });

    it('is expected to clean up dead clients during broadcast', () => {
      ws2.readyState = 3; // CLOSED

      const delta = {
        created: [],
        updated: [],
        deleted: []
      };

      server.broadcastStateDelta(delta);

      expect(server.clients.has('test-client-2')).toBe(false);
      expect(server.clients.size).toBe(2);
    });
  });

  describe('Client Disconnection', () => {
    let client;
    let ws;

    beforeEach(() => {
      ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);
      client = server.clients.get('test-client-1');
    });

    it('is expected to remove client on disconnect', () => {
      server.handleClientDisconnect(ws);

      expect(server.clients.has('test-client-1')).toBe(false);
      expect(server.wsToClientId.has(ws)).toBe(false);
    });

    it('is expected to close WebSocket on disconnect', () => {
      server.closeClientConnection(client);

      expect(ws.readyState).toBe(3); // CLOSED
    });

    it('is expected to clear client state on disconnect', () => {
      server.closeClientConnection(client);

      expect(client.state).toBe('disconnected');
      expect(client.ws).toBeNull();
      expect(client.processedSequences.size).toBe(0);
    });
  });

  describe('Command Registration', () => {
    it('is expected to allow registering custom command handlers', () => {
      let handlerCalled = false;
      const customHandler = (payload) => {
        handlerCalled = true;
      };

      server.registerCommand('CUSTOM_COMMAND', customHandler);

      expect(server.commandHandlers.has('CUSTOM_COMMAND')).toBe(true);
    });

    it('is expected to throw error when registering non-function handler', () => {
      expect(() => {
        server.registerCommand('CUSTOM_COMMAND', 'not a function');
      }).toThrow();
    });

    it('is expected to execute custom command handler', () => {
      let receivedPayload = null;
      const customHandler = (payload) => {
        receivedPayload = payload;
      };

      server.registerCommand('CUSTOM_COMMAND', customHandler);

      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);
      ws.clearSent();

      const commandMessage = createCommand(
        'CUSTOM_COMMAND',
        { data: 'test' },
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      expect(receivedPayload).toEqual({ data: 'test' });
    });
  });

  describe('Server Lifecycle', () => {
    it('is expected to stop gracefully', async () => {
      server.isRunning = true;

      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);

      await server.stop();

      expect(server.isRunning).toBe(false);
      expect(server.clients.size).toBe(0);
      expect(ws.readyState).toBe(3); // CLOSED
    });
  });

  describe('Error Handling', () => {
    it('is expected to handle malformed messages gracefully', () => {
      const ws = new MockWebSocket();

      expect(() => {
        server.handleMessage(ws, 'invalid json');
      }).not.toThrow();
    });

    it('is expected to reject invalid messages', () => {
      const ws = new MockWebSocket();
      const invalidMessage = {
        // Missing required fields
        type: MESSAGE_TYPES.PLACE_OBJECT
      };

      server.handleMessage(ws, JSON.stringify(invalidMessage));

      // Should not crash, just log and ignore
      expect(server.clients.size).toBe(0);
    });

    it('is expected to send COMMAND_REJECTED when handler throws', () => {
      const ws = new MockWebSocket();
      const connectMessage = createCommand(
        MESSAGE_TYPES.CLIENT_CONNECT,
        {
          clientType: 'control',
          accessToken: server.accessToken,
          appVersion: '1.0.0'
        },
        'test-client-1',
        1
      );

      server.handleClientConnect(ws, connectMessage);
      ws.clearSent();

      // Register handler that throws
      server.registerCommand('ERROR_COMMAND', () => {
        throw new Error('Test error');
      });

      const commandMessage = createCommand(
        'ERROR_COMMAND',
        {},
        'test-client-1',
        2
      );

      server.handleMessage(ws, serializeMessage(commandMessage));

      const rejectMessage = ws.getLastMessage();
      expect(rejectMessage.type).toBe(MESSAGE_TYPES.COMMAND_REJECTED);
      expect(rejectMessage.payload.reason).toBe('SERVER_ERROR');
      expect(rejectMessage.payload.message).toBe('Test error');
    });
  });
});
