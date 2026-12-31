import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OSCSystem } from '../osc_system.js';
import { CoreWorld } from '../../../../server/simulation/core_world.js';
import { StateStore } from '../../../state_store.js';
import { EventBus } from '../../../event_bus.js';
import { Group, Mesh, BoxGeometry } from 'three';
import { OSCEmitter } from '../../components/osc_emitter.js';
import { ThreeMesh } from '../../components/three_mesh.js';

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

  describe('Object updates', () => {
    const addObject = (object) => {
      const threeMesh = new ThreeMesh();
      threeMesh.mesh = object;
      return world.createEntity().addComponent(threeMesh).addComponent(new OSCEmitter('/objects/single/update'));
    };

    it('is expected to report primitives and models, without a model stopping the rest', () => {
      system.ws?.close?.();
      system.ws = { readyState: 1, send: vi.fn(), close: vi.fn() };
      system.isConnected = true;

      const model = new Group();
      model.add(new Mesh(new BoxGeometry()));
      const placeholder = new Mesh(new BoxGeometry());
      placeholder.userData.isPlaceholder = true;
      [model, placeholder, new Mesh(new BoxGeometry())].forEach(addObject);

      system.update(0.016);

      const types = system.ws.send.mock.calls.map(([json]) => JSON.parse(json).args[4].value);
      expect(types).toEqual(['Model', 'Model', 'BoxGeometry']);
    });
  });

  describe('Disposal', () => {
    it('is expected to close WebSocket', () => {
      // Mock WebSocket
      system.ws = {
        readyState: 1, // OPEN
        close: vi.fn()
      };

      const wsCloseSpy = vi.spyOn(system.ws, 'close');
      system.dispose();

      expect(wsCloseSpy).toHaveBeenCalledOnce();
    });

    it('is expected to null WebSocket reference', () => {
      system.ws = { close: vi.fn() };

      system.dispose();

      expect(system.ws).toBeNull();
    });

    it('is expected to null eventBus reference', () => {
      expect(system.eventBus).toBe(eventBus);

      system.dispose();

      expect(system.eventBus).toBeNull();
    });

    it('is expected to handle missing WebSocket gracefully', () => {
      system.ws = null;

      expect(() => {
        system.dispose();
      }).not.toThrow();
    });

    it('is expected to handle WebSocket close error gracefully', () => {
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

    it('is expected to clear reconnection timers via Disposable', () => {
      vi.useFakeTimers();

      // Simulate reconnection timer
      const timerId = setTimeout(() => {}, 5000);
      system.registerTimer(timerId, 'timeout');

      system.dispose();

      // Timer should be cleared
      expect(system._disposables.length).toBe(0);

      vi.useRealTimers();
    });

    it('is expected to prevent reconnection after disposal', () => {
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
