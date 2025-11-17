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
    it('should initialize with empty light objects', () => {
      expect(system.lightObjects).toBeInstanceOf(Map);
      expect(system.lightObjects.size).toBe(0);
    });

    it('should extend System (and Disposable)', () => {
      expect(system._isDisposed).toBe(false);
      expect(typeof system.dispose).toBe('function');
    });
  });

  describe('Disposal', () => {
    it('should clear light objects map', () => {
      // Simulate creating some lights
      system.lightObjects.set(1, { light: 'mock' });
      system.lightObjects.set(2, { light: 'mock' });

      expect(system.lightObjects.size).toBe(2);

      system.dispose();

      expect(system.lightObjects.size).toBe(0);
    });

    it('should null sceneCollection reference', () => {
      expect(system.sceneCollection).toBe(sceneCollection);

      system.dispose();

      expect(system.sceneCollection).toBeNull();
    });

    it('should remove lights from scenes', () => {
      const scene = sceneCollection.get('main');
      const mockLight = { type: 'DirectionalLight' };

      system.lightObjects.set(1, mockLight);
      scene.add(mockLight);

      expect(scene.children).toContain(mockLight);

      system.dispose();

      expect(scene.children).not.toContain(mockLight);
    });

    it('should call super.dispose()', () => {
      system.dispose();

      expect(system._isDisposed).toBe(true);
      expect(system.world).toBeNull();
    });
  });
});
