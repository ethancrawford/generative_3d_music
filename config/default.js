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
      // In production: generate with `crypto.randomBytes(32).toString('hex')` and store securely
      // In development: uses mock token (see development.mockAccessToken)
      // If null: auto-generates a secure token on server startup
      accessToken: process.env.ACCESS_TOKEN || null
    },

    // Client settings
    client: {
      serverUrl: process.env.SERVER_URL || 'ws://localhost:8080',
      reconnectDelay: 1000,
      maxReconnectDelay: 32000,
      maxReconnectAttempts: 10,
      heartbeatInterval: 30000,
      commandTimeout: 5000,
    },

    // Heartbeat settings
    heartbeat: {
      interval: 30000,
      timeout: 90000, // <- Was hardcoded in connected_client.js
    },
  },

  // OSC Bridge configuration
  osc: {
    bridge: {
      host: process.env.OSC_WS_HOST || 'localhost',
      websocketPort: parseInt(process.env.OSC_WS_PORT) || 8081,
      inputPort: parseInt(process.env.OSC_IN_PORT) || 8080,
      outputPort: parseInt(process.env.OSC_OUT_PORT) || 8082,
      outputAddress: process.env.OSC_OUT_ADDRESS || '127.0.0.1',
    },
    emitter: {
      defaultInterval: 1000,
      defaultLoop: true,
      defaultEnabled: true,
    },
  },

  // World/Simulation configuration
  world: {
    tickRate: parseInt(process.env.TICK_RATE) || 60,
    deltaThreshold: parseFloat(process.env.DELTA_THRESHOLD) || 0.01,
    maxEntities: parseInt(process.env.MAX_ENTITIES) || 1000,
  },

  scene: {
    defaultArchetype: 'geometric_void',
    defaultPalette: ['#1a1a2e', '#16213e', '#0f3460']
  },

  /**
   * Lighting mood profiles.
   * Each mood defines target colour (hex int) and intensity for the three
   * canonical light roles: ambient, directional, and accent (point light).
   * LightingMoodSystem lerps ThreeLight component values toward these targets
   * each frame; the existing Three*LightSystems then sync components ? Three.js.
   */
  lightingMoods: {
    lerpSpeed: 2.0,   // Units per second (reaches target in ~0.5 s at speed 2)
    profiles: {
      stark: {
        ambient:     { color: 0x8888aa, intensity: 0.4 },
        directional: { color: 0xddeeff, intensity: 1.4 },
        accent:      { color: 0x2244ff, intensity: 0.3 },
      },
      soft: {
        ambient:     { color: 0x886655, intensity: 0.7 },
        directional: { color: 0xfff5e0, intensity: 0.8 },
        accent:      { color: 0x44aa66, intensity: 0.4 },
      },
      dramatic: {
        ambient:     { color: 0x330a00, intensity: 0.3 },
        directional: { color: 0xff8833, intensity: 1.6 },
        accent:      { color: 0xff2200, intensity: 0.8 },
      },
    },
  },

  // Interaction configuration
  interaction: {
    mouse: {
      dragThreshold: 3, // pixels - <- Was hardcoded in viewport_click_handler.js
      clickTimeout: 300, // ms
      buttons: {
        LEFT: 0,
        MIDDLE: 1,
        RIGHT: 2,
      },
    },
    cursor: {
      pulseSpeed: 0.003, // <- Was hardcoded in cursor_system.js
      pulseAmplitude: 0.1, // <- Was hardcoded in cursor_system.js
      size: 0.3,
      ringInnerRadius: 0.2,
      ringOuterRadius: 0.3,
      ringSegments: 16,
      centerRadius: 0.05,
      crosshairLength: 0.5,
      opacity: 0.8,
    },
  },

  // Rendering configuration
  rendering: {
    cameras: {
      perspective: {
        fov: 75, // <- Was hardcoded in camera.js
        near: 0.1, // <- Was hardcoded in camera.js
        far: 1000, // <- Was hardcoded in camera.js
        defaultDistance: 25, // <- Was hardcoded in scene_manager.js
        minDistance: 5,
        maxDistance: 50,
        defaultPosition: { x: 8, y: 6, z: 8 },
      },
      orthographic: {
        left: -19.18,
        right: 19.18,
        top: 19.18,
        bottom: -19.18,
        near: 0.1,
        far: 1000
      }
    },
    grid: {
      size: 1.0, // <- Was hardcoded in grid.js
      lineWidth: 1.0,
      fadeDistance: 0.001, // <- Was hardcoded in grid.js
      color: 0x808080,
      planeSize: 100,
    },
    lights: {
      ambient: {
        color: 0x808080,
        intensity: 0.8,
      },
      directional: {
        color: 0xffffff,
        intensity: 1,
        position: { x: 10, y: 10, z: 5 },
        target: { x: 0, y: 0, z: 0 },
      },
      accent: {
        color: 0x0066ff,
        intensity: 0.5,
        position: { x: -10, y: 5, z: 10 },
        distance: 30,
      },
    },
    shadows: {
      enabled: true,
      type: 'PCFSoft', // 'Basic' | 'PCF' | 'PCFSoft' | 'VSM'
      mapSize: { width: 2048, height: 2048 },
      camera: {
        near: 0.5,
        far: 50,
        left: -20,
        right: 20,
        top: 20,
        bottom: -20,
      },
    },
    renderer: {
      antialias: true,
      clearColor: 0x0a0a0a,
      physicallyCorrectLights: true,
    },
    orbitControls: {
      enableDamping: true,
      dampingFactor: 0.05,
      screenSpacePanning: false,
      rotationSpeed: 0.01,
      zoomSpeed: 0.01,
    },
  },

  // Snapping configuration
  snapping: {
    enabled: false,
    threshold: 2.0, // <- Was hardcoded in snappable.js
    alignmentThreshold: 0.7, // <- Was hardcoded in snappable.js
    visualFeedback: true,
  },

  // Primitive defaults
  primitives: {
    cube: {
      width: 2,
      height: 2,
      depth: 2,
    },
    sphere: {
      radius: 1.2,
      widthSegments: 32,
      heightSegments: 16,
    },
    cylinder: {
      radiusTop: 1,
      radiusBottom: 1,
      height: 2,
      segments: 32,
    },
    cone: {
      radius: 1,
      height: 2,
      segments: 32,
    },
    torus: {
      radius: 1,
      tube: 0.4,
      radialSegments: 16,
      tubularSegments: 100,
    },
    materials: {
      defaultColor: null, // null = random
      transparent: true,
      opacity: 0.8,
    },
  },

  // Lifecycle configuration
  lifecycle: {
    defaultMaxAge: Infinity,
    gcInterval: 5000, // garbage collection check interval in ms
  },

  // Player queue configuration
  playerQueue: {
    enabled: process.env.QUEUE_ENABLED === 'true' || false,
    turnDuration: parseInt(process.env.TURN_DURATION) || 60000, // 60 seconds
    planningSlots: parseInt(process.env.PLANNING_SLOTS) || 10,
    warningTime: 10000, // Warn 10s before turn ends
    gracePeriod: 5000, // 5s grace period after turn ends
  },

  // Logging configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    enableDebug: process.env.DEBUG === 'true' || false,
    debugNamespaces: process.env.DEBUG || 'app:*',
  },

  // Development settings
  development: {
    verbose: process.env.NODE_ENV !== 'production',
    useMockAuth: process.env.NODE_ENV !== 'production',
    mockAccessToken: 'dev-token-12345',
    enableHotReload: process.env.HOT_RELOAD === 'true' || false,
  },

  // UI configuration
  ui: {
    notificationDuration: 3000, // ms
    animationDuration: 300, // ms
    defaultMode: 0, // USER mode
    defaultPrimitive: 0, // CUBE
    defaultTool: 0, // SELECT
  },
};

