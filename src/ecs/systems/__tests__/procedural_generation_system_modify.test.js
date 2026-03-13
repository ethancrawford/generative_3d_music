import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ProceduralGenerationSystem } from '../procedural_generation_system.js';
import { Behaviour } from '../../components/behaviour.js';
import { ObjectOwnership } from '../../components/object_ownership.js';
import { ThreeMesh } from '../../components/three_mesh.js';

// -- stubs ---------------------------------------------------------------------

function makeColor() {
  let current = '#ffffff';
  return {
    set: vi.fn((v) => { current = v; }),
    get: () => current
  };
}

function makeMaterial() {
  return { color: makeColor(), transparent: false, opacity: 1.0 };
}

function makeEntity({ ownerId = 'loop_1', withBehaviour = true, withMesh = true } = {}) {
  const components = new Map();

  if (ownerId) {
    components.set(ObjectOwnership, new ObjectOwnership(ownerId, 'loop'));
  }

  if (withBehaviour) {
    const b = new Behaviour('slow_rotate', { axis: 'y', speed: 0.4 });
    components.set(Behaviour, b);
  }

  if (withMesh) {
    const tm = new ThreeMesh();
    tm.mesh = { material: makeMaterial() };
    components.set(ThreeMesh, tm);
  }

  return {
    id: Math.random().toString(36).slice(2),
    getComponent: (cls) => components.get(cls),
    hasComponent:  (cls) => components.has(cls),
  };
}

function makeWorld(entities = []) {
  return {
    entities: new Set(entities),
    eventBus: { subscribe: () => () => {}, emit: vi.fn() },
    createObject: vi.fn(),
    removeEntity: vi.fn(),
  };
}

function makeSystem(world) {
  const objectLibrary = { getObject: () => null };
  return new ProceduralGenerationSystem(world, world.eventBus, objectLibrary);
}

// -- helpers -------------------------------------------------------------------

function execModify(system, params) {
  // Access private method directly for unit testing
  system._executeModifyObject(params, {});
}

// -- tests ---------------------------------------------------------------------

describe('ProceduralGenerationSystem._executeModifyObject', () => {
  let world, system, entity;

  beforeEach(() => {
    entity = makeEntity();
    world  = makeWorld([entity]);
    system = makeSystem(world);
  });

  afterEach(() => {
    system.dispose();
  });

  describe('targeting by ownerId', () => {
    it('finds entities matching ownerId', () => {
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: { speed: 2.0 } });
      expect(entity.getComponent(Behaviour).modulation).toEqual({ speed: 2.0 });
    });

    it('does not affect entities with a different ownerId', () => {
      const other = makeEntity({ ownerId: 'loop_2' });
      world.entities.add(other);
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: { speed: 2.0 } });
      expect(other.getComponent(Behaviour).modulation).toBeNull();
    });

    it('does nothing when no entities match ownerId', () => {
      execModify(system, { ownerId: 'no_such_loop', property: 'behaviour', value: { speed: 2.0 } });
      expect(entity.getComponent(Behaviour).modulation).toBeNull();
    });
  });

  describe('targeting by objectIds', () => {
    it('finds entities by explicit id list', () => {
      execModify(system, { objectIds: [entity.id], property: 'behaviour', value: { speed: 1.5 } });
      expect(entity.getComponent(Behaviour).modulation).toEqual({ speed: 1.5 });
    });

    it('does not affect entities not in the id list', () => {
      const other = makeEntity();
      world.entities.add(other);
      execModify(system, { objectIds: [entity.id], property: 'behaviour', value: { speed: 1.5 } });
      expect(other.getComponent(Behaviour).modulation).toBeNull();
    });
  });

  describe('property: behaviour', () => {
    it('sets modulation on the Behaviour component', () => {
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: { speed: 1.8 } });
      expect(entity.getComponent(Behaviour).modulation).toEqual({ speed: 1.8 });
    });

    it('clears modulation when value is null', () => {
      entity.getComponent(Behaviour).modulation = { speed: 1.8 };
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: null });
      expect(entity.getComponent(Behaviour).modulation).toBeNull();
    });

    it('replaces a previous modulation entirely', () => {
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: { speed: 1.8 } });
      execModify(system, { ownerId: 'loop_1', property: 'behaviour', value: { amplitude: 0.5 } });
      expect(entity.getComponent(Behaviour).modulation).toEqual({ amplitude: 0.5 });
    });

    it('does nothing silently when entity has no Behaviour component', () => {
      const noB = makeEntity({ withBehaviour: false });
      world.entities.add(noB);
      expect(() =>
        execModify(system, { objectIds: [noB.id], property: 'behaviour', value: { speed: 2.0 } })
      ).not.toThrow();
    });
  });

  describe('property: color', () => {
    it('sets the material colour via THREE.Color.set()', () => {
      execModify(system, { ownerId: 'loop_1', property: 'color', value: '#5566cc' });
      const mat = entity.getComponent(ThreeMesh).mesh.material;
      expect(mat.color.set).toHaveBeenCalledWith('#5566cc');
    });

    it('does not call color.set when value is null', () => {
      execModify(system, { ownerId: 'loop_1', property: 'color', value: null });
      const mat = entity.getComponent(ThreeMesh).mesh.material;
      expect(mat.color.set).not.toHaveBeenCalled();
    });

    it('does nothing silently when entity has no ThreeMesh', () => {
      const noM = makeEntity({ withMesh: false });
      world.entities.add(noM);
      expect(() =>
        execModify(system, { objectIds: [noM.id], property: 'color', value: '#ff0000' })
      ).not.toThrow();
    });
  });

  describe('unknown property', () => {
    it('does not throw for an unrecognised property', () => {
      expect(() =>
        execModify(system, { ownerId: 'loop_1', property: 'future_prop', value: 42 })
      ).not.toThrow();
    });
  });
});
