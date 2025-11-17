import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ThreeDirectionalLightSystem } from '../three_directional_light_system.js';
import { CoreWorld } from '../../../../server/simulation/core_world.js';
import { StateStore } from '../../../state_store.js';
import { EventBus } from '../../../event_bus.js';
import { Scene } from 'three';

describe('ThreeDirectionalLightSystem', () => {
  let world;
  let sceneCollection;
  let system;

  beforeEach(() => {
    const stateStore = new StateStore();
    const eventBus = new EventBus();
    world = new CoreWorld(stateStore, eventBus);

    sceneCollection = new Map();
    sceneCollection.set('main', new Scene());

    system = new ThreeDirectionalLightSystem(world, sceneCollection);
    world.addSystem(system);
  });

  afterEach(async () => {
    await world.stop();
  });

  describe('Initialization', () => {
    it('is expected to extend System (and Disposable)', () => {
      expect(system._isDisposed).toBe(false);
      expect(typeof system.dispose).toBe('function');
    });
  });

  describe('Disposal', () => {
    it('is expected to null sceneCollection reference', () => {
      expect(system.sceneCollection).toBe(sceneCollection);

      system.dispose();

      expect(system.sceneCollection).toBeNull();
    });

    it('is expected to call super.dispose()', () => {
      system.dispose();

      expect(system._isDisposed).toBe(true);
      expect(system.world).toBeNull();
    });
  });
});
