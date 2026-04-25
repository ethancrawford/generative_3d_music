import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SceneDirectorSystem } from '../scene_director_system.js';
import { EventBus } from '../../../event_bus.js';

// ---------------------------------------------------------------------------
// Minimal SceneDirector stub - avoids pulling in the full domain graph
// ---------------------------------------------------------------------------
function makeDirectorStub(initialMood = 'stark') {
  return {
    _mood: initialMood,
    _updateCallCount: 0,
    _lastDelta: null,
    getCurrentLightingMood() { return this._mood; },
    update(deltaTime) {
      this._updateCallCount++;
      this._lastDelta = deltaTime;
    },
  };
}

// ---------------------------------------------------------------------------
// Minimal World stub
// ---------------------------------------------------------------------------
function makeWorld() {
  return { entities: new Set(), systems: new Set() };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SceneDirectorSystem', () => {
  let eventBus;
  let director;
  let system;

  beforeEach(() => {
    eventBus = new EventBus();
    director = makeDirectorStub('stark');
    system = new SceneDirectorSystem(makeWorld(), eventBus, director);
  });

  afterEach(() => {
    system.dispose();
  });

  // -------------------------------------------------------------------------
  describe('initialisation', () => {
    it('has no required components', () => {
      expect(SceneDirectorSystem.requiredComponents).toHaveLength(0);
    });

    it('runs on client only', () => {
      expect(SceneDirectorSystem.runOn).toContain('client');
      expect(SceneDirectorSystem.runOn).not.toContain('server');
    });

    it('captures the initial mood without emitting an event', () => {
      const emitted = [];
      eventBus.subscribe('scene:lighting:mood_changed', (d) => emitted.push(d));

      // Merely constructing the system should not fire the event
      expect(emitted).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  describe('update()', () => {
    it('delegates to sceneDirector.update() each frame', () => {
      system.update(0.016);
      expect(director._updateCallCount).toBe(1);
      expect(director._lastDelta).toBeCloseTo(0.016);
    });

    it('passes the correct deltaTime to sceneDirector.update()', () => {
      system.update(0.033);
      expect(director._lastDelta).toBeCloseTo(0.033);
    });

    it('does not emit scene:lighting:mood_changed when mood is unchanged', () => {
      const emitted = [];
      eventBus.subscribe('scene:lighting:mood_changed', (d) => emitted.push(d));

      system.update(0.016);
      system.update(0.016);

      expect(emitted).toHaveLength(0);
    });

    it('emits scene:lighting:mood_changed when the mood changes', () => {
      const emitted = [];
      eventBus.subscribe('scene:lighting:mood_changed', (d) => emitted.push(d));

      // First tick - mood is still 'stark', no event
      system.update(0.016);
      expect(emitted).toHaveLength(0);

      // Director mood changes externally (e.g. archetype transition completes)
      director._mood = 'soft';

      // Second tick - system detects the change
      system.update(0.016);
      expect(emitted).toHaveLength(1);
      expect(emitted[0].from).toBe('stark');
      expect(emitted[0].to).toBe('soft');
    });

    it('tracks subsequent mood changes independently', () => {
      const emitted = [];
      eventBus.subscribe('scene:lighting:mood_changed', (d) => emitted.push(d));

      director._mood = 'soft';
      system.update(0.016);   // stark ? soft
      director._mood = 'dramatic';
      system.update(0.016);   // soft ? dramatic

      expect(emitted).toHaveLength(2);
      expect(emitted[1].from).toBe('soft');
      expect(emitted[1].to).toBe('dramatic');
    });

    it('is safe to call when sceneDirector is null (after partial disposal)', () => {
      system.sceneDirector = null;
      expect(() => system.update(0.016)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  describe('dispose()', () => {
    it('nulls sceneDirector and eventBus references', () => {
      system.dispose();
      expect(system.sceneDirector).toBeNull();
      expect(system.eventBus).toBeNull();
    });

    it('sets _isDisposed to true', () => {
      system.dispose();
      expect(system._isDisposed).toBe(true);
    });

    it('calling dispose() twice does not throw', () => {
      expect(() => {
        system.dispose();
        system.dispose();
      }).not.toThrow();
    });
  });
});
