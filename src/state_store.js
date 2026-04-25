import { CLIENT_TYPES, generateClientId } from "./network/message_protocol.js";

const MODES = {
  ARTIST: 0,    // Human places visuals -> system generates music instructions (was USER)
  MUSICIAN: 1,  // Human plays music -> system generates visuals generatively (was GENERATIVE)
  // Legacy aliases - kept for backwards compatibility during transition
  USER: 0,
  GENERATIVE: 1
};

const PRIMITIVES = {
  CUBE: 0,
  SPHERE: 1,
  CYLINDER: 2,
  CONE: 3,
  TORUS: 4
};

const PLACEMENT_METHODS = {
  CURSOR: 0,
  PREVIEW: 1,
  OSC: 2
}

const TOOLS = {
  SELECT: 0,
  CURSOR: 1,
  OBJECT_PLACEMENT_PREVIEW: 2
};

const NETWORK_MODES = {
  STANDALONE: 'standalone',
  CLIENT: 'client',
  SERVER: 'server'
}

class StateStore {
  constructor() {
    this.state = {
      networkMode: NETWORK_MODES.STANDALONE, // 'standalone' | 'client' | 'server'
      serverUrl: 'ws://localhost:8080',
      clientId: "test-client-1", // generateClientId(),
      clientType: CLIENT_TYPES.CONTROL, // 'control' | 'display'
      accessToken: "dev-token-12345", // TODO: Remove hardcoded dummy token once the SvelteKit UI is merged.
      worldRunning: false,
      mode: MODES.MUSICIAN,
      selectedPrimitive: PRIMITIVES.CUBE,
      currentTool: TOOLS.SELECT, // 'place', 'delete', 'move', etc.
      cursorPosition: { x: 0, y: 0, z: 0 },
      placementMethod: PLACEMENT_METHODS.PREVIEW,
      axisConstraints: {
        x: false,
        y: false,
        z: false
      },
      snap: false
    };

    // Optional: subscribers for reactive updates
    this.subscribers = new Map();
  }

  get(key) {
    return this.state[key];
  }

  /**
   * Return a shallow copy of the entire state.
   * Convenience accessor used by dev tooling and tests.
   * @returns {Object}
   */
  getState() {
    return { ...this.state };
  }

  /**
   * Apply a partial state update object, notifying subscribers for each
   * changed key.  Equivalent to calling set() for each key individually.
   * @param {Object} updates
   */
  setState(updates) {
    this.batch(updates);
  }

  set(key, value) {
    const oldValue = this.state[key];
    this.state[key] = value;

    // Notify subscribers only if value changed
    if (this.subscribers.has(key) && oldValue !== value) {
      this.subscribers.get(key).forEach(callback => callback(value, oldValue));
    }
  }

  // Subscribe to specific state changes
  subscribe(key, callback) {
    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, new Set());
    }
    this.subscribers.get(key).add(callback);

    return () => {
      const callbacks = this.subscribers.get(key);
      if (callbacks) {
        callbacks.delete(callback);

        // Optional: Clean up empty Sets
        if (callbacks.size === 0) {
          this.subscribers.delete(key);
        }
      }
    };
  }

  // Batch updates for related state changes
  batch(updates) {
    const changes = [];

    for (const [key, value] of Object.entries(updates)) {
      const oldValue = this.state[key];
      if (oldValue !== value) {
        this.state[key] = value;
        changes.push([key, value, oldValue]);
      }
    }

    // Notify all subscribers after batch is complete
    changes.forEach(([key, newVal, oldVal]) => {
      if (this.subscribers.has(key)) {
        this.subscribers.get(key).forEach(cb => cb(newVal, oldVal));
      }
    });
  }

  /**
   * Clear all subscribers and state
   * Call this when shutting down the application
   */
  dispose() {
    // Clear all subscribers
    this.subscribers.clear();
    this.state = {};
  }
}

/**
 * Maps object-library primitive type strings to PRIMITIVES integer constants.
 * Centralised here alongside PRIMITIVES so both sides of the mapping live together.
 */
const PRIMITIVE_TYPE_MAP = {
  'cube':     PRIMITIVES.CUBE,
  'sphere':   PRIMITIVES.SPHERE,
  'cylinder': PRIMITIVES.CYLINDER,
  'cone':     PRIMITIVES.CONE,
  'torus':    PRIMITIVES.TORUS
};

export { NETWORK_MODES, MODES, PLACEMENT_METHODS, PRIMITIVES, PRIMITIVE_TYPE_MAP, TOOLS, StateStore };
