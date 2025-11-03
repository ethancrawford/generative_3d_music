import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { config, getConfig, setConfig, validateConfig } from '../default.js';

describe('Configuration System', () => {
  // Store original config values
  let originalConfig;

  beforeEach(() => {
    // Deep clone original config before each test
    originalConfig = JSON.parse(JSON.stringify(config));
  });

  afterEach(() => {
    // Restore original config after each test
    Object.keys(originalConfig).forEach(key => {
      config[key] = originalConfig[key];
    });
  });

  describe('getConfig', () => {
    it('should get top-level config value', () => {
      const result = getConfig('network');
      expect(result).toBeDefined();
      expect(result).toHaveProperty('server');
      expect(result).toHaveProperty('client');
    });

    it('should get nested config value', () => {
      const port = getConfig('network.server.port');
      expect(port).toBe(8080);
    });

    it('should get deeply nested config value', () => {
      const dragThreshold = getConfig('interaction.mouse.dragThreshold');
      expect(dragThreshold).toBe(3);
    });

    it('should throw error for non-existent path', () => {
      expect(() => {
        getConfig('nonexistent.path');
      }).toThrow('Configuration path not found: nonexistent.path');
    });

    it('should throw error for partial path', () => {
      expect(() => {
        getConfig('network.server.nonexistent');
      }).toThrow();
    });
  });

  describe('setConfig', () => {
    it('should set top-level config value', () => {
      const originalEnabled = config.snapping.enabled;
      const originalThreshold = config.snapping.threshold;

      setConfig('snapping', { enabled: true, threshold: 5.0 });
      expect(config.snapping.enabled).toBe(true);
      expect(config.snapping.threshold).toBe(5.0);

      // Cleanup happens in afterEach
    });

    it('should set nested config value', () => {
      setConfig('snapping.enabled', true);
      expect(getConfig('snapping.enabled')).toBe(true);
    });

    it('should create missing intermediate objects', () => {
      setConfig('newSection.newValue', 42);
      expect(getConfig('newSection.newValue')).toBe(42);

      // Clean up the new section
      delete config.newSection;
    });

    it('should update existing value', () => {
      const original = getConfig('interaction.mouse.dragThreshold');
      setConfig('interaction.mouse.dragThreshold', 10);
      expect(getConfig('interaction.mouse.dragThreshold')).toBe(10);
      expect(getConfig('interaction.mouse.dragThreshold')).not.toBe(original);
    });
  });

  describe('validateConfig', () => {
    it('should validate valid configuration', () => {
      expect(() => {
        validateConfig(config);
      }).not.toThrow();
    });

    it('should reject invalid tickRate (too low)', () => {
      const invalidConfig = {
        ...config,
        world: { ...config.world, tickRate: 0 }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('world.tickRate must be between 1 and 120');
    });

    it('should reject invalid tickRate (too high)', () => {
      const invalidConfig = {
        ...config,
        world: { ...config.world, tickRate: 150 }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('world.tickRate must be between 1 and 120');
    });

    it('should reject invalid port (too low)', () => {
      const invalidConfig = {
        ...config,
        network: {
          ...config.network,
          server: { ...config.network.server, port: 500 }
        }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('network.server.port must be between 1024 and 65535 inclusive');
    });

    it('should reject invalid maxClients', () => {
      const invalidConfig = {
        ...config,
        network: {
          ...config.network,
          server: { ...config.network.server, maxClients: 150 }
        }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('network.server.maxClients must be between 1 and 30 inclusive');
    });

    it('should reject negative dragThreshold', () => {
      const invalidConfig = {
        ...config,
        interaction: {
          ...config.interaction,
          mouse: { ...config.interaction.mouse, dragThreshold: -1 }
        }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('interaction.mouse.dragThreshold must be positive');
    });

    it('should reject negative snapThreshold', () => {
      const invalidConfig = {
        ...config,
        snapping: { ...config.snapping, threshold: -2 }
      };
      expect(() => {
        validateConfig(invalidConfig);
      }).toThrow('snapping.threshold must be positive');
    });
  });

  describe('configuration values', () => {
    it('should have network configuration', () => {
      expect(config.network).toBeDefined();
      expect(config.network.server.port).toBeGreaterThanOrEqual(1024);
      expect(config.network.heartbeat.timeout).toBeGreaterThan(0);
    });

    it('should have interaction configuration', () => {
      expect(config.interaction).toBeDefined();
      expect(config.interaction.mouse.dragThreshold).toBeGreaterThanOrEqual(0);
      expect(config.interaction.cursor.pulseSpeed).toBeGreaterThan(0);
    });

    it('should have rendering configuration', () => {
      expect(config.rendering).toBeDefined();
      expect(config.rendering.camera.fov).toBeGreaterThan(0);
      expect(config.rendering.camera.near).toBeGreaterThan(0);
      expect(config.rendering.camera.far).toBeGreaterThan(config.rendering.camera.near);
    });

    it('should have primitive configuration', () => {
      expect(config.primitives).toBeDefined();
      expect(config.primitives.cube).toBeDefined();
      expect(config.primitives.cube.width).toBeGreaterThan(0);
    });

    it('should have snapping configuration', () => {
      expect(config.snapping).toBeDefined();
      expect(config.snapping.threshold).toBeGreaterThan(0);
      expect(config.snapping.alignmentThreshold).toBeGreaterThan(0);
      expect(config.snapping.alignmentThreshold).toBeLessThanOrEqual(1);
    });
  });

  describe('environment detection', () => {
    it('should detect development mode', () => {
      // This test assumes NODE_ENV is not 'production' in test environment
      expect(config.development.verbose).toBe(true);
    });
  });

  describe('default values', () => {
    it('should have sensible network defaults', () => {
      expect(config.network.server.port).toBe(8080);
      expect(config.network.server.maxClients).toBe(20);
      expect(config.network.heartbeat.timeout).toBe(90000);
    });

    it('should have sensible rendering defaults', () => {
      expect(config.rendering.camera.fov).toBe(75);
      expect(config.rendering.shadows.enabled).toBe(true);
    });

    it('should have sensible primitive defaults', () => {
      expect(config.primitives.cube.width).toBe(2);
      expect(config.primitives.sphere.radius).toBe(1.2);
    });
  });
});
