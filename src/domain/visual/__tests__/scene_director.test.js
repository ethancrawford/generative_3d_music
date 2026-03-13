import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SceneDirector } from '../SceneDirector.js';
import { EventBus } from '../../../event_bus.js';

// Minimal archetype definitions sufficient for testing
const TEST_ARCHETYPES = [
  {
    name: 'geometric_void',
    displayName: 'Geometric Void',
    description: 'Test archetype A',
    defaultPalette: ['#000000', '#111111'],
    lightingMood: 'stark',
    placementStyle: 'grid',
    placementParams: {},
    objectAffinityWeights: {},
    tagAffinityWeights: {},
    cameraStyle: 'static'
  },
  {
    name: 'organic_flow',
    displayName: 'Organic Flow',
    description: 'Test archetype B',
    defaultPalette: ['#00ff00', '#00aa00'],
    lightingMood: 'warm',
    placementStyle: 'scatter',
    placementParams: {},
    objectAffinityWeights: {},
    tagAffinityWeights: {},
    cameraStyle: 'slow_orbit'
  }
];

describe('SceneDirector', () => {
  let eventBus;
  let director;

  beforeEach(() => {
    eventBus = new EventBus();
    // ObjectLibrary is not exercised in these tests  pass a minimal stub
    const objectLibraryStub = {};
    director = new SceneDirector(eventBus, objectLibraryStub, 'geometric_void');
    director.loadArchetypes(TEST_ARCHETYPES);
  });

  afterEach(() => {
    director.dispose();
  });

  describe('changeArchetype()  instant change (blendDuration = 0)', () => {
    it('emits scene:archetype:changed with correct from and to values', () => {
      const emitted = [];
      eventBus.subscribe('scene:archetype:changed', (data) => emitted.push(data));

      director.changeArchetype('organic_flow', 0);

      expect(emitted).toHaveLength(1);
      expect(emitted[0].from).toBe('geometric_void');
      expect(emitted[0].to).toBe('organic_flow');
    });

    it('updates currentArchetype immediately', () => {
      director.changeArchetype('organic_flow', 0);
      expect(director.getState().archetype).toBe('organic_flow');
    });

    it('updates the palette to the target archetype palette', () => {
      director.changeArchetype('organic_flow', 0);
      expect(director.getCurrentPalette()).toEqual(['#00ff00', '#00aa00']);
    });

    it('does nothing if already in the target archetype', () => {
      const emitted = [];
      eventBus.subscribe('scene:archetype:changed', (data) => emitted.push(data));

      director.changeArchetype('geometric_void', 0); // already there
      expect(emitted).toHaveLength(0);
    });

    it('warns and does nothing for an unknown archetype', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      director.changeArchetype('nonexistent', 0);
      expect(director.getState().archetype).toBe('geometric_void');
      consoleSpy.mockRestore();
    });
  });

  describe('changeArchetype()  with transition', () => {
    it('begins a transition and emits scene:transition:started', () => {
      const emitted = [];
      eventBus.subscribe('scene:transition:started', (data) => emitted.push(data));

      director.changeArchetype('organic_flow', 5.0);

      expect(emitted).toHaveLength(1);
      expect(emitted[0].from).toBe('geometric_void');
      expect(emitted[0].to).toBe('organic_flow');
      expect(director.isTransitioning()).toBe(true);
    });
  });

  describe('dispose()', () => {
    it('unsubscribes all event listeners without throwing', () => {
      expect(() => director.dispose()).not.toThrow();
    });

    it('calling dispose() twice is safe', () => {
      director.dispose();
      expect(() => director.dispose()).not.toThrow();
    });

    it('destroy() delegates to dispose() (deprecated alias)', () => {
      const spy = vi.spyOn(director, 'dispose');
      director.destroy();
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe('_evaluateObjectsPersistence()', () => {
    it('does not throw when called (no world reference)', () => {
      expect(() => director._evaluateObjectsPersistence('organic_flow')).not.toThrow();
    });
  });
});