/**
 * Get a config value by path (e.g., 'network.server.port')
 */
const getConfig = (path) => {
  const value = path.split('.').reduce((obj, key) => obj?.[key], config);

  if (value === undefined) {
    throw new Error(`Configuration path not found: ${path}`);
  }

  return value;
};

/**
 * Set a config value by path (useful for runtime configuration)
 */
const setConfig = (path, value) => {
  const keys = path.split('.');
  const lastKey = keys.pop();
  const target = keys.reduce((obj, key) => {
    if (!obj[key]) {
      obj[key] = {};
    }
    return obj[key];
  }, config);
  target[lastKey] = value;
};

/**
 * Check if running in development mode
 */
const isDevelopment = () => {
  return process.env.NODE_ENV !== 'production';
};

/**
 * Check if running in production mode
 */
const isProduction = () => {
  return process.env.NODE_ENV === 'production';
};

/**
 * Validate configuration on load
 */
const validateConfig = (cfg) => {
  // Required fields
  const required = [
    'network.server.port',
    'world.tickRate',
    'osc.bridge.websocketPort',
  ];

  for (const path of required) {
    try {
      getConfig(path);
    } catch (err) {
      throw new Error(`Missing required config: ${path}`);
    }
  }

  // Validate ranges
  if (cfg.world.tickRate < 1 || cfg.world.tickRate > 120) {
    throw new Error('world.tickRate must be between 1 and 120');
  }

  if (cfg.network.server.port < 1024 || cfg.network.server.port > 65535) {
    throw new Error('network.server.port must be between 1024 and 65535 inclusive');
  }

  if (cfg.network.server.maxClients < 1 || cfg.network.server.maxClients > 30) {
    throw new Error('network.server.maxClients must be between 1 and 30 inclusive');
  }

  if (cfg.interaction.mouse.dragThreshold < 0) {
    throw new Error('interaction.mouse.dragThreshold must be positive');
  }

  if (cfg.snapping.threshold < 0) {
    throw new Error('snapping.threshold must be positive');
  }

  return true;
};

// Validate on module load
try {
  validateConfig(config);
} catch (err) {
  console.error('Configuration validation failed:', err.message);
  throw err;
}

export {
  config,
  getConfig,
  setConfig,
  isDevelopment,
  isProduction,
  validateConfig
};
