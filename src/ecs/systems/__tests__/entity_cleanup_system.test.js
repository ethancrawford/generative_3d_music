import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EntityCleanupSystem } from '../entity_cleanup_system.js';
import { CoreWorld } from '../../../../server/simulation/core_world.js';
import { StateStore } from '../../../state_store.js';
import { EventBus } from '../../../event_bus.js';
import { Scene, BoxGeometry, MeshBasicMaterial, Mesh } from 'three';

describe('EntityCleanupSystem', () => {
  let world;
  let sceneCollection;
  let system;

  beforeEach(() => {
    const stateStore = new StateStore();
    const eventBus = new EventBus();
    world = new CoreWorld(stateStore, eventBus);

    sceneCollection = new Map();
    sceneCollection.set('main', new Scene());

    system = new EntityCleanupSystem(world, sceneCollection);
    world.addSystem(system);
  });

  afterEach(async () => {
    await world.stop();
  });

  describe('Disposal', () => {
    it('should null sceneCollection reference', () => {
      expect(system.sceneCollection).toBe(sceneCollection);

      system.dispose();

      expect(system.sceneCollection).toBeNull();
    });

    it('should call super.dispose()', () => {
      system.dispose();

      expect(system._isDisposed).toBe(true);
      expect(system.world).toBeNull();
      expect(system.entities.size).toBe(0);
    });
  });
});
