import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OSCSystem } from '../osc_system.js';
import { CoreWorld } from '../../../../server/simulation/core_world.js';
import { StateStore } from '../../../state_store.js';
import { EventBus } from '../../../event_bus.js';

describe('OSCSystem', () => {
  let world;
  let eventBus;
  let system;

  beforeEach(() => {
    const stateStore = new StateStore();
    eventBus = new EventBus();
    world = new CoreWorld(stateStore, eventBus);

    system = new OSCSystem(world, eventBus);
    world.addSystem(system);
  });

  afterEach(async () => {
    await world.stop();
  });

  describe('Disposal', () => {
    it('should close WebSocket', () => {
      // Mock WebSocket
      system.ws = {
        readyState: 1, // OPEN
        close: vi.fn()
      };

      const wsCloseSpy = vi.spyOn(system.ws, 'close');
      system.dispose();

      expect(wsCloseSpy).toHaveBeenCalledOnce();
    });

    it('should null WebSocket reference', () => {
      system.ws = { close: vi.fn() };

      system.dispose();

      expect(system.ws).toBeNull();
    });

    it('should null eventBus reference', () => {
      expect(system.eventBus).toBe(eventBus);

      system.dispose();

      expect(system.eventBus).toBeNull();
    });

    it('should handle missing WebSocket gracefully', () => {
      system.ws = null;

      expect(() => {
        system.dispose();
      }).not.toThrow();
    });

    it('should handle WebSocket close error gracefully', () => {
      system.ws = {
        close: vi.fn(() => {
          throw new Error('Close error');
        })
      };

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation();

      expect(() => {
        system.dispose();
      }).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(system.ws).toBeNull();

      consoleErrorSpy.mockRestore();
    });

    it('should clear reconnection timers via Disposable', () => {
      vi.useFakeTimers();

      // Simulate reconnection timer
      const timerId = setTimeout(() => {}, 5000);
      system.registerTimer(timerId, 'timeout');

      system.dispose();

      // Timer should be cleared
      expect(system._disposables.length).toBe(0);

      vi.useRealTimers();
    });

    it('should prevent reconnection after disposal', () => {
      system.dispose();

      // Should not attempt reconnection
      expect(() => {
        system.attemptReconnect();
      }).not.toThrow();

      // Verify no timer was registered
      expect(system._disposables.length).toBe(0);
    });
  });
});
