/**
 * Default configuration for the application
 * These values can be overridden by environment variables or runtime config
 */

const config = {
  // Network configuration
  network: {
    // Server settings
    server: {
      port: parseInt(process.env.SERVER_PORT) || 8080,
      host: process.env.SERVER_HOST || '0.0.0.0',
      maxClients: parseInt(process.env.MAX_CLIENTS) || 20,

      // Access token for authentication
      // In production, this should be generated and stored securely
      accessToken: process.env.ACCESS_TOKEN || null, // null = auto-generate
    },

    // Client settings
    client: {
      serverUrl: process.env.SERVER_URL || 'ws://localhost:8080',
      reconnectDelay: 1000, // Initial delay in ms
      maxReconnectDelay: 32000, // Maximum delay in ms
      maxReconnectAttempts: 10,
      heartbeatInterval: 30000, // 30 seconds
      commandTimeout: 5000, // 5 seconds
    },

    // Heartbeat settings
    heartbeat: {
      interval: 30000, // Check every 30 seconds
      timeout: 90000, // Disconnect after 90 seconds without heartbeat
    },
  },

  // OSC Bridge configuration
  osc: {
    bridge: {
      websocketPort: parseInt(process.env.OSC_WS_PORT) || 8081,
      inputPort: parseInt(process.env.OSC_IN_PORT) || 8080,
      outputPort: parseInt(process.env.OSC_OUT_PORT) || 8082,
      outputAddress: process.env.OSC_OUT_ADDRESS || '127.0.0.1',
    },
  },

  // World/Simulation configuration
  world: {
    // Update rate (ticks per second)
    tickRate: parseInt(process.env.TICK_RATE) || 60,

    // State delta threshold (ignore changes smaller than this)
    deltaThreshold: parseFloat(process.env.DELTA_THRESHOLD) || 0.01,

    // Maximum entities before warning
    maxEntities: parseInt(process.env.MAX_ENTITIES) || 1000,
  },

  // Player queue configuration (Phase 4)
  playerQueue: {
    enabled: process.env.QUEUE_ENABLED === 'true' || false,
    turnDuration: parseInt(process.env.TURN_DURATION) || 60000, // 60 seconds
    planningSlots: parseInt(process.env.PLANNING_SLOTS) || 10,
  },

  // Logging configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info', // 'debug', 'info', 'warn', 'error'
    enableDebug: process.env.DEBUG === 'true' || false,
  },

  // Development settings
  development: {
    // Enable verbose logging
    verbose: process.env.NODE_ENV !== 'production',

    // Mock access token for development
    useMockAuth: process.env.NODE_ENV !== 'production',
    mockAccessToken: 'dev-token-12345',
  },
};

/**
 * Get a config value by path (e.g., 'network.server.port')
 */
const getConfig = (path) => {
  return path.split('.').reduce((obj, key) => obj?.[key], config);
}

/**
 * Set a config value by path (useful for runtime configuration)
 */
const setConfig = (path, value) => {
  const keys = path.split('.');
  const lastKey = keys.pop();
  const target = keys.reduce((obj, key) => obj[key], config);
  target[lastKey] = value;
}

/**
 * Check if running in development mode
 */
const isDevelopment = () => {
  return process.env.NODE_ENV !== 'production';
}

/**
 * Check if running in production mode
 */
const isProduction = () => {
  return process.env.NODE_ENV === 'production';
}

export { config, getConfig, setConfig, isDevelopment, isProduction };
