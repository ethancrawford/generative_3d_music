import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LightingMoodSystem } from '../lighting_mood_system.js';
import { EventBus } from '../../../event_bus.js';
import { Entity } from '../../core/entity.js';
import { ThreeObject } from '../../components/three_object.js';
import { ThreeLight } from '../../components/three_light.js';
import { createComponentAmbientLight } from '../../../factories/ambient_light.js';
import { createComponentDirectionalLight } from '../../../factories/directional_light.js';
import { createComponentPointLight } from '../../../factories/point_light.js';
/**
 * Build a minimal entity with the given ThreeLight values and a light-role
 * marker component.  The system calls entity.hasComponent() to determine role.
 */
// ---------------------------------------------------------------------------
// Minimal World stub
// ---------------------------------------------------------------------------
function makeWorld() {
  return { entities: new Set(), systems: new Set() };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Decode a packed hex int to { r, g, b } in [0,255] range for readability. */
function unpack(hex) {
  return {
    r: (hex >> 16) & 0xff,
    g: (hex >>  8) & 0xff,
    b:  hex        & 0xff,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('LightingMoodSystem', () => {
  let eventBus;
  let system;

  beforeEach(() => {
    eventBus = new EventBus();
    system = new LightingMoodSystem(makeWorld(), eventBus);
  });

  afterEach(() => {
    system.dispose();
  });

  // -------------------------------------------------------------------------
  describe('initialisation', () => {
    it('requires ThreeObject and ThreeLight components', () => {
      expect(LightingMoodSystem.requiredComponents).toContain(ThreeObject);
      expect(LightingMoodSystem.requiredComponents).toContain(ThreeLight);
    });

    it('runs on client only', () => {
      expect(LightingMoodSystem.runOn).toContain('client');
      expect(LightingMoodSystem.runOn).not.toContain('server');
    });

    it('starts with the default mood from config (stark)', () => {
      expect(system._activeMood).toBe('stark');
    });
  });

  // -------------------------------------------------------------------------
  describe('scene:lighting:mood_changed event', () => {
    it('switches active mood when event is received', () => {
      eventBus.emit('scene:lighting:mood_changed', { from: 'stark', to: 'soft' });
      expect(system._activeMood).toBe('soft');
    });

    it('switches to dramatic mood correctly', () => {
      eventBus.emit('scene:lighting:mood_changed', { from: 'stark', to: 'dramatic' });
      expect(system._activeMood).toBe('dramatic');
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - colour and intensity lerp', () => {
    it('moves an ambient light component toward the target mood colour', () => {
      // Start well away from the stark ambient target (0x8888aa  r:136 g:136 b:170)
      let entity = new Entity();
      entity = createComponentAmbientLight(entity, { color: 0x000000, intensity: 0 });
      system.entities.add(entity);

      // Large deltaTime so t  1 - should reach target in one tick
      system.update(10);

      const { r, g, b } = unpack(entity.getComponent(ThreeLight).color);
      expect(r).toBeCloseTo(136, -1);
      expect(g).toBeCloseTo(136, -1);
      expect(b).toBeCloseTo(170, -1);
    });

    it('moves a directional light intensity toward the stark target (1.4)', () => {
      let entity = new Entity();
      entity = createComponentDirectionalLight(entity, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 } });
      system.entities.add(entity);

      system.update(10);   // t  1

      expect(entity.getComponent(ThreeLight).intensity).toBeCloseTo(1.4, 1);
    });

    it('moves an accent (point) light toward the stark accent target', () => {
      let entity = new Entity();
      entity = createComponentPointLight(entity, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 }});
      system.entities.add(entity);

      system.update(10);
      const threeLight = entity.getComponent(ThreeLight);
      // stark accent: 0x2244ff intensity 0.3
      const { r, g, b } = unpack(threeLight.color);
      expect(r).toBeCloseTo(34,  -1);
      expect(g).toBeCloseTo(68,  -1);
      expect(b).toBeCloseTo(255, -1);
      expect(threeLight.intensity).toBeCloseTo(0.3, 1);
    });

    it('lerps gradually - small deltaTime produces a partial step', () => {
      let entity = new Entity();
      entity = createComponentAmbientLight(entity, { color: 0x000000, intensity: 0 });
      system.entities.add(entity);

      // lerpSpeed = 2.0, dt = 0.016 -> t = 0.032 - should be a very small step
      system.update(0.016);

      const { r } = unpack(entity.getComponent(ThreeLight).color);
      // Should be greater than 0 but much less than the stark target red (136)
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThan(20);
    });

    it('updates all three light roles in a single frame', () => {
      let ambient = new Entity();
      ambient = createComponentAmbientLight(ambient, { color: 0x000000, intensity: 0 });
      let directional = new Entity();
      directional = createComponentDirectionalLight(directional, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 } });
      let accent = new Entity();
      accent = createComponentPointLight(accent, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 } });
      system.entities.add(ambient);
      system.entities.add(directional);
      system.entities.add(accent);

      system.update(10);

      expect(ambient.getComponent(ThreeLight).intensity).toBeCloseTo(0.4, 1);
      expect(directional.getComponent(ThreeLight).intensity).toBeCloseTo(1.4, 1);
      expect(accent.getComponent(ThreeLight).intensity).toBeCloseTo(0.3, 1);
    });

    it('applies the soft mood profile after a mood change event', () => {
      eventBus.emit('scene:lighting:mood_changed', { from: 'stark', to: 'soft' });
      let entity = new Entity();
      entity = createComponentDirectionalLight(entity, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 } });
      system.entities.add(entity);

      system.update(10);

      // soft directional intensity = 0.8
      expect(entity.getComponent(ThreeLight).intensity).toBeCloseTo(0.8, 1);
    });

    it('applies the dramatic mood profile after a mood change event', () => {
      eventBus.emit('scene:lighting:mood_changed', { from: 'stark', to: 'dramatic' });
      let entity = new Entity();
      entity = createComponentDirectionalLight(entity, { color: 0x000000, intensity: 0, position: { x: 10, y: 10, z: 5 } });
      system.entities.add(entity);

      system.update(10);

      // dramatic directional intensity = 1.6
      expect(entity.getComponent(ThreeLight).intensity).toBeCloseTo(1.6, 1);
    });

    // it('skips entities with no recognised light role', () => {
    //   // Entity has ThreeLight but no role marker component
    //   const entity = makeEntity({ color: 0x112233, intensity: 0.5, role: null });
    //   system.entities.add(entity);

    //   system.update(10);

    //   // Values should be completely unchanged
    //   expect(entity._lightComp.color).toBe(0x112233);
    //   expect(entity._lightComp.intensity).toBeCloseTo(0.5);
    // });

    it('does nothing when the active mood profile does not exist in config', () => {
      system._activeMood = 'nonexistent';
      let entity = new Entity();
      entity = createComponentAmbientLight(entity, { color: 0xffffff, intensity: 1 });
      system.entities.add(entity);

      expect(() => system.update(0.016)).not.toThrow();
      // Values unchanged
      expect(entity.getComponent(ThreeLight).color).toBe(0xffffff);
    });
  });

  // -------------------------------------------------------------------------
  describe('dispose()', () => {
    it('nulls the eventBus reference', () => {
      system.dispose();
      expect(system.eventBus).toBeNull();
    });

    it('sets _isDisposed to true', () => {
      system.dispose();
      expect(system._isDisposed).toBe(true);
    });

    it('stops responding to mood change events after disposal', () => {
      system.dispose();
      // Should not throw and should not update _activeMood
      eventBus.emit('scene:lighting:mood_changed', { from: 'stark', to: 'soft' });
      // _activeMood remains at its last value; the subscription was cleaned up
      expect(system._activeMood).toBe('stark');
    });

    it('calling dispose() twice does not throw', () => {
      expect(() => {
        system.dispose();
        system.dispose();
      }).not.toThrow();
    });
  });
});
