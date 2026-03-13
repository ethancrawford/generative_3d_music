import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Behaviour } from '../../components/behaviour.js';
import { BehaviourSystem } from '../behaviour_system.js';
import { Transform } from '../../components/transform.js';
import { ThreeMesh } from '../../components/three_mesh.js';

// -- minimal entity stub -------------------------------------------------------
function makeEntity(behaviourType, params = {}) {
  const components = new Map();
  const behaviour  = new Behaviour(behaviourType, params);
  const transform  = new Transform(0, 5, 0);
  const threeMesh  = new ThreeMesh();

  components.set(Behaviour,  behaviour);
  components.set(Transform,  transform);
  components.set(ThreeMesh,  threeMesh);

  return {
    getComponent: (cls) => components.get(cls),
    _behaviour:  behaviour,
    _transform:  transform,
    _threeMesh:  threeMesh
  };
}

// -- minimal world stub --------------------------------------------------------
const worldStub = { eventBus: { emit: () => {} } };

// -- helpers -------------------------------------------------------------------
function makeSystem() {
  const system = new BehaviourSystem(worldStub);
  return system;
}

// -- tests ---------------------------------------------------------------------
describe('BehaviourSystem', () => {
  let system;

  beforeEach(() => {
    system = makeSystem();
  });

  afterEach(() => {
    system.dispose();
  });

  describe('slow_rotate', () => {
    it('increments rotation on the specified axis each frame', () => {
      const entity = makeEntity('slow_rotate', { axis: 'y', speed: 1.0 });
      system.entities.add(entity);

      system.update(1.0); // 1 second ? 1.0 rad at speed 1.0
      expect(entity._transform.rotation.y).toBeCloseTo(
        entity._behaviour._phase, 5
      );
    });

    it('does not alter unspecified rotation axes', () => {
      const entity = makeEntity('slow_rotate', { axis: 'y', speed: 0.5 });
      system.entities.add(entity);
      system.update(1.0);
      expect(entity._transform.rotation.x).toBe(0);
      expect(entity._transform.rotation.z).toBe(0);
    });

    it('defaults axis to y and speed to 0.5 when params are omitted', () => {
      const entity = makeEntity('slow_rotate');
      system.entities.add(entity);
      const phaseBefore = entity._behaviour._phase;
      system.update(1.0);
      expect(entity._behaviour._phase).toBeCloseTo(phaseBefore + 0.5, 5);
      expect(entity._transform.rotation.y).toBeCloseTo(entity._behaviour._phase, 5);
    });
  });

  describe('float', () => {
    it('oscillates Y position around the captured base Y', () => {
      const entity = makeEntity('float', { amplitude: 0.5, speed: 1.0 });
      system.entities.add(entity);

      // Force a known starting phase for deterministic result
      entity._behaviour._phase = 0;
      entity._behaviour._baseY = 5; // matches Transform(0,5,0)

      system.update(0.25); // advance phase by 0.25 * 1.0 * 2p = p/2
      // sin(p/2)  1 ? position.y  5 + 0.5
      expect(entity._transform.position.y).toBeCloseTo(5.5, 1);
    });

    it('does not alter X or Z position', () => {
      const entity = makeEntity('float', { amplitude: 0.3, speed: 0.5 });
      system.entities.add(entity);
      system.update(1.0);
      expect(entity._transform.position.x).toBe(0);
      expect(entity._transform.position.z).toBe(0);
    });

    it('captures base Y from initial transform on first update', () => {
      const entity = makeEntity('float');
      system.entities.add(entity);
      expect(entity._behaviour._baseY).toBeNull();
      system.update(0.01);
      expect(entity._behaviour._baseY).toBe(5);
    });
  });

  describe('pulse', () => {
    it('oscillates scale around the base scale', () => {
      const entity = makeEntity('pulse', { amplitude: 0.5, speed: 1.0 });
      system.entities.add(entity);

      entity._behaviour._phase = 0;
      entity._behaviour._baseScale = { x: 1, y: 1, z: 1 };

      system.update(0.25); // phase += 0.25 * 1.0 * 2p = p/2 ? sin  1
      const factor = 1 + Math.sin(entity._behaviour._phase) * 0.5;
      expect(entity._transform.scale.x).toBeCloseTo(factor, 5);
      expect(entity._transform.scale.y).toBeCloseTo(factor, 5);
      expect(entity._transform.scale.z).toBeCloseTo(factor, 5);
    });

    it('captures base scale from initial transform on first update', () => {
      const entity = makeEntity('pulse');
      system.entities.add(entity);
      expect(entity._behaviour._baseScale).toBeNull();
      system.update(0.01);
      expect(entity._behaviour._baseScale).toEqual({ x: 1, y: 1, z: 1 });
    });
  });

  describe('modulation', () => {
    it('uses modulated speed when modulation is set', () => {
      const entity = makeEntity('slow_rotate', { axis: 'y', speed: 0.5 });
      entity._behaviour.modulation = { speed: 2.0 };
      system.entities.add(entity);

      entity._behaviour._phase = 0;
      system.update(1.0);
      // With modulated speed 2.0 over 1s ? phase  2.0
      expect(entity._behaviour._phase).toBeCloseTo(2.0, 5);
    });

    it('reverts to base speed when modulation is cleared', () => {
      const entity = makeEntity('slow_rotate', { axis: 'y', speed: 0.5 });
      entity._behaviour.modulation = { speed: 2.0 };
      system.entities.add(entity);

      system.update(1.0);
      entity._behaviour.modulation = null;
      entity._behaviour._phase = 0;
      system.update(1.0);
      expect(entity._behaviour._phase).toBeCloseTo(0.5, 5);
    });
  });

  describe('unknown behaviour type', () => {
    it('does not throw for an unrecognised type', () => {
      const entity = makeEntity('future_behaviour_type');
      system.entities.add(entity);
      expect(() => system.update(1.0)).not.toThrow();
    });
  });

  describe('multiple entities', () => {
    it('processes each entity independently with its own phase', () => {
      const e1 = makeEntity('slow_rotate', { axis: 'y', speed: 0.5 });
      const e2 = makeEntity('slow_rotate', { axis: 'y', speed: 0.5 });
      // Force different starting phases
      e1._behaviour._phase = 0;
      e2._behaviour._phase = Math.PI;
      system.entities.add(e1);
      system.entities.add(e2);

      system.update(1.0);

      expect(e1._transform.rotation.y).not.toBeCloseTo(e2._transform.rotation.y, 3);
    });
  });
});
