import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CoreWorld } from '../core_world.js';
import { SimulationState } from '../simulation_state.js';
import { StateStore } from '../../../src/state_store.js';
import { EventBus } from '../../../src/event_bus.js';
import { TransformSystem } from '../../../src/ecs/systems/transform_system.js';
import { OSCSystem } from '../../../src/ecs/systems/osc_system.js';
import { SnapPointSystem } from '../../../src/ecs/systems/snap_point_system.js';
import { PrimitiveType } from '../../../src/ecs/components/primitive_type.js';

describe('CoreWorld - Headless Simulation', () => {
  let world;
  let stateStore;
  let eventBus;

  beforeEach(() => {
    stateStore = new StateStore();
    eventBus = new EventBus();
    stateStore.set('worldRunning', true);

    world = new CoreWorld(stateStore, eventBus);

    // Add logic-only systems
    world.addSystem(new TransformSystem(world));
    world.addSystem(new OSCSystem(world, eventBus));
    world.addSystem(new SnapPointSystem(world, eventBus, null)); // null = no rendering

    world.setup();
  });

  afterEach(() => {
    world.stop();
  });

  describe('Initialization', () => {
    it('is expected to create a CoreWorld instance', () => {
      expect(world).toBeDefined();
      expect(world instanceof CoreWorld).toBe(true);
    });

    it('is expected to be authoritative by default', () => {
      expect(world.isAuthoritative).toBe(true);
    });

    it('is expected to have no renderer (headless)', () => {
      expect(world.renderer).toBeUndefined();
    });

    it('is expected to initialize with empty entities', () => {
      expect(world.entities.size).toBe(0);
    });

    it('is expected to have systems registered', () => {
      expect(world.systems.size).toBeGreaterThan(0);
    });
  });

  describe('Object Creation', () => {
    it('is expected to create a cube object', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('objects:entity:created', ({ entity }) => {
          expect(entity).toBeDefined();
          expect(entity.hasComponent(PrimitiveType)).toBe(true);
          const primitiveType = entity.getComponent(PrimitiveType);
          expect(primitiveType.type).toBe(0); // CUBE
          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0, // CUBE
          args: { position: { x: 0, y: 0, z: 0 } }
        });
      });
    });

    it('is expected to create multiple objects', () => {
      return new Promise((resolve) => {
        let created = 0;
        eventBus.subscribe('objects:entity:created', () => {
          created++;
          if (created === 3) {
            expect(world.countPrimitives()).toBe(3);
            resolve();
          }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 1, // SPHERE
          args: { position: { x: 5, y: 0, z: 5 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 2, // CYLINDER
          args: { position: { x: -5, y: 0, z: -5 } }
        });
      });
    });

    it('is expected to assign unique IDs to entities', () => {
      return new Promise((resolve) => {
        const ids = new Set();
        let created = 0;

        eventBus.subscribe('objects:entity:created', ({ entity }) => {
          ids.add(entity.id);
          created++;

          if (created === 2) {
            expect(ids.size).toBe(2);
            expect(Array.from(ids)).toEqual(expect.arrayContaining([
              expect.any(Number),
              expect.any(Number)
            ]));
            resolve();
          }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 1,
          args: { position: { x: 5, y: 0, z: 5 } }
        });
      });
    });
  });

  describe('Object Removal', () => {
    it('is expected to remove an object', () => {
      return new Promise((resolve) => {
        let createdId;

        eventBus.subscribe('objects:entity:created', ({ entity }) => {
          createdId = entity.id;

          setTimeout(() => {
            eventBus.emit('objects:single:remove', { id: createdId });

            setTimeout(() => {
              expect(world.countPrimitives()).toBe(0);
              resolve();
            }, 10);
          }, 10);
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });
      });
    });

    it('is expected to update count when removing objects', () => {
      return new Promise((resolve) => {
        const ids = [];
        let created = 0;

        eventBus.subscribe('objects:entity:created', ({ entity }) => {
          ids.push(entity.id);
          created++;

          if (created === 2) {
            expect(world.countPrimitives()).toBe(2);

            // Remove first object
            eventBus.emit('objects:single:remove', { id: ids[0] });

            setTimeout(() => {
              expect(world.countPrimitives()).toBe(1);

              // Remove second object
              eventBus.emit('objects:single:remove', { id: ids[1] });

              setTimeout(() => {
                expect(world.countPrimitives()).toBe(0);
                resolve();
              }, 10);
            }, 10);
          }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 1,
          args: { position: { x: 5, y: 0, z: 5 } }
        });
      });
    });
  });

  describe('State Serialization', () => {
    it('is expected to serialize world state to JSON', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('objects:entity:created', () => {
          const state = world.getSerializableState();

          expect(state).toHaveProperty('timestamp');
          expect(state).toHaveProperty('entityCount');
          expect(state).toHaveProperty('entities');
          expect(state.entities.length).toBeGreaterThan(0);

          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 1, y: 2, z: 3 } }
        });
      });
    });

    it('is expected to include entity data in serialization', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('objects:entity:created', () => {
          const state = world.getSerializableState();
          const serialized = state.entities[0];

          expect(serialized).toHaveProperty('id');
          expect(serialized).toHaveProperty('type');
          expect(serialized).toHaveProperty('position');
          expect(serialized).toHaveProperty('rotation');
          expect(serialized).toHaveProperty('scale');

          expect(serialized.position).toEqual({
            x: 1,
            y: 2,
            z: 3
          });

          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 1, y: 2, z: 3 } }
        });
      });
    });

    it('is expected to create valid delta updates', () => {
      return new Promise((resolve) => {
        const simState = new SimulationState();
        const states = [];

        const captureState = () => {
          states.push(world.getSerializableState());
        };

        let created = 0;
        eventBus.subscribe('objects:entity:created', () => {
          created++;
          captureState();

          if (created === 2) {
            const delta = simState.createDelta(states[0], states[1]);

            expect(delta).toHaveProperty('created');
            expect(delta).toHaveProperty('updated');
            expect(delta).toHaveProperty('deleted');
            expect(delta.created.length).toBe(1); // One new object

            resolve();
          }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 1,
          args: { position: { x: 5, y: 0, z: 5 } }
        });
      });
    });
  });

  describe('SimulationState', () => {
    it('is expected to serialize and deserialize without data loss', () => {
      return new Promise((resolve) => {
        const simState = new SimulationState();
        let serialized;

        eventBus.subscribe('objects:entity:created', () => {
          if (world.countPrimitives() === 2) {
            serialized = simState.serialize(world);

            expect(serialized.metadata.entityCount).toBe(2);
            expect(serialized.entities.length).toBe(2);

            // Create new world and load state
            const world2 = new CoreWorld(stateStore, new EventBus());
            world2.addSystem(new TransformSystem(world2));
            world2.addSystem(new SnapPointSystem(world2, new EventBus(), null));
            world2.setup();

            simState.deserialize(world2, serialized);

            expect(world2.countPrimitives()).toBe(2);

            world2.stop();
            resolve();
          }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });

        eventBus.emit('objects:placement:cursor', {
          type: 1,
          args: { position: { x: 5, y: 0, z: 5 } }
        });
      });
    });
  });

  describe('Systems', () => {
    it('is expected to have TransformSystem', () => {
      const hasTransformSystem = Array.from(world.systems).some(
        s => s.constructor.name === 'TransformSystem'
      );
      expect(hasTransformSystem).toBe(true);
    });

    it('is expected to have OSCSystem', () => {
      const hasOSCSystem = Array.from(world.systems).some(
        s => s.constructor.name === 'OSCSystem'
      );
      expect(hasOSCSystem).toBe(true);
    });

    it('is expected to have SnapPointSystem', () => {
      const hasSnapPointSystem = Array.from(world.systems).some(
        s => s.constructor.name === 'SnapPointSystem'
      );
      expect(hasSnapPointSystem).toBe(true);
    });
  });

  describe('Entity Authority', () => {
    it('is expected to mark entities as authoritative on server', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('objects:entity:created', ({ entity }) => {
          expect(entity.isAuthoritative).toBe(true);
          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });
      });
    });
  });

  describe('Event Emissions', () => {
    it('is expected to emit count changed event', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('objects:count:changed', (count) => {
          expect(count).toBe(1);
          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });
      });
    });

    it('is expected to emit state changed event', () => {
      return new Promise((resolve) => {
        eventBus.subscribe('world:state:changed', (state) => {
          expect(state).toHaveProperty('entityCount');
          resolve();
        });

        eventBus.emit('objects:placement:cursor', {
          type: 0,
          args: { position: { x: 0, y: 0, z: 0 } }
        });
      });
    });
  });

  describe('System Disposal', () => {
    it('is expected to dispose all systems on stop', async () => {
      const system1 = world.systems.values().next().value;
      const system2 = Array.from(world.systems)[1];

      const disposeSpy1 = vi.spyOn(system1, 'dispose');
      const disposeSpy2 = vi.spyOn(system2, 'dispose');

      await world.stop();

      expect(disposeSpy1).toHaveBeenCalledOnce();
      expect(disposeSpy2).toHaveBeenCalledOnce();
    });

    it('is expected to mark systems as disposed', async () => {
      const systems = Array.from(world.systems);

      await world.stop();

      systems.forEach(system => {
        expect(system._isDisposed).toBe(true);
      });
    });

    it('is expected to continue disposing systems even if one throws', async () => {
      const systems = Array.from(world.systems);
      const firstSystem = systems[0];
      const secondSystem = systems[1];

      // Make first system throw
      vi.spyOn(firstSystem, 'dispose').mockImplementation(() => {
        throw new Error('Test error');
      });

      const secondDisposeSpy = vi.spyOn(secondSystem, 'dispose');

      // Should not throw
      await expect(world.stop()).resolves.not.toThrow();

      // Second system should still be disposed
      expect(secondDisposeSpy).toHaveBeenCalledOnce();
    });

    it('is expected to handle error during system disposal', async () => {
      const system = world.systems.values().next().value;

      vi.spyOn(system, 'dispose').mockImplementation(() => {
        throw new Error('Disposal error');
      });

      const errorHandlerSpy = vi.spyOn(world.errorHandler, 'handle');

      await world.stop();

      expect(errorHandlerSpy).toHaveBeenCalled();
      expect(errorHandlerSpy.mock.calls[0][0].name).toBe('SystemError');
    });
  });
});
